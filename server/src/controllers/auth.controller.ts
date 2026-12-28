import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { clearSessionCookie, setCsrfCookie, setSessionCookie } from "../lib/cookies.js";
import { createCsrfToken } from "../lib/csrf.js";
import { HttpError } from "../lib/http-error.js";
import { signSessionToken } from "../lib/jwt.js";
import { currentUser } from "../middleware/auth.js";
import { User, toPublicUser } from "../models/User.js";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254));

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    // bcrypt only uses the first 72 bytes; reject longer input instead of silently truncating.
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 bytes"),
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(200),
});

type Credentials = z.infer<typeof registerSchema>;

// Compared against when the email does not exist, so both failure paths cost
// one bcrypt comparison and response timing does not reveal registered emails.
const DUMMY_HASH = bcrypt.hashSync("docdesk-timing-equaliser", 10);

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}

export const issueCsrfToken: RequestHandler = (_req, res) => {
  const token = createCsrfToken();
  setCsrfCookie(res, token);
  res.set("Cache-Control", "no-store").json({ csrfToken: token });
};

export const register: RequestHandler = async (req, res) => {
  const { email, password } = req.body as Credentials;
  if (await User.exists({ email })) {
    throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists.");
  }
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
  let user;
  try {
    user = await User.create({ email, passwordHash });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    throw err;
  }
  setSessionCookie(res, signSessionToken(user.id));
  res.status(201).json({ user: toPublicUser(user) });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = req.body as Credentials;
  const user = await User.findOne({ email }).select("email passwordHash");
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  setSessionCookie(res, signSessionToken(user.id));
  res.json({ user: toPublicUser(user) });
};

export const logout: RequestHandler = (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
};

export const me: RequestHandler = (req, res) => {
  res.set("Cache-Control", "no-store").json({ user: currentUser(req) });
};
