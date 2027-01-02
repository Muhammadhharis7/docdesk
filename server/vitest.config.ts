import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["tests/setup.ts"],
    hookTimeout: 120_000,
    testTimeout: 30_000,
    // Test-only values; the app reads real secrets from the environment.
    env: {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://set-by-tests-setup",
      JWT_SECRET: "test-jwt-secret-0123456789abcdef0123456789",
      CSRF_SECRET: "test-csrf-secret-0123456789abcdef012345678",
      CLIENT_ORIGINS: "http://localhost:5173",
      COOKIE_SECURE: "true",
      AUTH_RATE_LIMIT_PER_15MIN: "1000",
      BCRYPT_COST: "10",
      // Gemini is never called in tests: an in-memory fake embedder is injected.
      GEMINI_API_KEY: "test-key-not-used",
      PROCESSING_STALE_MINUTES: "15",
    },
  },
});
