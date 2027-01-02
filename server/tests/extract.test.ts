import { describe, expect, it } from "vitest";
import { ExtractionError, detectFileType, extractDocument } from "../src/rag/extract.js";
import { makePdf } from "./fixtures.js";

async function extractionError(promise: Promise<unknown>): Promise<ExtractionError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof ExtractionError) return err;
    throw err;
  }
  throw new Error("expected extraction to fail");
}

describe("detectFileType", () => {
  it("accepts only pdf, txt and md extensions", () => {
    expect(detectFileType("Menu.PDF")).toBe("pdf");
    expect(detectFileType("faq.txt")).toBe("txt");
    expect(detectFileType("guide.md")).toBe("md");
    expect(detectFileType("guide.markdown")).toBe("md");
    expect(detectFileType("report.docx")).toBeNull();
    expect(detectFileType("evil.pdf.exe")).toBeNull();
  });
});

describe("extractDocument", () => {
  it("extracts text per page from a PDF", async () => {
    const pdf = makePdf(["Delivery takes two days in Karachi.", "Refunds are issued within a week."]);
    const result = await extractDocument(pdf, "pdf");
    expect(result.pageCount).toBe(2);
    expect(result.pages).toEqual([
      { page: 1, text: expect.stringContaining("Delivery takes two days") },
      { page: 2, text: expect.stringContaining("Refunds are issued") },
    ]);
  });

  it("fails image-only PDFs with a clear, non-retryable message", async () => {
    const err = await extractionError(extractDocument(makePdf(["", ""]), "pdf"));
    expect(err.kind).toBe("unreadable");
    expect(err.message).toMatch(/no extractable text/i);
    expect(err.message).toMatch(/scanned or image-only/i);
  });

  it("rejects files whose content does not match the .pdf extension", async () => {
    const err = await extractionError(extractDocument(Buffer.from("just text"), "pdf"));
    expect(err.kind).toBe("invalid");
  });

  it("reports damaged PDFs as unreadable", async () => {
    const err = await extractionError(extractDocument(Buffer.from("%PDF-1.4\ngarbage"), "pdf"));
    expect(err.kind).toBe("unreadable");
  });

  it("reads UTF-8 text and Markdown, stripping the BOM", async () => {
    const txt = await extractDocument(Buffer.from("\uFEFFDelivery kitni der mein hoti hai?\n\n\n\nDo din."), "txt");
    expect(txt).toEqual({ pages: [{ page: null, text: "Delivery kitni der mein hoti hai?\n\nDo din." }], pageCount: null });
    const md = await extractDocument(Buffer.from("# Hours\n\nOpen 9 to 5."), "md");
    expect(md.pages[0]?.text).toBe("# Hours\n\nOpen 9 to 5.");
  });

  it("rejects binary or non-UTF-8 text files and empty files", async () => {
    expect((await extractionError(extractDocument(Buffer.from([0x50, 0x4b, 0x00, 0x01]), "txt"))).kind).toBe("invalid");
    expect((await extractionError(extractDocument(Buffer.from([0xff, 0xfe, 0x41]), "txt"))).kind).toBe("invalid");
    expect((await extractionError(extractDocument(Buffer.from("  \n "), "md"))).message).toMatch(/empty/i);
  });
});
