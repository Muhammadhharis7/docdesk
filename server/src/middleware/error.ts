import type { ErrorRequestHandler, RequestHandler } from "express";
import { HttpError, type ErrorResponseBody } from "../lib/http-error.js";

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, "NOT_FOUND", "Route not found."));
};

function hasStatusAndType(err: unknown): err is { status: number; type: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    typeof (err as { status?: unknown }).status === "number" &&
    typeof (err as { type?: unknown }).type === "string"
  );
}

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  let httpError: HttpError;
  if (err instanceof HttpError) {
    httpError = err;
  } else if (hasStatusAndType(err) && err.type === "entity.too.large") {
    httpError = new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  } else if (hasStatusAndType(err) && err.type === "entity.parse.failed") {
    httpError = new HttpError(400, "INVALID_JSON", "Request body is not valid JSON.");
  } else {
    console.error("[unhandled]", err);
    httpError = new HttpError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
  }

  const body: ErrorResponseBody = {
    error: { code: httpError.code, message: httpError.message },
  };
  if (httpError.details !== undefined) body.error.details = httpError.details;
  res.status(httpError.status).json(body);
};
