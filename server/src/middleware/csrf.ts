import type { Request, RequestHandler } from "express";
import { env } from "../config/env.js";
import { CSRF_COOKIE } from "../lib/cookies.js";
import { isValidCsrfToken, safeEqual } from "../lib/csrf.js";
import { HttpError } from "../lib/http-error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function requestOrigin(req: Request): string | null {
  const origin = req.get("origin");
  if (origin && origin !== "null") return origin;
  const referer = req.get("referer");
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * Two independent CSRF defences for cookie-authenticated routes:
 * 1. Origin/Referer, when the browser sends one, must be an allowed dashboard origin.
 * 2. Signed double-submit token: the X-CSRF-Token header must equal the
 *    httpOnly CSRF cookie and carry a valid HMAC signature.
 */
export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = requestOrigin(req);
  if (origin !== null && !env.CLIENT_ORIGINS.includes(origin)) {
    throw new HttpError(403, "ORIGIN_NOT_ALLOWED", "This request came from an origin that is not allowed.");
  }

  const header = req.get("x-csrf-token");
  const cookie: unknown = req.cookies?.[CSRF_COOKIE];
  if (
    !header ||
    typeof cookie !== "string" ||
    !safeEqual(header, cookie) ||
    !isValidCsrfToken(header)
  ) {
    throw new HttpError(403, "CSRF_INVALID", "Your session security token is missing or expired. Please retry.");
  }
  next();
};
