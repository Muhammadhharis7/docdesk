import type { CookieOptions, Response } from "express";
import { env } from "../config/env.js";

// The "__Host-" prefix makes the browser enforce Secure, Path=/ and no Domain
// attribute, so a sibling subdomain can never overwrite these cookies.
// Browsers reject that prefix over plain http, so local dev uses bare names.
const prefix = env.cookieSecure ? "__Host-" : "";

export const SESSION_COOKIE = `${prefix}dd_session`;
export const CSRF_COOKIE = `${prefix}dd_csrf`;

const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: "lax",
  path: "/",
};

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    ...baseOptions,
    maxAge: env.JWT_EXPIRES_IN_HOURS * 3600 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, baseOptions);
}

export function setCsrfCookie(res: Response, token: string): void {
  // Session-length cookie; the client re-fetches a token if it disappears.
  res.cookie(CSRF_COOKIE, token, baseOptions);
}
