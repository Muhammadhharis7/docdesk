import { describe, expect, it } from "vitest";
import { chunkText, normalizeWhitespace } from "../src/rag/chunker.js";

const sentence = (i: number) => `Sentence number ${i} talks about delivery times and refund rules. `;
const longText = Array.from({ length: 120 }, (_, i) => sentence(i)).join("");

describe("normalizeWhitespace", () => {
  it("collapses spaces and extra blank lines but keeps paragraphs", () => {
    expect(normalizeWhitespace("  a\t\tb \r\n\r\n\r\n\r\nc  ")).toBe("a b\n\nc");
  });
});

describe("chunkText", () => {
  it("returns nothing for blank text and one chunk for short text", () => {
    expect(chunkText("   \n ", 800, 150)).toEqual([]);
    expect(chunkText("Short FAQ answer.", 800, 150)).toEqual(["Short FAQ answer."]);
  });

  it("keeps every chunk within the size limit", () => {
    const chunks = chunkText(longText, 800, 150);
    expect(chunks.length).toBeGreaterThan(5);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(800);
  });

  it("overlaps neighbouring chunks by roughly the configured amount", () => {
    const chunks = chunkText(longText, 800, 150);
    for (let i = 1; i < chunks.length; i++) {
      const previous = chunks[i - 1] ?? "";
      const head = (chunks[i] ?? "").slice(0, 100);
      expect(previous).toContain(head);
    }
  });

  it("prefers sentence boundaries and never loses text", () => {
    const chunks = chunkText(longText, 800, 150);
    for (const chunk of chunks.slice(0, -1)) expect(chunk.endsWith(".")).toBe(true);
    for (let i = 0; i < 120; i++) {
      expect(chunks.some((chunk) => chunk.includes(`Sentence number ${i} `))).toBe(true);
    }
  });

  it("still makes progress on text without any spaces", () => {
    const chunks = chunkText("x".repeat(5000), 800, 150);
    expect(chunks.every((chunk) => chunk.length <= 800)).toBe(true);
    expect(chunks.length).toBeGreaterThanOrEqual(7);
    expect(chunks.length).toBeLessThan(10);
  });
});
