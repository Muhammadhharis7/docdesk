import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { Chunk } from "../src/models/Chunk.js";
import { DocumentModel } from "../src/models/Document.js";
import { setEmbedder } from "../src/rag/embeddings.js";
import { STALE_MESSAGE, markStaleDocuments } from "../src/rag/ingest.js";
import { waitForIdle } from "../src/rag/queue.js";
import { FakeEmbedder, makePdf } from "./fixtures.js";
import { type TestClient, registeredClient } from "./helpers.js";

const app = createApp();
let fake: FakeEmbedder;

beforeEach(() => {
  fake = new FakeEmbedder();
  setEmbedder(fake);
});

afterAll(() => setEmbedder(null));

interface DocBody {
  id: string;
  filename: string;
  status: "processing" | "ready" | "failed";
  error: string | null;
  retryable: boolean;
  chunkCount: number;
}

async function ownerWithBot(email: string): Promise<{ client: TestClient; botId: string }> {
  const client = await registeredClient(app, email);
  const res = await client.call("post", "/bots", { name: "Docs bot" });
  return { client, botId: res.body.bot.id as string };
}

const faq = Array.from(
  { length: 40 },
  (_, i) => `Question ${i}: How long does delivery take to area ${i}? It takes ${i % 5} days. `,
).join("\n");

async function listDocs(client: TestClient, botId: string): Promise<DocBody[]> {
  const res = await client.call("get", `/bots/${botId}/documents`);
  expect(res.status).toBe(200);
  return res.body.documents as DocBody[];
}

