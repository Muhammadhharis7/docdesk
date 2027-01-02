import { env } from "../config/env.js";

export interface Embedder {
  /** Embeds document chunks; returns one L2-normalised vector per input, in order. */
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export class EmbeddingError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "EmbeddingError";
    this.retryable = retryable;
  }
}

export function l2Normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) throw new EmbeddingError("Gemini returned an all-zero embedding.", true);
  return vector.map((value) => value / norm);
}

type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export interface GeminiEmbedderOptions {
  apiKey: string;
  model: string;
  dimensions: number;
  maxRetries: number;
  baseUrl?: string;
  fetchFn?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

interface GeminiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: { "@type"?: string; retryDelay?: string }[];
  };
}

const MAX_BACKOFF_MS = 60_000;
const MAX_SERVER_RETRY_DELAY_MS = 120_000;

/** Reads google.rpc.RetryInfo.retryDelay (e.g. "13s" or "13.5s") from a 429 body. */
export function parseRetryDelayMs(body: GeminiErrorBody | null): number | null {
  const info = body?.error?.details?.find((detail) => detail["@type"]?.endsWith("RetryInfo"));
  const match = info?.retryDelay?.match(/^(\d+(?:\.\d+)?)s$/);
  if (!match?.[1]) return null;
  return Math.min(Math.ceil(Number(match[1]) * 1000), MAX_SERVER_RETRY_DELAY_MS);
}

function describeHttpError(status: number, body: GeminiErrorBody | null): string {
  const detail = body?.error?.message ?? "";
  if (status === 429) {
    return "Gemini rate limit or daily quota reached (free tier). Wait a minute, then click Retry.";
  }
  if (status === 401 || status === 403) {
    return "The Gemini API key is missing, invalid or not allowed to use this model. Check GEMINI_API_KEY.";
  }
  if (status === 400 || status === 404) {
    return `Gemini rejected the embedding request: ${detail || `HTTP ${status}`}`;
  }
  return `Gemini is temporarily unavailable (HTTP ${status}). Please retry.`;
}

/**
 * Gemini embeddings over REST (models/{model}:batchEmbedContents).
 * One HTTP request per batch, exponential backoff with jitter on 429/5xx/network
 * errors, honouring the server's RetryInfo delay when present.
 */
export class GeminiEmbedder implements Embedder {
  private readonly options: Required<GeminiEmbedderOptions>;

  constructor(options: GeminiEmbedderOptions) {
    this.options = {
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      fetchFn: (input, init) => fetch(input, init),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      random: Math.random,
      ...options,
    };
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return this.batchEmbed(texts, "RETRIEVAL_DOCUMENT");
  }

  private backoffMs(attempt: number, body: GeminiErrorBody | null): number {
    const serverDelay = parseRetryDelayMs(body);
    const jitter = Math.floor(this.options.random() * 500);
    if (serverDelay !== null) return serverDelay + jitter;
    return Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) + jitter;
  }

  private async batchEmbed(texts: string[], taskType: string): Promise<number[][]> {
    if (texts.length === 0) return [];
    const { apiKey, model, dimensions, maxRetries, baseUrl, fetchFn, sleep } = this.options;
    if (!apiKey) throw new EmbeddingError("GEMINI_API_KEY is not set on the server.", false);

    const url = `${baseUrl}/models/${model}:batchEmbedContents`;
    const payload = JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: dimensions,
      })),
    });

    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: payload,
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        if (attempt >= maxRetries) {
          throw new EmbeddingError("Could not reach the Gemini API. Please retry.", true);
        }
        await sleep(this.backoffMs(attempt, null));
        continue;
      }

      if (response.ok) {
        const data = (await response.json()) as { embeddings?: { values?: number[] }[] };
        const embeddings = data.embeddings ?? [];
        if (embeddings.length !== texts.length) {
          throw new EmbeddingError(`Gemini returned ${embeddings.length} embeddings for ${texts.length} inputs.`, true);
        }
        return embeddings.map(({ values }) => {
          if (!values || values.length !== dimensions) {
            throw new EmbeddingError(
              `Gemini returned ${values?.length ?? 0}-dimensional embeddings; expected ${dimensions}. Check EMBED_DIMENSIONS.`,
              false,
            );
          }
          // Gemini only normalises 3072-d output; truncated (e.g. 768-d) vectors must be normalised here.
          return l2Normalize(values);
        });
      }

      let body: GeminiErrorBody | null = null;
      try {
        body = (await response.json()) as GeminiErrorBody;
      } catch {
        body = null;
      }
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= maxRetries) {
        throw new EmbeddingError(describeHttpError(response.status, body), retryable);
      }
      await sleep(this.backoffMs(attempt, body));
    }
  }
}

let embedder: Embedder | null = null;

export function getEmbedder(): Embedder {
  embedder ??= new GeminiEmbedder({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_EMBED_MODEL,
    dimensions: env.EMBED_DIMENSIONS,
    maxRetries: env.EMBED_MAX_RETRIES,
  });
  return embedder;
}

/** Test hook: swap in a fake embedder (pass null to restore the Gemini client). */
export function setEmbedder(next: Embedder | null): void {
  embedder = next;
}
