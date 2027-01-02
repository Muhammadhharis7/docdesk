import { existsSync } from "node:fs";
import { z } from "zod";

// Local dev convenience: load server/.env if present. Hosted environments
// (Render, Docker) inject real environment variables instead.
if (process.env.NODE_ENV !== "test" && existsSync(".env")) {
  process.loadEnvFile(".env");
}

const booleanString = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const originList = z
  .string()
  .min(1)
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1))
  .transform((origins) => origins.map((origin) => new URL(origin).origin));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN_HOURS: z.coerce.number().int().positive().max(720).default(168),
  CSRF_SECRET: z.string().min(32, "CSRF_SECRET must be at least 32 characters"),
  CLIENT_ORIGINS: originList,
  COOKIE_SECURE: booleanString.optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  AUTH_RATE_LIMIT_PER_15MIN: z.coerce.number().int().positive().default(20),
  BCRYPT_COST: z.coerce.number().int().min(10).max(14).default(12),

  // --- M2: documents + embeddings ---
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_EMBED_MODEL: z.string().min(1).default("gemini-embedding-001"),
  EMBED_DIMENSIONS: z.coerce.number().int().min(128).max(3072).default(768),
  EMBED_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
  EMBED_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(5),
  CHUNK_SIZE: z.coerce.number().int().min(200).max(4000).default(800),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).default(150),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(15).default(5),
  MAX_CHUNKS_PER_DOCUMENT: z.coerce.number().int().positive().default(500),
  PROCESSING_STALE_MINUTES: z.coerce.number().int().positive().default(15),
  VECTOR_INDEX_NAME: z.string().min(1).default("chunks_vector_index"),
}).refine((value) => value.CHUNK_OVERLAP < value.CHUNK_SIZE / 2, {
  path: ["CHUNK_OVERLAP"],
  message: "CHUNK_OVERLAP must be less than half of CHUNK_SIZE",
});

export type Env = z.infer<typeof envSchema> & { cookieSecure: boolean };

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const data = result.data;
  return {
    ...data,
    cookieSecure: data.COOKIE_SECURE ?? data.NODE_ENV === "production",
  };
}

export const env: Env = parseEnv(process.env);
