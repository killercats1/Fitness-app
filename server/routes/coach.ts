import { Router } from "../router.js";
import * as z from "zod/v4";
import type { DB } from "../sql.js";
import * as realCoach from "../coach.js";
import { rateLimiter } from "../auth.js";
import { getProfile, profileSummary, targetsFor, today } from "../profile.js";

export type CoachImpl = Pick<
  typeof realCoach,
  "streamChat" | "generatePlan" | "estimateNutrition" | "recommendFood" | "recommendLifts"
>;

const HISTORY_TURNS = 20;
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const RecKind = z.enum(["food", "lifts"]);
const FoodRecRequest = z.object({ description: z.string().trim().min(3).max(3000), date: DateStr.optional() });
const LiftRecRequest = z.object({
  lifts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        weight: z.number().min(0).max(2000),
        sets: z.number().int().min(1).max(20),
        reps: z.number().int().min(1).max(200),
      }),
    )
    .min(1)
    .max(20),
  unit: z.enum(["kg", "lb"]).default("kg"),
  notes: z.string().max(1000).default(""),
  date: DateStr.optional(),
});

export function coachRoutes(db: DB, coach: CoachImpl = realCoach): Router {
  const r = new Router();
  // AI calls cost money: cap per-user usage.
  const limit = rateLimiter(40, 60 * 60 * 1000);
  const guard = (userId: number) => limit(`coach:${userId}`);

  const ctxFor = (userId: number, name: string, date: string) => {
    const p = getProfile(db, userId);
    const t = p ? targetsFor(p) : null;
    // teenWeightLoss means a deficit is actually in effect (approval alone may not allow one).
    return { name, profileSummary: profileSummary(db, userId, date), teen: Boolean(t?.teen), teenWeightLoss: Boolean(t?.teen_weight_loss) };
  };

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

  // ----- Recommendations: "here's what I normally eat / lift" → recommended foods / weights -----

  const saveRec = (userId: number, kind: "food" | "lifts", input: unknown, result: unknown) => {
    db.prepare("INSERT INTO recommendations (user_id, kind, input, result) VALUES (?, ?, ?, ?)").run(
      userId,
      kind,
      JSON.stringify(input),
      JSON.stringify(result),
    );
    // Keep a short history per kind.
    db.prepare(
      `DELETE FROM recommendations WHERE user_id = ? AND kind = ? AND id NOT IN
       (SELECT id FROM recommendations WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 10)`,
    ).run(userId, kind, userId, kind);
  };

  /** The latest recommendation (and what it was based on) for each kind. */
  r.get("/recommend", (req, res) => {
    const latest = (kind: "food" | "lifts") => {
      const row = db
        .prepare("SELECT input, result, created_at FROM recommendations WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 1")
        .get(req.user!.id, kind) as { input: string; result: string; created_at: string } | undefined;
      return row ? { input: JSON.parse(row.input), result: JSON.parse(row.result), created_at: row.created_at } : null;
    };
    res.json({ food: latest("food"), lifts: latest("lifts") });
  });

  /** Builds a starting point from the user's own logs, so they don't have to type it all. */
  r.get("/recommend/prefill", (req, res) => {
    const kind = RecKind.safeParse(req.query.kind);
    if (!kind.success) return void res.status(400).json({ error: "kind must be food or lifts" });
    const userId = req.user!.id;
    const date = DateStr.safeParse(req.query.date).data ?? today();
    if (kind.data === "food") {
      const rows = db
        .prepare(
          `SELECT meal, name, COUNT(*) n, ROUND(AVG(calories)) kcal FROM food_entries
           WHERE user_id = ? AND date >= date(?, '-13 days')
           GROUP BY meal, name ORDER BY n DESC, kcal DESC`,
        )
        .all(userId, date) as { meal: string; name: string; n: number; kcal: number }[];
      const days = (
        db
          .prepare("SELECT COUNT(DISTINCT date) d FROM food_entries WHERE user_id = ? AND date >= date(?, '-13 days')")
          .get(userId, date) as { d: number }
      ).d;
      const meals = ["breakfast", "lunch", "dinner", "snack"];
      const lines = meals
        .map((meal) => {
          const items = rows.filter((r) => r.meal === meal).slice(0, 6);
          if (!items.length) return "";
          const label = meal === "snack" ? "Snacks" : meal[0].toUpperCase() + meal.slice(1);
          return `${label}: ${items.map((i) => `${i.name}${i.n > 1 ? ` (${i.n}×)` : ""}`).join(", ")}`;
        })
        .filter(Boolean);
      return void res.json({ description: lines.join("\n"), days });
    }
    // Latest working set for each exercise the user has logged with reps.
    const rows = db
      .prepare(
        `SELECT we.name, we.weight_kg, we.sets, we.reps FROM workout_exercises we
         JOIN workouts w ON w.id = we.workout_id
         WHERE w.user_id = ? AND we.reps > 0 AND we.sets > 0
         ORDER BY w.date DESC, w.id DESC, we.position ASC`,
      )
      .all(userId) as { name: string; weight_kg: number; sets: number; reps: number }[];
    const seen = new Set<string>();
    const lifts = rows.filter((r) => {
      const key = r.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    res.json({ lifts: lifts.slice(0, 12) });
  });

  r.post("/recommend/food", async (req, res) => {
    const parsed = FoodRecRequest.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Tell the coach what you normally eat first." });
    const user = req.user!;
    if (!guard(user.id)) return void res.status(429).json({ error: "You've hit the hourly coach limit. Try again soon." });
    try {
      const result = await coach.recommendFood(ctxFor(user.id, user.name, parsed.data.date ?? today()), parsed.data.description);
      saveRec(user.id, "food", { description: parsed.data.description }, result);
      res.json(result);
    } catch (err) {
      const e = realCoach.toCoachError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  r.post("/recommend/lifts", async (req, res) => {
    const parsed = LiftRecRequest.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Add at least one exercise with its weight, sets and reps." });
    const user = req.user!;
    if (!guard(user.id)) return void res.status(429).json({ error: "You've hit the hourly coach limit. Try again soon." });
    try {
      const { lifts, unit, notes } = parsed.data;
      const recs = await coach.recommendLifts(ctxFor(user.id, user.name, parsed.data.date ?? today()), lifts, unit, notes);
      const result = { ...recs, unit };
      saveRec(user.id, "lifts", { lifts, unit, notes }, result);
      res.json(result);
    } catch (err) {
      const e = realCoach.toCoachError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  return r;
}
