import { Router } from "express";
import {
  deleteDocument,
  listDocuments,
  parseUpload,
  requireOwnedBot,
  retryDocument,
  uploadDocument,
} from "../controllers/documents.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { csrfProtection } from "../middleware/csrf.js";

// Mounted at /bots/:id/documents. Ownership is checked before the upload body
// is parsed, so nobody can push files into another owner's bot.
export const documentsRouter = Router({ mergeParams: true });

documentsRouter.use(csrfProtection, requireAuth, requireOwnedBot);
documentsRouter.get("/", listDocuments);
documentsRouter.post("/", parseUpload, uploadDocument);
documentsRouter.post("/:docId/retry", retryDocument);
documentsRouter.delete("/:docId", deleteDocument);
