import { extractText as extractPdfText, getDocumentProxy } from "unpdf";
import type { FileType, StoredPage } from "../models/Document.js";
import { normalizeWhitespace } from "./chunker.js";

/**
 * "invalid": the bytes are not what the extension claims (reject the upload).
 * "unreadable": a real file we cannot index (store it as failed with this message).
 */
export type ExtractionFailure = "invalid" | "unreadable";

export class ExtractionError extends Error {
  readonly kind: ExtractionFailure;

  constructor(kind: ExtractionFailure, message: string) {
    super(message);
    this.name = "ExtractionError";
    this.kind = kind;
  }
}

export interface ExtractedDocument {
  pages: StoredPage[];
  pageCount: number | null;
}

// Fewer non-whitespace characters than this across the whole PDF means there is
// no real text layer (scanned pages, or only page numbers/headers).
const MIN_PDF_TEXT_CHARS = 20;

export const ACCEPTED_EXTENSIONS = [".pdf", ".txt", ".md", ".markdown"] as const;

export function detectFileType(filename: string): FileType | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".txt")) return "txt";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";
  return null;
}

function nonWhitespaceLength(pages: StoredPage[]): number {
  return pages.reduce((sum, page) => sum + page.text.replace(/\s/g, "").length, 0);
}

async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  // The PDF spec allows the header anywhere in the first 1024 bytes.
  if (!buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    throw new ExtractionError("invalid", "This file is not a valid PDF.");
  }

  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch (err) {
    if (err instanceof Error && err.name === "PasswordException") {
      throw new ExtractionError("unreadable", "This PDF is password-protected. Remove the password and upload it again.");
    }
    throw new ExtractionError("unreadable", "This PDF could not be read. It may be damaged. Try re-exporting it.");
  }

  try {
    const { totalPages, text } = await extractPdfText(pdf, { mergePages: false });
    const pages = text
      .map((pageText, index) => ({ page: index + 1, text: normalizeWhitespace(pageText) }))
      .filter((page) => page.text.length > 0);
    if (nonWhitespaceLength(pages) < MIN_PDF_TEXT_CHARS) {
      throw new ExtractionError(
        "unreadable",
        "This PDF has no extractable text. It looks like a scanned or image-only document. " +
          "Export it as a text-based PDF (or run OCR on it) and upload it again.",
      );
    }
    return { pages, pageCount: totalPages };
  } finally {
    await pdf.cleanup();
  }
}

function extractPlainText(buffer: Buffer): ExtractedDocument {
  if (buffer.includes(0)) {
    throw new ExtractionError("invalid", "This file contains binary data. Upload a plain-text .txt or .md file.");
  }
  let text: string;
  try {
    // fatal: reject invalid UTF-8 instead of silently inserting replacement characters.
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new ExtractionError("invalid", "This file is not UTF-8 text. Save it as UTF-8 and upload it again.");
  }
  const clean = normalizeWhitespace(text);
  if (!clean) throw new ExtractionError("unreadable", "This file is empty.");
  return { pages: [{ page: null, text: clean }], pageCount: null };
}

export async function extractDocument(buffer: Buffer, fileType: FileType): Promise<ExtractedDocument> {
  return fileType === "pdf" ? extractPdf(buffer) : extractPlainText(buffer);
}
