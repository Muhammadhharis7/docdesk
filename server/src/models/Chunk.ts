import { Schema, model } from "mongoose";

const chunkSchema = new Schema(
  {
    botId: { type: Schema.Types.ObjectId, ref: "Bot", required: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
    attemptId: { type: String, required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    // Human-readable citation, e.g. "menu.pdf (page 3)".
    source: { type: String, required: true },
    // L2-normalised vector; searched by the Atlas Vector Search index
    // (see src/rag/vector-index.ts), which also indexes botId as a filter.
    embedding: { type: [Number], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

chunkSchema.index({ documentId: 1, attemptId: 1 });
chunkSchema.index({ botId: 1 });

export const Chunk = model("Chunk", chunkSchema);
