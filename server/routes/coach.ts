import { Router } from "express";
import * as z from "zod/v4";
import type { DB } from "../db.js";
import * as realCoach from "../coach.js";
import { rateLimiter } from "../auth.js";
import { profileSummary, today } from "../profile.js";

export type CoachImpl = Pick<typeof realCoach, "streamChat" | "generatePlan" | "estimateNutrition">;

const HISTORY_TURNS = 20;
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function coachRoutes(db: DB, coach: CoachImpl = realCoach): Router {
  const r = Router();
  // AI calls cost money: cap per-user usage.
  const limit = rateLimiter(40, 60 * 60 * 1000);
  const guard = (userId: number) => limit(`coach:${userId}`);

  const ctxFor = (userId: number, name: string, date: string) => ({ name, profileSummary: profileSummary(db, userId, date) });

  r.get("/chat", (req, res) => {
    const rows = db
      .prepare("SELECT id, role, content, created_at FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 100")
      .all(req.user!.id);
    res.json(rows.reverse());
  });

  r.delete("/chat", (req, res) => {
    db.prepare("DELETE FROM chat_messages WHERE user_id = ?").run(req.user!.id);
    res.json({ ok: true });
  });

  /** Streams the reply as Server-Sent Events: `delta` events, then `done` or `error`. */
  r.post("/chat", async (req, res) => {
    const parsed = z.object({ message: z.string().trim().min(1).max(4000), date: DateStr.optional() }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Message can't be empty." });
    const user = req.user!;
    if (!guard(user.id)) return void res.status(429).json({ error: "You've hit the hourly coach limit. Take a breather and try again soon." });

    const userMsgId = db
      .prepare("INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'user', ?)")
      .run(user.id, parsed.data.message).lastInsertRowid;
    const history = (
      db
        .prepare("SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?")
        .all(user.id, HISTORY_TURNS) as { role: "user" | "assistant"; content: string }[]
    ).reverse();
    // The API requires the conversation to start with a user turn.
    while (history.length && history[0].role !== "user") history.shift();

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });

    try {
      const reply = await coach.streamChat(
        ctxFor(user.id, user.name, parsed.data.date ?? today()),
        history,
        (delta) => send("delta", { text: delta }),
        abort.signal,
      );
      if (reply.trim()) {
        db.prepare("INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'assistant', ?)").run(user.id, reply);
      }
      send("done", {});
    } catch (err) {
      // Drop the unanswered question so a retry doesn't duplicate it in history.
      db.prepare("DELETE FROM chat_messages WHERE id = ?").run(userMsgId);
      if (!abort.signal.aborted) send("error", { error: realCoach.toCoachError(err).message });
    } finally {
      res.end();
    }
  });

  r.post("/plan", async (req, res) => {
    const parsed = z
      .object({ kind: z.enum(["workout", "meal"]), request: z.string().max(1000).default(""), date: DateStr.optional() })
      .safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid plan request." });
    const user = req.user!;
    if (!guard(user.id)) return void res.status(429).json({ error: "You've hit the hourly coach limit. Try again soon." });
    try {
      const plan = await coach.generatePlan(ctxFor(user.id, user.name, parsed.data.date ?? today()), parsed.data.kind, parsed.data.request);
      const info = db
        .prepare("INSERT INTO plans (user_id, kind, title, content) VALUES (?, ?, ?, ?)")
        .run(user.id, parsed.data.kind, plan.title, JSON.stringify(plan));
      res.status(201).json({ id: Number(info.lastInsertRowid), kind: parsed.data.kind, title: plan.title, content: plan });
    } catch (err) {
      const e = realCoach.toCoachError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  r.post("/estimate", async (req, res) => {
    const parsed = z.object({ description: z.string().trim().min(2).max(500) }).safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Describe what you ate." });
    if (!guard(req.user!.id)) return void res.status(429).json({ error: "You've hit the hourly coach limit. Try again soon." });
    try {
      res.json(await coach.estimateNutrition(parsed.data.description));
    } catch (err) {
      const e = realCoach.toCoachError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  return r;
}
