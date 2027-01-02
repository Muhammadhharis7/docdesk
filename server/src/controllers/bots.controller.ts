import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../lib/http-error.js";
import { currentUser } from "../middleware/auth.js";
import { Bot, toPublicBot } from "../models/Bot.js";
import { Chunk } from "../models/Chunk.js";
import { DocumentModel } from "../models/Document.js";

// Hostname with optional port, e.g. "example.com", "shop.example.co.uk", "localhost:3000".
const HOST_RE =
  /^(localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(:\d{1,5})?$/;

/** Accepts "example.com" or a pasted URL like "https://Example.com/pricing" and stores the host. */
export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => {
    if (value.includes("://")) {
      try {
        return new URL(value).host;
      } catch {
        return value;
      }
    }
    return value.replace(/\/.*$/, "");
  })
  .pipe(z.string().regex(HOST_RE, "Use a hostname like example.com"));

const domainsSchema = z
  .array(domainSchema)
  .max(20, "At most 20 domains")
  .transform((domains) => [...new Set(domains)]);

const nameSchema = z.string().trim().min(1, "Name is required").max(80, "Name must be at most 80 characters");
const dailyLimitSchema = z
  .number({ error: "Daily limit must be a number" })
  .int("Daily limit must be a whole number")
  .min(1, "Daily limit must be at least 1")
  .max(10_000, "Daily limit must be at most 10,000");

export const createBotSchema = z.strictObject({
  name: nameSchema,
  allowedDomains: domainsSchema.default([]),
  dailyLimit: dailyLimitSchema.default(100),
});

export const updateBotSchema = z
  .strictObject({
    name: nameSchema.optional(),
    allowedDomains: domainsSchema.optional(),
    dailyLimit: dailyLimitSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

type CreateBotInput = z.infer<typeof createBotSchema>;
type UpdateBotInput = z.infer<typeof updateBotSchema>;

/**
 * Builds the ownership filter used by every single-bot query. Malformed ids and
 * other owners' bots both produce 404, so callers cannot probe which ids exist.
 */
function ownedBotFilter(req: Request): { _id: string; ownerId: string } {
  const id = req.params.id;
  if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
    throw new HttpError(404, "BOT_NOT_FOUND", "Bot not found.");
  }
  return { _id: id, ownerId: currentUser(req).id };
}

export const listBots: RequestHandler = async (req, res) => {
  const bots = await Bot.find({ ownerId: currentUser(req).id }).sort({ createdAt: -1 }).lean();
  res.json({ bots: bots.map(toPublicBot) });
};

export const createBot: RequestHandler = async (req, res) => {
  const input = req.body as CreateBotInput;
  const bot = await Bot.create({ ...input, ownerId: currentUser(req).id });
  res.status(201).json({ bot: toPublicBot(bot.toObject()) });
};

export const updateBot: RequestHandler = async (req, res) => {
  const input = req.body as UpdateBotInput;
  const bot = await Bot.findOneAndUpdate(
    ownedBotFilter(req),
    { $set: input },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!bot) throw new HttpError(404, "BOT_NOT_FOUND", "Bot not found.");
  res.json({ bot: toPublicBot(bot) });
};

export const deleteBot: RequestHandler = async (req, res) => {
  const bot = await Bot.findOneAndDelete(ownedBotFilter(req)).lean();
  if (!bot) throw new HttpError(404, "BOT_NOT_FOUND", "Bot not found.");
  // Cascade: a deleted bot's documents and vectors must not linger.
  await Promise.all([DocumentModel.deleteMany({ botId: bot._id }), Chunk.deleteMany({ botId: bot._id })]);
  res.status(204).end();
};
