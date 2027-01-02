import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const base = {
  MONGODB_URI: "mongodb://localhost:27017/docdesk",
  JWT_SECRET: "a".repeat(32),
  CSRF_SECRET: "b".repeat(32),
  CLIENT_ORIGINS: "https://docdesk.vercel.app/, http://localhost:5173",
  GEMINI_API_KEY: "k",
};

describe("parseEnv", () => {
  it("normalises origins and defaults Secure cookies on in production", () => {
    const env = parseEnv({ ...base, NODE_ENV: "production" });
    expect(env.CLIENT_ORIGINS).toEqual(["https://docdesk.vercel.app", "http://localhost:5173"]);
    expect(env.cookieSecure).toBe(true);
    expect(env.TRUST_PROXY_HOPS).toBe(1);
  });

  it("allows insecure cookies only when not in production or explicitly configured", () => {
    expect(parseEnv({ ...base, NODE_ENV: "development" }).cookieSecure).toBe(false);
    expect(parseEnv({ ...base, NODE_ENV: "development", COOKIE_SECURE: "true" }).cookieSecure).toBe(true);
  });

  it("fails fast with a readable message on weak or missing secrets", () => {
    expect(() => parseEnv({ ...base, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
    expect(() => parseEnv({ ...base, CLIENT_ORIGINS: "not-a-url" })).toThrow(/CLIENT_ORIGINS/);
    expect(() => parseEnv({ CLIENT_ORIGINS: "http://localhost:5173" })).toThrow(/MONGODB_URI/);
    expect(() => parseEnv({ ...base, GEMINI_API_KEY: "" })).toThrow(/GEMINI_API_KEY/);
  });

  it("applies RAG defaults and validates chunk overlap", () => {
    const env = parseEnv(base);
    expect(env).toMatchObject({
      GEMINI_EMBED_MODEL: "gemini-embedding-001",
      EMBED_DIMENSIONS: 768,
      CHUNK_SIZE: 800,
      CHUNK_OVERLAP: 150,
      MAX_UPLOAD_MB: 5,
    });
    expect(() => parseEnv({ ...base, CHUNK_SIZE: "400", CHUNK_OVERLAP: "300" })).toThrow(/CHUNK_OVERLAP/);
  });
});
