import { Schema, model, type Types } from "mongoose";

export const DOCUMENT_STATUSES = ["processing", "ready", "failed"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const FILE_TYPES = ["pdf", "txt", "md"] as const;
export type FileType = (typeof FILE_TYPES)[number];

const pageSchema = new Schema(
  {
    page: { type: Number, default: null },
    text: { type: String, required: true },
  },
  { _id: false },
);

const documentSchema = new Schema(
  {
    botId: { type: Schema.Types.ObjectId, ref: "Bot", required: true },
    filename: { type: String, required: true, maxlength: 200 },
    fileType: { type: String, enum: FILE_TYPES, required: true },
    sizeBytes: { type: Number, required: true, min: 0 },
    status: { type: String, enum: DOCUMENT_STATUSES, required: true, default: "processing" },
    error: { type: String, default: null },
    // false when retrying cannot help (image-only PDF, too long): upload a fixed file instead.
    retryable: { type: Boolean, default: false },
    chunkCount: { type: Number, default: 0 },
    pageCount: { type: Number, default: null },
    // Identifies the current indexing run, so a superseded run can never mark the doc ready.
    attemptId: { type: String, default: null },
    processingStartedAt: { type: Date, default: null },
    // Extracted text kept until indexing succeeds, so failed documents can be retried
    // without re-uploading. Never returned by default.
    pages: { type: [pageSchema], select: false, default: undefined },
  },
  { timestamps: true },
);

documentSchema.index({ botId: 1, createdAt: -1 });
documentSchema.index({ status: 1, processingStartedAt: 1 });

export const DocumentModel = model("Document", documentSchema);

export interface StoredPage {
  page: number | null;
  text: string;
}

export interface DocumentRecord {
  _id: Types.ObjectId;
  botId: Types.ObjectId;
  filename: string;
  fileType: FileType;
  sizeBytes: number;
  status: DocumentStatus;
  error?: string | null;
  retryable?: boolean;
  chunkCount?: number;
  pageCount?: number | null;
  attemptId?: string | null;
  processingStartedAt?: Date | null;
  pages?: StoredPage[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicDocument {
  id: string;
  botId: string;
  filename: string;
  fileType: FileType;
  sizeBytes: number;
  status: DocumentStatus;
  error: string | null;
  retryable: boolean;
  chunkCount: number;
  pageCount: number | null;
  createdAt: string;
  updatedAt: string;
}

export function toPublicDocument(doc: DocumentRecord): PublicDocument {
  return {
    id: doc._id.toString(),
    botId: doc.botId.toString(),
    filename: doc.filename,
    fileType: doc.fileType,
    sizeBytes: doc.sizeBytes,
    status: doc.status,
    error: doc.error ?? null,
    retryable: doc.status === "failed" && Boolean(doc.retryable),
    chunkCount: doc.chunkCount ?? 0,
    pageCount: doc.pageCount ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
