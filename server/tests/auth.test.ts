import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { TestClient, registeredClient, setCookieHeaders } from "./helpers.js";

const app = createApp();
const SESSION = "__Host-dd_session";

describe("POST /auth/register", () => {
  it("creates a user, hashes the password and sets a hardened session cookie", async () => {
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", {
      email: "  Owner@Example.COM ",
      password: "correct-horse-1",
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), email: "owner@example.com" });
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");

    const session = setCookieHeaders(res).find((c) => c.startsWith(`${SESSION}=`));
    expect(session).toBeDefined();
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/Secure/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(session).toMatch(/Path=\//i);
    expect(session).not.toMatch(/Domain=/i);

    const stored = await User.findOne({ email: "owner@example.com" }).lean();
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored?.passwordHash).not.toContain("correct-horse-1");
  });

  it("rejects a duplicate email case-insensitively with 409", async () => {
    await registeredClient(app, "dup@example.com");
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/register", {
      email: "DUP@example.com",
      password: "another-pass-1",
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("validates email, password length and unknown fields", async () => {
    const client = await TestClient.create(app);
    const bad = await client.call("post", "/auth/register", { email: "nope", password: "short" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("VALIDATION_ERROR");
    const paths = (bad.body.error.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "password"]));

    const tooLong = await client.call("post", "/auth/register", {
      email: "long@example.com",
      password: "x".repeat(73),
    });
    expect(tooLong.status).toBe(400);

    const extra = await client.call("post", "/auth/register", {
      email: "extra@example.com",
      password: "correct-horse-1",
      isAdmin: true,
    });
    expect(extra.status).toBe(400);
  });
});

describe("POST /auth/login", () => {
  it("logs in with correct credentials", async () => {
    await registeredClient(app, "login@example.com");
    const client = await TestClient.create(app);
    const res = await client.call("post", "/auth/login", {
      email: "LOGIN@example.com",
      password: "correct-horse-1",
    });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("login@example.com");
    expect(client.cookie(SESSION)).toBeTruthy();
  });

  it("returns the same 401 for a wrong password and an unknown email", async () => {
    await registeredClient(app, "victim@example.com");
    const client = await TestClient.create(app);
    const wrongPassword = await client.call("post", "/auth/login", {
      email: "victim@example.com",
      password: "wrong-password",
    });
    const unknownEmail = await client.call("post", "/auth/login", {
      email: "ghost@example.com",
      password: "wrong-password",
    });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(client.cookie(SESSION)).toBeUndefined();
  });
});

describe("GET /auth/me and POST /auth/logout", () => {
  it("returns the current user, then 401 after logout", async () => {
    const client = await registeredClient(app, "me@example.com");
    const me = await client.call("get", "/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("me@example.com");

    const out = await client.call("post", "/auth/logout");
    expect(out.status).toBe(204);
    expect(client.cookie(SESSION)).toBeUndefined();

    const after = await client.call("get", "/auth/me");
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects missing and tampered session tokens", async () => {
    const anonymous = await TestClient.create(app);
    expect((await anonymous.call("get", "/auth/me")).status).toBe(401);

    const client = await registeredClient(app, "tamper@example.com");
    const token = client.cookie(SESSION) ?? "";
    client.setCookie(SESSION, `${token.slice(0, -2)}xx`);
    expect((await client.call("get", "/auth/me")).status).toBe(401);
  });

  it("rejects a valid token for a user that no longer exists", async () => {
    const client = await registeredClient(app, "deleted@example.com");
    await User.deleteOne({ email: "deleted@example.com" });
    expect((await client.call("get", "/auth/me")).status).toBe(401);
  });
});
