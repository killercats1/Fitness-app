import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import type { DB } from "./db.js";
import { requireAuth, sessionMiddleware } from "./auth.js";
import { authRoutes } from "./routes/auth.js";
import { dataRoutes } from "./routes/data.js";
import { coachRoutes, type CoachImpl } from "./routes/coach.js";

export interface AppOptions {
  db: DB;
  coach?: CoachImpl;
  /** Directory of the built frontend to serve (production). */
  staticDir?: string;
}

export function createApp({ db, coach, staticDir }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    next();
  });
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(sessionMiddleware(db));

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", authRoutes(db));
  app.use("/api/coach", requireAuth, coachRoutes(db, coach));
  app.use("/api", requireAuth, dataRoutes(db));
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: "1h" }));
    // SPA fallback: let the client router handle everything else.
    app.get(/.*/, (_req, res) => res.sendFile(path.join(staticDir, "index.html")));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError) return void res.status(400).json({ error: "Malformed JSON" });
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
