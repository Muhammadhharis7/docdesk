const API_BASE = import.meta.env.VITE_API_BASE ?? "/api";

export interface ValidationIssue {
  path: string;
  message: string;
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Maps server validation issues to { fieldName: message }. */
  fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details)) return {};
    const result: Record<string, string> = {};
    for (const issue of this.details as ValidationIssue[]) {
      const field = issue.path.split(".")[0] || "_form";
      result[field] ??= issue.message;
    }
    return result;
  }
}

const NETWORK_ERROR = new ApiError(
  0,
  "NETWORK_ERROR",
  "Can't reach the server. Check your connection and try again.",
);

async function toApiError(res: Response): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try {
    body = (await res.json()) as ErrorBody;
  } catch {
    body = null;
  }
  return new ApiError(
    res.status,
    body?.error?.code ?? "HTTP_ERROR",
    body?.error?.message ?? `Request failed (${res.status}).`,
    body?.error?.details,
  );
}

async function send(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${input}`, { ...init, credentials: "include" });
  } catch {
    throw NETWORK_ERROR;
  }
}

// The CSRF token lives in memory only. The matching cookie is httpOnly, so
// page scripts can never read it; the server compares the two on every write.
let csrfToken: string | null = null;

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const res = await send("/auth/csrf", { method: "GET" });
  if (!res.ok) throw await toApiError(res);
  const data = (await res.json()) as { csrfToken: string };
  csrfToken = data.csrfToken;
  return csrfToken;
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

export async function api<T>(method: Method, path: string, body?: unknown, isRetry = false): Promise<T> {
  const headers: Record<string, string> = {};
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = await getCsrfToken();

  const res = await send(path, {
    method,
    headers,
    // FormData bodies set their own multipart Content-Type with the boundary.
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });

  if (!res.ok) {
    const error = await toApiError(res);
    // The CSRF cookie may have expired with the browser session: fetch a fresh token once.
    if (error.code === "CSRF_INVALID" && !isRetry) {
      csrfToken = null;
      return api<T>(method, path, body, true);
    }
    throw error;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something went wrong. Please try again.";
}
