import { createHash } from "node:crypto";
import { EmbeddingError, type Embedder, l2Normalize } from "../src/rag/embeddings.js";

/**
 * Builds a minimal valid PDF. Each entry is one page; an empty string produces
 * a page with no text layer (like a scanned/image-only page).
 */
export function makePdf(pages: string[]): Buffer {
  const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((text, i) => {
    const pageNum = 4 + i * 2;
    const contentNum = pageNum + 1;
    const stream = text ? `BT /F1 12 Tf 72 720 Td (${escape(text)}) Tj ET` : "";
    objects[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNum} 0 R >>`;
    objects[contentNum] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
  });

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = Buffer.byteLength(out);
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n++) out += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** Deterministic, offline stand-in for Gemini. */
export class FakeEmbedder implements Embedder {
  calls = 0;
  failNext = 0;
  readonly dimensions: number;

  constructor(dimensions = 768) {
    this.dimensions = dimensions;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    this.calls += 1;
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new EmbeddingError("Gemini rate limit or daily quota reached (free tier). Wait a minute, then click Retry.", true);
    }
    return texts.map((text) => {
      const seed = createHash("sha256").update(text).digest();
      return l2Normalize(Array.from({ length: this.dimensions }, (_, i) => (seed[i % seed.length] ?? 1) - 127.5));
    });
  }
}
