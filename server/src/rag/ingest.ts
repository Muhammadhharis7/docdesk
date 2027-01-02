import { randomUUID } from "node:crypto";
import type { Types } from "mongoose";
import { env } from "../config/env.js";
import { Chunk } from "../models/Chunk.js";
import { DocumentModel, type DocumentRecord, type StoredPage } from "../models/Document.js";
import { chunkText } from "./chunker.js";
import { EmbeddingError, getEmbedder } from "./embeddings.js";
import { enqueue } from "./queue.js";

export interface ChunkPiece {
  text: string;
  source: string;
}

class IngestError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "IngestError";
    this.retryable = retryable;
  }
}

/** Chunks each page separately so every chunk can cite its page number. */
export function buildChunks(filename: string, pages: StoredPage[]): ChunkPiece[] {
  return pages.flatMap((page) =>
    chunkText(page.text, env.CHUNK_SIZE, env.CHUNK_OVERLAP).map((text) => ({
      text,
      source: page.page === null ? filename : `${filename} (page ${page.page})`,
    })),
  );
}

export function newAttempt(): { attemptId: string; processingStartedAt: Date } {
  return { attemptId: randomUUID(), processingStartedAt: new Date() };
}

function describeFailure(err: unknown): { message: string; retryable: boolean } {
  if (err instanceof IngestError) return { message: err.message, retryable: err.retryable };
  // Embedding failures are always worth retrying once the cause (quota, key) is fixed.
  if (err instanceof EmbeddingError) return { message: err.message, retryable: true };
  console.error("[ingest] unexpected error:", err);
  return { message: "Unexpected error while indexing this document. Please retry.", retryable: true };
}

/**
 * Chunks, embeds (in batches) and stores one document's text. Every write is
 * guarded by (documentId, attemptId, status=processing): if the document is
 * deleted, marked stale or retried meanwhile, this run cleans up its own chunks
 * and stops instead of overwriting newer state.
 */
export async function processDocument(documentId: Types.ObjectId | string, attemptId: string): Promise<void> {
  const current = { _id: String(documentId), attemptId, status: "processing" as const };
  const doc = await DocumentModel.findOne(current).select("+pages botId filename").lean<DocumentRecord>();
  if (!doc) return;

  try {
    const pieces = buildChunks(doc.filename, doc.pages ?? []);
    if (pieces.length === 0) throw new IngestError("No text was found to index in this document.", false);
    if (pieces.length > env.MAX_CHUNKS_PER_DOCUMENT) {
      throw new IngestError(
        `This document is too long (${pieces.length} chunks; the limit is ${env.MAX_CHUNKS_PER_DOCUMENT}). ` +
          "Split it into smaller files and upload them separately.",
        false,
      );
    }

    const embedder = getEmbedder();
    for (let offset = 0; offset < pieces.length; offset += env.EMBED_BATCH_SIZE) {
      if (!(await DocumentModel.exists(current))) {
        await Chunk.deleteMany({ documentId, attemptId });
        return;
      }
      const batch = pieces.slice(offset, offset + env.EMBED_BATCH_SIZE);
      const vectors = await embedder.embedDocuments(batch.map((piece) => piece.text));
      await Chunk.insertMany(
        batch.map((piece, index) => ({
          botId: doc.botId,
          documentId,
          attemptId,
          chunkIndex: offset + index,
          text: piece.text,
          source: piece.source,
          embedding: vectors[index],
        })),
      );
    }

    const finished = await DocumentModel.updateOne(current, {
      $set: { status: "ready", chunkCount: pieces.length, error: null, retryable: false, processingStartedAt: null },
      $unset: { pages: 1 },
    });
    if (finished.modifiedCount === 1) {
      // Remove chunks left by earlier interrupted or failed attempts.
      await Chunk.deleteMany({ documentId, attemptId: { $ne: attemptId } });
    } else {
      await Chunk.deleteMany({ documentId, attemptId });
    }
  } catch (err) {
    await Chunk.deleteMany({ documentId, attemptId });
    const { message, retryable } = describeFailure(err);
    await DocumentModel.updateOne(current, {
      $set: { status: "failed", error: message, retryable, processingStartedAt: null },
    });
  }
}

export function scheduleProcessing(documentId: Types.ObjectId | string, attemptId: string): void {
  enqueue(() => processDocument(documentId, attemptId));
}

export const STALE_MESSAGE =
  "Processing was interrupted (the server restarted or took too long). Click Retry to index it again.";

/**
 * Marks documents stuck in "processing" longer than olderThanMs as failed and
 * retryable. Runs at startup (olderThanMs = 0: the in-memory queue is empty, so
 * any processing document is orphaned) and on every document list request.
 */
export async function markStaleDocuments(
  filter: { botId?: Types.ObjectId } = {},
  olderThanMs = env.PROCESSING_STALE_MINUTES * 60_000,
): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const result = await DocumentModel.updateMany(
    { ...filter, status: "processing", processingStartedAt: { $lte: cutoff } },
    { $set: { status: "failed", error: STALE_MESSAGE, retryable: true, processingStartedAt: null } },
  );
  return result.modifiedCount;
}
