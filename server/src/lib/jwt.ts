import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const ISSUER = "docdesk";
const AUDIENCE = "docdesk-dashboard";

export function signSessionToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: "HS256",
    subject: userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: env.JWT_EXPIRES_IN_HOURS * 3600,
  });
}

/** Returns the user id from a valid token, or null for anything invalid/expired. */
export function verifySessionToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload === "string" || typeof payload.sub !== "string") return null;
    return payload.sub;
  } catch {
    return null;
  }
}
