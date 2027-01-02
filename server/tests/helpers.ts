import type { Express } from "express";
import request, { type Response } from "supertest";

export const ALLOWED_ORIGIN = "http://localhost:5173";

type Method = "get" | "post" | "patch" | "delete";

/**
 * Minimal browser stand-in: keeps a cookie jar (including Secure cookies,
 * which supertest's agent would drop over plain http), sends the dashboard
 * Origin and attaches the CSRF header to unsafe requests.
 */
export class TestClient {
  private readonly app: Express;
  private readonly jar = new Map<string, string>();
  csrfToken = "";

  constructor(app: Express) {
    this.app = app;
  }

  static async create(app: Express): Promise<TestClient> {
    const client = new TestClient(app);
    const res = await client.call("get", "/auth/csrf");
    client.csrfToken = (res.body as { csrfToken: string }).csrfToken;
    return client;
  }

  cookie(name: string): string | undefined {
    return this.jar.get(name);
  }

  setCookie(name: string, value: string): void {
    this.jar.set(name, value);
  }

  async call(
    method: Method,
    path: string,
    body?: unknown,
    options: { origin?: string | null; csrf?: string | null } = {},
  ): Promise<Response> {
    let req = request(this.app)[method](path);
    const origin = options.origin === undefined ? ALLOWED_ORIGIN : options.origin;
    if (origin) req = req.set("Origin", origin);
    if (this.jar.size > 0) {
      req = req.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
    }
    const csrf = options.csrf === undefined ? this.csrfToken : options.csrf;
    if (method !== "get" && csrf) req = req.set("X-CSRF-Token", csrf);
    const res = body === undefined ? await req : await req.send(body as object);
    this.storeCookies(res);
    return res;
  }

  async upload(path: string, content: Buffer, filename: string, field = "file"): Promise<Response> {
    let req = request(this.app).post(path).set("Origin", ALLOWED_ORIGIN).set("X-CSRF-Token", this.csrfToken);
    if (this.jar.size > 0) {
      req = req.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
    }
    return req.attach(field, content, filename);
  }

  private storeCookies(res: Response): void {
    const header = res.headers["set-cookie"] as string[] | string | undefined;
    const cookies = header === undefined ? [] : Array.isArray(header) ? header : [header];
    for (const cookie of cookies) {
      const [pair = ""] = cookie.split(";");
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      if (value === "" || /expires=thu, 01 jan 1970/i.test(cookie)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
}

export function setCookieHeaders(res: Response): string[] {
  const header = res.headers["set-cookie"] as string[] | string | undefined;
  return header === undefined ? [] : Array.isArray(header) ? header : [header];
}

export async function registeredClient(app: Express, email: string): Promise<TestClient> {
  const client = await TestClient.create(app);
  const res = await client.call("post", "/auth/register", { email, password: "correct-horse-1" });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return client;
}
