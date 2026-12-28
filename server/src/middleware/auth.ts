import type { Request, RequestHandler } from "express";
import { SESSION_COOKIE } from "../lib/cookies.js";
import { HttpError } from "../lib/http-error.js";
import { verifySessionToken } from "../lib/jwt.js";
import { User, type PublicUser, toPublicUser } from "../models/User.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: PublicUser;
    }
  }
}

/** Requires a valid session cookie that belongs to an existing user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  const userId = typeof token === "string" ? verifySessionToken(token) : null;
  if (!userId || !/^[a-f0-9]{24}$/i.test(userId)) {
    throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  }
  const user = await User.findById(userId).select("email").lean();
  if (!user) {
    throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  }
  req.user = toPublicUser(user);
  next();
};

/** Returns the authenticated user; only call after requireAuth. */
export function currentUser(req: Request): PublicUser {
  if (!req.user) {
    throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  }
  return req.user;
}
