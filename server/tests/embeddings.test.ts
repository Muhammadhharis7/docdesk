import { describe, expect, it, vi } from "vitest";
import { EmbeddingError, GeminiEmbedder, parseRetryDelayMs } from "../src/rag/embeddings.js";
import { vectorIndexDefinition } from "../src/rag/vector-index.js";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function okEmbeddings(count: number, dims = 768): Response {
  return jsonResponse(200, {
    embeddings: Array.from({ length: count }, () => ({ values: Array.from({ length: dims }, () => 3) })),
  });
}

const rateLimited = () =>
  jsonResponse(429, {
    error: {
      code: 429,
      status: "RESOURCE_EXHAUSTED",
      message: "Quota exceeded",
      details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "7s" }],
    },
  });

function makeEmbedder(fetchFn: ReturnType<typeof vi.fn>, maxRetries = 3) {
  const sleep = vi.fn(async (_ms: number) => undefined);
  const embedder = new GeminiEmbedder({
    apiKey: "test-key",
    model: "gemini-embedding-001",
    dimensions: 768,
    maxRetries,
    fetchFn: fetchFn as unknown as (input: string, init: RequestInit) => Promise<Response>,
    sleep,
    random: () => 0,
  });
  return { embedder, sleep };
}

describe("GeminiEmbedder (mocked fetch)", () => {
  it("sends one batchEmbedContents request with model, task type and 768 dimensions", async () => {
    const fetchFn = vi.fn(async () => okEmbeddings(2));
    const { embedder } = makeEmbedder(fetchFn);
    await embedder.embedDocuments(["first chunk", "second chunk"]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(init.body)) as { requests: Record<string, unknown>[] };
    expect(body.requests).toHaveLength(2);
    expect(body.requests[0]).toEqual({
      model: "models/gemini-embedding-001",
      content: { parts: [{ text: "first chunk" }] },
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: 768,
    });
  });

  it("L2-normalises every returned vector", async () => {
    const { embedder } = makeEmbedder(vi.fn(async () => okEmbeddings(1)));
    const [vector = []] = await embedder.embedDocuments(["x"]);
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    expect(vector).toHaveLength(768);
    expect(norm).toBeCloseTo(1, 10);
  });

  it("retries 429s using the server's RetryInfo delay, then succeeds", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(rateLimited())
      .mockResolvedValueOnce(rateLimited())
      .mockResolvedValueOnce(okEmbeddings(1));
    const { embedder, sleep } = makeEmbedder(fetchFn);
    await expect(embedder.embedDocuments(["x"])).resolves.toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([7000, 7000]);
  });

  it("uses exponential backoff for 5xx and network errors without RetryInfo", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { error: { message: "overloaded" } }))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(okEmbeddings(1));
    const { embedder, sleep } = makeEmbedder(fetchFn);
    await embedder.embedDocuments(["x"]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000]);
  });

  it("gives up after maxRetries with a clear, retryable error", async () => {
    const fetchFn = vi.fn(async () => rateLimited());
    const { embedder } = makeEmbedder(fetchFn, 2);
    const error = await embedder.embedDocuments(["x"]).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(EmbeddingError);
    expect((error as EmbeddingError).retryable).toBe(true);
    expect((error as EmbeddingError).message).toMatch(/rate limit/i);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("does not retry client errors such as an invalid key", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(403, { error: { message: "API key not valid" } }));
    const { embedder, sleep } = makeEmbedder(fetchFn);
    await expect(embedder.embedDocuments(["x"])).rejects.toThrow(/GEMINI_API_KEY/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("rejects embeddings whose size does not match the configured dimensions", async () => {
    const { embedder } = makeEmbedder(vi.fn(async () => okEmbeddings(1, 3072)));
    await expect(embedder.embedDocuments(["x"])).rejects.toThrow(/EMBED_DIMENSIONS/);
  });
});

describe("parseRetryDelayMs", () => {
  it("parses fractional seconds and ignores bodies without RetryInfo", () => {
    expect(parseRetryDelayMs({ error: { details: [{ "@type": "x.RetryInfo", retryDelay: "1.5s" }] } })).toBe(1500);
    expect(parseRetryDelayMs({ error: { message: "nope" } })).toBeNull();
    expect(parseRetryDelayMs(null)).toBeNull();
  });
});

describe("vectorIndexDefinition", () => {
  it("matches the embedding size and filters by botId", () => {
    const definition = vectorIndexDefinition(768);
    expect(definition.fields).toContainEqual({ type: "vector", path: "embedding", numDimensions: 768, similarity: "cosine" });
    expect(definition.fields).toContainEqual({ type: "filter", path: "botId" });
  });
});
