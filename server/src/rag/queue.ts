/**
 * In-process FIFO queue: documents are indexed one at a time so a burst of
 * uploads cannot multiply Gemini requests past the free-tier rate limit.
 * Jobs are lost if the process restarts; stale "processing" documents are then
 * marked failed and can be retried (see markStaleDocuments).
 */
let tail: Promise<void> = Promise.resolve();
let pending = 0;

export function enqueue(task: () => Promise<void>): void {
  pending += 1;
  tail = tail
    .then(task)
    .catch((err: unknown) => console.error("[ingest-queue] job failed:", err))
    .finally(() => {
      pending -= 1;
    });
}

/** Resolves once every queued job has finished (used by tests and shutdown). */
export async function waitForIdle(): Promise<void> {
  while (pending > 0) await tail;
}
