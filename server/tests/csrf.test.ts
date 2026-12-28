import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createCsrfToken, isValidCsrfToken } from "../src/lib/csrf.js";
import { TestClient, setCookieHeaders } from "./helpers.js";

const app = createApp();
const credentials = { email: "csrf@example.com", password: "correct-horse-1" };

describe("CSRF token", () => {
  it("issues a signed token and a matching httpOnly, Secure, SameSite=Lax cookie", async () => {
    const client = await TestClient.create(app);
    expect(isValidCsrfToken(client.csrfToken)).toBe(true);
    expect(client.cookie("__Host-dd_csrf")).toBe(client.csrfToken);

    const res = await client.call("get", "/auth/csrf");
    const cookie = setCookieHeaders(res).find((c) => c.startsWith("__Host-dd_csrf="));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("rejects forged or tampered tokens", () => {
    const token = createCsrfToken();
    expect(isValidCsrfToken(`${token}x`)).toBe(false);
    expect(isValidCsrfToken("nonce.signature")).toBe(false);
    expect(isValidCsrfToken("")).toBe(false);
  });
});

describe("CSRF protection on unsafe requests", () => {
  it("rejects a POST without the X-CSRF-Token header", async () => {
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", credentials, { csrf: null });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a header that does not match the cookie", async () => {
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", credentials, { csrf: createCsrfToken() });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a matching but unsigned header + cookie pair (cookie injection)", async () => {
    const client = await TestClient.create(app);
    client.setCookie("__Host-dd_csrf", "attacker.chosen");
    const res = await client.call("post", "/auth/register", credentials, { csrf: "attacker.chosen" });
    expect(res.status).toBe(403);
  });

  it("rejects requests from an origin that is not allowed", async () => {
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", credentials, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("accepts a valid token from the allowed origin", async () => {
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", credentials);
    expect(res.status).toBe(201);
  });
});

describe("CORS", () => {
  it("allows credentialed requests only from configured origins", async () => {
    const client = await TestClient.create(app);
    const allowed = await client.call("get", "/auth/csrf");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const blocked = await client.call("get", "/auth/csrf", undefined, { origin: "https://evil.example" });
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
