import type { RequestHandler } from "express";
import type { z } from "zod";
import { HttpError } from "../lib/http-error.js";

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Validates req.body with a Zod schema and replaces it with the parsed value. */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      next(new HttpError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", issues));
      return;
    }
    req.body = result.data;
    next();
  };
}
