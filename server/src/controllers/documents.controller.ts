import path from "node:path";
import type { Request, RequestHandler, Response } from "express";
import multer from "multer";
import type { Types } from "mongoose";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http-error.js";
import { currentUser } from "../middleware/auth.js";
import { Bot } from "../models/Bot.js";
import { Chunk } from "../models/Chunk.js";
import { DocumentModel, type DocumentRecord, toPublicDocument } from "../models/Document.js";
import { ACCEPTED_EXTENSIONS, ExtractionError, detectFileType, extractDocument } from "../rag/extract.js";
import { markStaleDocuments, newAttempt, scheduleProcessing } from "../rag/ingest.js";

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const maxUploadBytes = Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024);

function botNotFound(): HttpError {
  return new HttpError(404, "BOT_NOT_FOUND", "Bot not found.");
}

/** Loads the bot from :id only if it belongs to the signed-in owner (else 404). */
export const requireOwnedBot: RequestHandler = async (req, res, next) => {
  const id = req.params.id;
  if (typeof id !== "string" || !OBJECT_ID.test(id)) throw botNotFound();
  const bot = await Bot.findOne({ _id: id, ownerId: currentUser(req).id }).select("_id").lean();
  if (!bot) throw botNotFound();
  res.locals.botId = bot._id;
  next();
};

function ownedBotId(res: Response): Types.ObjectId {
  return res.locals.botId as Types.ObjectId;
}

function documentFilter(req: Request, res: Response): { _id: string; botId: Types.ObjectId } {
  const docId = req.params.docId;
  if (typeof docId !== "string" || !OBJECT_ID.test(docId)) {
    throw new HttpError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  }
  return { _id: docId, botId: ownedBotId(res) };
}

/** Busboy decodes multipart filenames as latin1; recover UTF-8 names and strip paths/control chars. */
export function cleanFilename(raw: string): string {
  const utf8 = Buffer.from(raw, "latin1").toString("utf8");
  const decoded = utf8.includes("\uFFFD") ? raw : utf8;
  // eslint-disable-next-line no-control-regex
  const name = path.basename(decoded).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (name || "document").slice(-200);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1, fields: 0, parts: 1 },
  fileFilter: (_req, file, callback) => {
    if (detectFileType(cleanFilename(file.originalname))) callback(null, true);
    else callback(new HttpError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF, TXT and MD files are supported."));
  },
}).single("file");

/** Runs multer and converts its errors into API errors with clear messages. */
export const parseUpload: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        next(new HttpError(413, "FILE_TOO_LARGE", `File is larger than ${env.MAX_UPLOAD_MB} MB.`));
      } else {
        next(new HttpError(400, "INVALID_UPLOAD", "Send exactly one file in the \"file\" field."));
      }
      return;
    }
    next(err);
  });
};

export const listDocuments: RequestHandler = async (_req, res) => {
  const botId = ownedBotId(res);
  await markStaleDocuments({ botId });
  const docs = await DocumentModel.find({ botId }).sort({ createdAt: -1 }).lean<DocumentRecord[]>();
  res.json({
    documents: docs.map(toPublicDocument),
    limits: { maxUploadMb: env.MAX_UPLOAD_MB, acceptedExtensions: ACCEPTED_EXTENSIONS },
  });
};

export const uploadDocument: RequestHandler = async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "FILE_REQUIRED", "Choose a PDF, TXT or MD file to upload.");
  const filename = cleanFilename(file.originalname);
  const fileType = detectFileType(filename);
  if (!fileType) throw new HttpError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF, TXT and MD files are supported.");
  if (file.size === 0) throw new HttpError(400, "EMPTY_FILE", "This file is empty.");

  const base = { botId: ownedBotId(res), filename, fileType, sizeBytes: file.size };
  let extracted;
  try {
    extracted = await extractDocument(file.buffer, fileType);
  } catch (err) {
    if (!(err instanceof ExtractionError)) throw err;
    if (err.kind === "invalid") throw new HttpError(415, "INVALID_FILE_CONTENT", err.message);
    // A real file we can't index (image-only/encrypted PDF): keep it visible with the reason.
    const failed = await DocumentModel.create({ ...base, status: "failed", error: err.message, retryable: false });
    res.status(201).json({ document: toPublicDocument(failed.toObject() as DocumentRecord) });
    return;
  }

  const attempt = newAttempt();
  const doc = await DocumentModel.create({
    ...base,
    status: "processing",
    pages: extracted.pages,
    pageCount: extracted.pageCount,
    ...attempt,
  });
  scheduleProcessing(doc._id, attempt.attemptId);
  res.status(202).json({ document: toPublicDocument(doc.toObject() as DocumentRecord) });
};

export const retryDocument: RequestHandler = async (req, res) => {
  const filter = documentFilter(req, res);
  const doc = await DocumentModel.findOne(filter).select("+pages").lean<DocumentRecord>();
  if (!doc) throw new HttpError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  if (doc.status !== "failed") {
    throw new HttpError(409, "NOT_RETRYABLE", "Only failed documents can be retried.");
  }
  if (!doc.retryable || !doc.pages?.length) {
    throw new HttpError(409, "NOT_RETRYABLE", "Retrying won't help this file. Fix it and upload it again.");
  }

  const attempt = newAttempt();
  const updated = await DocumentModel.findOneAndUpdate(
    { ...filter, status: "failed" },
    { $set: { status: "processing", error: null, retryable: false, ...attempt } },
    { returnDocument: "after" },
  ).lean<DocumentRecord>();
  if (!updated) throw new HttpError(409, "NOT_RETRYABLE", "This document is already being processed.");
  scheduleProcessing(updated._id, attempt.attemptId);
  res.status(202).json({ document: toPublicDocument(updated) });
};

export const deleteDocument: RequestHandler = async (req, res) => {
  const filter = documentFilter(req, res);
  // Deleting the document first makes any in-flight indexing run stop and clean up.
  const doc = await DocumentModel.findOneAndDelete(filter).lean();
  if (!doc) throw new HttpError(404, "DOCUMENT_NOT_FOUND", "Document not found.");
  await Chunk.deleteMany({ documentId: doc._id, botId: filter.botId });
  res.status(204).end();
};
