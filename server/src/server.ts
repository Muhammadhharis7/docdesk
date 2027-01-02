import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDb, disconnectDb } from "./config/db.js";
import { markStaleDocuments } from "./rag/ingest.js";

async function main(): Promise<void> {
  await connectDb(env.MONGODB_URI);
  // The ingest queue lives in memory, so after a restart every "processing"
  // document is orphaned: mark them failed (retryable) right away.
  const orphaned = await markStaleDocuments({}, 0);
  if (orphaned > 0) console.log(`[docdesk] marked ${orphaned} interrupted document(s) as failed`);
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[docdesk] API listening on :${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (signal: string) => {
    console.log(`[docdesk] ${signal} received, shutting down`);
    server.close(() => {
      void disconnectDb().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err: unknown) => {
  console.error("[docdesk] failed to start:", err);
  process.exit(1);
});
