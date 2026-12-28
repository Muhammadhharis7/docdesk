import { randomBytes } from "node:crypto";
import { Schema, model, type InferSchemaType, type Types } from "mongoose";

export function generateWidgetKey(): string {
  return `wk_${randomBytes(24).toString("base64url")}`;
}

const botSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    widgetKey: { type: String, required: true, unique: true, default: generateWidgetKey },
    allowedDomains: { type: [String], default: [] },
    dailyLimit: { type: Number, required: true, min: 1, max: 10_000, default: 100 },
  },
  { timestamps: true },
);

// Every dashboard query filters by owner and lists newest first.
botSchema.index({ ownerId: 1, createdAt: -1 });

export type BotFields = InferSchemaType<typeof botSchema>;

export const Bot = model("Bot", botSchema);

export interface PublicBot {
  id: string;
  name: string;
  widgetKey: string;
  allowedDomains: string[];
  dailyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export function toPublicBot(
  bot: BotFields & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date },
): PublicBot {
  return {
    id: bot._id.toString(),
    name: bot.name,
    widgetKey: bot.widgetKey,
    allowedDomains: [...bot.allowedDomains],
    dailyLimit: bot.dailyLimit,
    createdAt: bot.createdAt.toISOString(),
    updatedAt: bot.updatedAt.toISOString(),
  };
}
