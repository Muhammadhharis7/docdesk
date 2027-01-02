/**
 * Creates (or updates) the Atlas Vector Search index on `chunks`, then waits
 * until it is queryable. Safe to run repeatedly.
 *
 *   npm run index:vector            (local, uses server/.env)
 *   node dist/scripts/create-vector-index.js   (Render shell / production build)
 *
 * Requires an Atlas cluster (or the mongodb-atlas-local Docker image).
 * Free M0 clusters allow at most 3 search/vector indexes.
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDb, disconnectDb } from "../config/db.js";
import { vectorIndexDefinition } from "../rag/vector-index.js";

const COLLECTION = "chunks";
const POLL_MS = 5_000;
const TIMEOUT_MS = 5 * 60_000;

interface SearchIndexInfo {
  name: string;
  status?: string;
  queryable?: boolean;
  latestDefinition?: unknown;
}

async function main(): Promise<void> {
  await connectDb(env.MONGODB_URI);
  const db = mongoose.connection.db;
  if (!db) throw new Error("No database connection");

  const exists = await db.listCollections({ name: COLLECTION }).hasNext();
  if (!exists) await db.createCollection(COLLECTION);
  const collection = db.collection(COLLECTION);

  const name = env.VECTOR_INDEX_NAME;
  const definition = vectorIndexDefinition(env.EMBED_DIMENSIONS);
  const [existing] = (await collection.listSearchIndexes(name).toArray()) as SearchIndexInfo[];

  if (!existing) {
    await collection.createSearchIndex({ name, type: "vectorSearch", definition });
    console.log(`Creating vector index "${name}" (${env.EMBED_DIMENSIONS} dims, filter: botId, documentId)…`);
  } else if (JSON.stringify(existing.latestDefinition) !== JSON.stringify(definition)) {
    await collection.updateSearchIndex(name, definition);
    console.log(`Updating vector index "${name}" to ${env.EMBED_DIMENSIONS} dims…`);
  } else {
    console.log(`Vector index "${name}" already matches the configuration.`);
  }

  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    const [info] = (await collection.listSearchIndexes(name).toArray()) as SearchIndexInfo[];
    if (info?.queryable && info.status === "READY") {
      console.log(`Vector index "${name}" is READY.`);
      break;
    }
    if (info?.status === "FAILED") throw new Error(`Index build failed: ${JSON.stringify(info)}`);
    if (Date.now() > deadline) {
      console.log(`Still building (status: ${info?.status ?? "unknown"}). Check Atlas → Search & Vector Search.`);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

main()
  .catch((err: unknown) => {
    console.error("[create-vector-index] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
