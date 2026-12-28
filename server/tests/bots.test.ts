import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { Bot } from "../src/models/Bot.js";
import { TestClient, registeredClient } from "./helpers.js";

const app = createApp();

interface BotBody {
  id: string;
  name: string;
  widgetKey: string;
  allowedDomains: string[];
  dailyLimit: number;
}

async function createBot(client: TestClient, body: Record<string, unknown>): Promise<BotBody> {
  const res = await client.call("post", "/bots", body);
  expect(res.status).toBe(201);
  return res.body.bot as BotBody;
}

describe("bots CRUD", () => {
  it("requires authentication", async () => {
    const anonymous = await TestClient.create(app);
    expect((await anonymous.call("get", "/bots")).status).toBe(401);
    expect((await anonymous.call("post", "/bots", { name: "x" })).status).toBe(401);
  });

  it("creates a bot with defaults, a widget key and normalised domains", async () => {
    const owner = await registeredClient(app, "owner@example.com");
    const bot = await createBot(owner, {
      name: "  Pizza Place ",
      allowedDomains: ["https://Shop.Example.com/pricing", "shop.example.com", "localhost:3000"],
    });
    expect(bot.name).toBe("Pizza Place");
    expect(bot.widgetKey).toMatch(/^wk_[A-Za-z0-9_-]{32}$/);
    expect(bot.allowedDomains).toEqual(["shop.example.com", "localhost:3000"]);
    expect(bot.dailyLimit).toBe(100);
    expect(bot).not.toHaveProperty("ownerId");
  });

  it("generates a unique widget key per bot", async () => {
    const owner = await registeredClient(app, "keys@example.com");
    const a = await createBot(owner, { name: "A" });
    const b = await createBot(owner, { name: "B" });
    expect(a.widgetKey).not.toBe(b.widgetKey);
  });

  it("validates input", async () => {
    const owner = await registeredClient(app, "validate@example.com");
    const cases = [
      { name: "" },
      { name: "x", dailyLimit: 0 },
      { name: "x", dailyLimit: 1.5 },
      { name: "x", allowedDomains: ["not a domain"] },
      { name: "x", ownerId: "64b000000000000000000000" },
    ];
    for (const body of cases) {
      const res = await owner.call("post", "/bots", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const bot = await createBot(owner, { name: "Valid" });
    const emptyPatch = await owner.call("patch", `/bots/${bot.id}`, {});
    expect(emptyPatch.status).toBe(400);
  });

  it("lists, updates and deletes the owner's bots", async () => {
    const owner = await registeredClient(app, "crud@example.com");
    const first = await createBot(owner, { name: "First" });
    await createBot(owner, { name: "Second" });

    const list = await owner.call("get", "/bots");
    expect(list.status).toBe(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    expect((list.body.bots as BotBody[]).map((b) => b.name)).toEqual(["Second", "First"]);

    const patched = await owner.call("patch", `/bots/${first.id}`, {
      name: "Renamed",
      dailyLimit: 500,
      allowedDomains: ["example.org"],
    });
    expect(patched.status).toBe(200);
    expect(patched.body.bot).toMatchObject({ name: "Renamed", dailyLimit: 500, allowedDomains: ["example.org"] });
    expect(patched.body.bot.widgetKey).toBe(first.widgetKey);

    const removed = await owner.call("delete", `/bots/${first.id}`);
    expect(removed.status).toBe(204);
    expect(await Bot.exists({ _id: first.id })).toBeNull();
  });

  it("returns 404 for malformed and unknown ids", async () => {
    const owner = await registeredClient(app, "ids@example.com");
    expect((await owner.call("patch", "/bots/not-an-id", { name: "x" })).status).toBe(404);
    expect((await owner.call("delete", "/bots/64b000000000000000000000")).status).toBe(404);
  });
});

describe("tenant isolation", () => {
  it("never lets one owner read, change or delete another owner's bot", async () => {
    const alice = await registeredClient(app, "alice@example.com");
    const bob = await registeredClient(app, "bob@example.com");
    const aliceBot = await createBot(alice, { name: "Alice bot", dailyLimit: 50 });

    const bobList = await bob.call("get", "/bots");
    expect(bobList.status).toBe(200);
    expect(bobList.body.bots).toEqual([]);

    const patch = await bob.call("patch", `/bots/${aliceBot.id}`, { name: "Hijacked" });
    expect(patch.status).toBe(404);
    expect(patch.body.error.code).toBe("BOT_NOT_FOUND");

    const del = await bob.call("delete", `/bots/${aliceBot.id}`);
    expect(del.status).toBe(404);

    const stored = await Bot.findById(aliceBot.id).lean();
    expect(stored?.name).toBe("Alice bot");
    expect(stored?.dailyLimit).toBe(50);

    const aliceList = await alice.call("get", "/bots");
    expect((aliceList.body.bots as BotBody[]).map((b) => b.id)).toEqual([aliceBot.id]);
  });
});