describe("document upload and indexing", () => {
  it("uploads a TXT, processes it in the background and stores botId-scoped chunks", async () => {
    const { client, botId } = await ownerWithBot("txt@example.com");
    const res = await client.upload(`/bots/${botId}/documents`, Buffer.from(faq), "faq.txt");
    expect(res.status).toBe(202);
    expect(res.body.document).toMatchObject({ filename: "faq.txt", fileType: "txt", status: "processing" });
    expect(JSON.stringify(res.body)).not.toContain("pages");

    await waitForIdle();
    const [doc] = await listDocs(client, botId);
    expect(doc?.status).toBe("ready");
    expect(doc?.chunkCount).toBeGreaterThan(1);

    const chunks = await Chunk.find({ documentId: doc?.id }).lean();
    expect(chunks).toHaveLength(doc?.chunkCount ?? -1);
    for (const chunk of chunks) {
      expect(chunk.botId.toString()).toBe(botId);
      expect(chunk.embedding).toHaveLength(768);
      expect(chunk.text.length).toBeLessThanOrEqual(800);
      expect(chunk.source).toBe("faq.txt");
    }
    // Batched: ceil(chunks / EMBED_BATCH_SIZE=20) calls, not one call per chunk.
    expect(fake.calls).toBe(Math.ceil(chunks.length / 20));
    // Extracted text is dropped once indexing succeeds.
    expect((await DocumentModel.findById(doc?.id).select("+pages").lean())?.pages).toBeUndefined();
  });

  it("indexes PDFs with page-numbered sources", async () => {
    const { client, botId } = await ownerWithBot("pdf@example.com");
    const pdf = makePdf(["Our shop opens at nine in the morning.", "Returns are accepted within 14 days."]);
    expect((await client.upload(`/bots/${botId}/documents`, pdf, "policy.pdf")).status).toBe(202);
    await waitForIdle();
    const sources = (await Chunk.find({ botId }).lean()).map((c) => c.source).sort();
    expect(sources).toEqual(["policy.pdf (page 1)", "policy.pdf (page 2)"]);
  });

  it("stores an image-only PDF as failed with a clear, non-retryable message", async () => {
    const { client, botId } = await ownerWithBot("scan@example.com");
    const res = await client.upload(`/bots/${botId}/documents`, makePdf(["", ""]), "scan.pdf");
    expect(res.status).toBe(201);
    expect(res.body.document.status).toBe("failed");
    expect(res.body.document.error).toMatch(/no extractable text/i);
    expect(res.body.document.retryable).toBe(false);
    const retry = await client.call("post", `/bots/${botId}/documents/${res.body.document.id}/retry`);
    expect(retry.status).toBe(409);
  });

  it("rejects unsupported types, spoofed content, oversize and missing files", async () => {
    const { client, botId } = await ownerWithBot("limits@example.com");
    const path = `/bots/${botId}/documents`;

    const docx = await client.upload(path, Buffer.from("PK"), "report.docx");
    expect(docx.status).toBe(415);
    expect(docx.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");

    const spoofed = await client.upload(path, Buffer.from("not really a pdf"), "fake.pdf");
    expect(spoofed.status).toBe(415);
    expect(spoofed.body.error.code).toBe("INVALID_FILE_CONTENT");

    const big = await client.upload(path, Buffer.alloc(5 * 1024 * 1024 + 1, 97), "big.txt");
    expect(big.status).toBe(413);
    expect(big.body.error.message).toMatch(/5 MB/);

    const none = await client.call("post", path, {});
    expect(none.status).toBe(400);

    expect(await DocumentModel.countDocuments({ botId })).toBe(0);
  });

  it("requires a CSRF token for uploads", async () => {
    const { client, botId } = await ownerWithBot("csrf-up@example.com");
    const token = client.csrfToken;
    client.csrfToken = "";
    const res = await client.upload(`/bots/${botId}/documents`, Buffer.from(faq), "faq.txt");
    client.csrfToken = token;
    expect(res.status).toBe(403);
  });
});

describe("failure, retry and stale processing", () => {
  it("marks embedding failures as retryable and succeeds on retry", async () => {
    const { client, botId } = await ownerWithBot("retry@example.com");
    fake.failNext = 1;
    const up = await client.upload(`/bots/${botId}/documents`, Buffer.from(faq), "faq.txt");
    await waitForIdle();

    let [doc] = await listDocs(client, botId);
    expect(doc).toMatchObject({ status: "failed", retryable: true });
    expect(doc?.error).toMatch(/rate limit/i);
    expect(await Chunk.countDocuments({ documentId: up.body.document.id })).toBe(0);

    const retry = await client.call("post", `/bots/${botId}/documents/${doc?.id}/retry`);
    expect(retry.status).toBe(202);
    expect(retry.body.document.status).toBe("processing");
    await waitForIdle();

    [doc] = await listDocs(client, botId);
    expect(doc?.status).toBe("ready");
    expect(await Chunk.countDocuments({ documentId: doc?.id })).toBe(doc?.chunkCount);
  });

  it("marks stale processing documents as failed and retryable", async () => {
    const { client, botId } = await ownerWithBot("stale@example.com");
    const stuck = await DocumentModel.create({
      botId,
      filename: "stuck.txt",
      fileType: "txt",
      sizeBytes: 10,
      status: "processing",
      attemptId: "old-attempt",
      processingStartedAt: new Date(Date.now() - 16 * 60_000),
      pages: [{ page: null, text: faq }],
    });
    const fresh = await DocumentModel.create({
      botId,
      filename: "fresh.txt",
      fileType: "txt",
      sizeBytes: 10,
      status: "processing",
      attemptId: "live-attempt",
      processingStartedAt: new Date(),
      pages: [{ page: null, text: faq }],
    });

    const docs = await listDocs(client, botId);
    expect(docs.find((d) => d.id === stuck.id)).toMatchObject({ status: "failed", retryable: true, error: STALE_MESSAGE });
    expect(docs.find((d) => d.id === fresh.id)?.status).toBe("processing");

    // At startup every processing document is orphaned (olderThanMs = 0).
    expect(await markStaleDocuments({}, 0)).toBe(1);

    expect((await client.call("post", `/bots/${botId}/documents/${stuck.id}/retry`)).status).toBe(202);
    await waitForIdle();
    expect((await DocumentModel.findById(stuck.id).lean())?.status).toBe("ready");
  });
});

describe("deletion", () => {
  it("deletes a document together with its chunks", async () => {
    const { client, botId } = await ownerWithBot("delete@example.com");
    const up = await client.upload(`/bots/${botId}/documents`, Buffer.from(faq), "faq.txt");
    await waitForIdle();
    const id = up.body.document.id as string;
    expect(await Chunk.countDocuments({ documentId: id })).toBeGreaterThan(0);

    expect((await client.call("delete", `/bots/${botId}/documents/${id}`)).status).toBe(204);
    expect(await DocumentModel.exists({ _id: id })).toBeNull();
    expect(await Chunk.countDocuments({ documentId: id })).toBe(0);
    expect((await client.call("delete", `/bots/${botId}/documents/${id}`)).status).toBe(404);
  });

  it("deleting a bot removes its documents and chunks", async () => {
    const { client, botId } = await ownerWithBot("cascade@example.com");
    await client.upload(`/bots/${botId}/documents`, Buffer.from(faq), "faq.txt");
    await waitForIdle();
    expect((await client.call("delete", `/bots/${botId}`)).status).toBe(204);
    expect(await DocumentModel.countDocuments({ botId })).toBe(0);
    expect(await Chunk.countDocuments({ botId })).toBe(0);
  });
});

describe("tenant isolation for documents", () => {
  it("never lets one owner list, upload to, retry or delete another owner's documents", async () => {
    const alice = await ownerWithBot("alice-docs@example.com");
    const bob = await registeredClient(app, "bob-docs@example.com");
    const up = await alice.client.upload(`/bots/${alice.botId}/documents`, Buffer.from(faq), "faq.txt");
    await waitForIdle();
    const docId = up.body.document.id as string;
    const base = `/bots/${alice.botId}/documents`;

    expect((await bob.call("get", base)).status).toBe(404);
    expect((await bob.upload(base, Buffer.from("hijack"), "x.txt")).status).toBe(404);
    expect((await bob.call("post", `${base}/${docId}/retry`)).status).toBe(404);
    expect((await bob.call("delete", `${base}/${docId}`)).status).toBe(404);

    // Bob's own bot cannot reach Alice's document id either.
    const bobBot = await bob.call("post", "/bots", { name: "Bob bot" });
    expect((await bob.call("delete", `/bots/${bobBot.body.bot.id}/documents/${docId}`)).status).toBe(404);

    expect(await DocumentModel.countDocuments({ botId: alice.botId })).toBe(1);
    expect(await Chunk.countDocuments({ documentId: docId })).toBeGreaterThan(0);
  });
});
