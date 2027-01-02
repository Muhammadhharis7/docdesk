import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { isDbConnected } from "./config/db.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { authRouter } from "./routes/auth.routes.js";
import { botsRouter } from "./routes/bots.routes.js";
import { documentsRouter } from "./routes/documents.routes.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  // Number of reverse proxies in front of the app (Render's load balancer = 1).
  // A hop count, never `true`, so a client cannot spoof its IP via X-Forwarded-For.
  app.set("trust proxy", env.TRUST_PROXY_HOPS);

  app.use(helmet());
  // Dashboard API: only the configured client origins may make credentialed
  // cross-origin calls. In production the client calls through a same-origin
  // Vercel rewrite, so CORS is a second line of defence, not the main one.
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || env.CLIENT_ORIGINS.includes(origin)),
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  // API responses are per-user; never let Vercel's CDN or a browser cache them.
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/health", (_req, res) => {
    const db = isDbConnected();
    res.status(db ? 200 : 503).json({ ok: db, db: db ? "connected" : "disconnected" });
  });

  app.use("/auth", authRouter);
  app.use("/bots/:id/documents", documentsRouter);
  app.use("/bots", botsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
