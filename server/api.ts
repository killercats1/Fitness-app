import type { DB } from "./sql.js";
import { requireAuth, sessionMiddleware } from "./auth.js";
import { Router } from "./router.js";
import { authRoutes } from "./routes/auth.js";
import { dataRoutes } from "./routes/data.js";
import { coachRoutes, type CoachImpl } from "./routes/coach.js";

/**
 * Every `/api` route. The server mounts it in Express; the phone app calls it
 * directly, with no network in between.
 */
export function apiRouter(db: DB, coach?: CoachImpl): Router {
  const api = new Router();
  api.use("/", sessionMiddleware(db));
  api.get("/health", (_req, res) => res.json({ ok: true }));
  api.use("/auth", authRoutes(db));
  api.use("/coach", requireAuth, coachRoutes(db, coach));
  api.use("/", requireAuth, dataRoutes(db));
  api.use("/", (_req, res) => res.status(404).json({ error: "Not found" }));
  return api;
}
