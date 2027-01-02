import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, checkFile, formatBytes } from "./documents";

const file = (name: string, size: number) => new File([new Uint8Array(size)], name);

describe("checkFile", () => {
  it("accepts supported types within the size limit", () => {
    expect(checkFile(file("menu.PDF", 100), DEFAULT_LIMITS)).toBeNull();
    expect(checkFile(file("faq.md", 100), DEFAULT_LIMITS)).toBeNull();
  });

  it("rejects other types, empty files and files over the limit", () => {
    expect(checkFile(file("report.docx", 100), DEFAULT_LIMITS)).toMatch(/Only PDF/);
    expect(checkFile(file("empty.txt", 0), DEFAULT_LIMITS)).toMatch(/empty/);
    expect(checkFile(file("big.txt", 5 * 1024 * 1024 + 1), DEFAULT_LIMITS)).toMatch(/5 MB/);
  });
});

describe("formatBytes", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
