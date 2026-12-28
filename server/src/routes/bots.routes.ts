import { Router } from "express";
import {
  createBot,
  createBotSchema,
  deleteBot,
  listBots,
  updateBot,
  updateBotSchema,
} from "../controllers/bots.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { csrfProtection } from "../middleware/csrf.js";
import { validateBody } from "../middleware/validate.js";

export const botsRouter = Router();

botsRouter.use(csrfProtection, requireAuth);
botsRouter.get("/", listBots);
botsRouter.post("/", validateBody(createBotSchema), createBot);
botsRouter.patch("/:id", validateBody(updateBotSchema), updateBot);
botsRouter.delete("/:id", deleteBot);
