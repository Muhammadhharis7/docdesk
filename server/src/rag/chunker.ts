/** Collapses runs of spaces/tabs and blank lines while keeping paragraph breaks. */
export function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v\u00a0 ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Preferred split points, strongest first. A chunk ends at the last boundary
// found in its second half, so chunks rarely cut a sentence or word in two.
const BOUNDARIES = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "];

/**
 * Splits text into chunks of at most `size` characters, each starting about
 * `overlap` characters before the previous chunk ended, so a fact that spans a
 * split point still appears whole in at least one chunk.
 * Requires overlap < size / 2 (enforced by config), which guarantees progress.
 */
export function chunkText(text: string, size: number, overlap: number): string[] {
  const clean = normalizeWhitespace(text);
  if (!clean) return [];

  const chunks: string[] = [];
  const minLength = Math.floor(size / 2);
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const window = clean.slice(start, end);
      for (const boundary of BOUNDARIES) {
        const index = window.lastIndexOf(boundary);
        if (index >= minLength) {
          end = start + index + boundary.length;
          break;
        }
      }
    }

    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;

    let next = Math.max(end - overlap, start + 1);
    // Begin the overlap at a word boundary rather than mid-word.
    const space = clean.indexOf(" ", next);
    if (space !== -1 && space + 1 < end) next = space + 1;
    start = next;
  }

  return chunks;
}
