import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import type { ErrorResponseBody } from "../lib/http-error.js";

/** Slows down credential stuffing on /auth/login and /auth/register. */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT_PER_15MIN,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    const body: ErrorResponseBody = {
      error: { code: "RATE_LIMITED", message: "Too many attempts. Please wait a few minutes and try again." },
    };
    res.status(429).json(body);
  },
});
