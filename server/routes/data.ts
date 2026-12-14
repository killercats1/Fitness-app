import { Router, type Request, type Response } from "express";
import * as z from "zod/v4";
import { transaction, type DB } from "../db.js";
import { EXERCISES, FOODS, TEMPLATES } from "../catalog.js";
import { caloriesBurned, INTENSITY_MET, type Intensity } from "../fitness.js";
import { getProfile, ProfileInput, saveProfile, targetsFor, today } from "../profile.js";

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");
const num = (max: number) => z.number().min(0).max(max);

function dateParam(req: Request): string {
  const d = DateStr.safeParse(req.query.date);
  return d.success ? d.data : today();
}

function bad(res: Response, err: z.ZodError) {
  res.status(400).json({ error: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") });
}

const FoodEntry = z.object({
  date: DateStr,
  meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  name: z.string().trim().min(1).max(120),
  calories: num(5000),
  protein_g: num(500).default(0),
  carbs_g: num(1000).default(0),
  fat_g: num(500).default(0),
});

const WorkoutInput = z.object({
  date: DateStr,
  name: z.string().trim().min(1).max(80),
  duration_min: z.number().min(1).max(600),
  intensity: z.enum(["light", "moderate", "vigorous"]).default("moderate"),
  notes: z.string().max(1000).default(""),
  exercises: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        sets: z.number().int().min(0).max(50),
        reps: z.number().int().min(0).max(1000),
        weight_kg: num(1000).default(0),
      }),
    )
    .max(40)
    .default([]),
});

export function dataRoutes(db: DB): Router {
  const r = Router();

  // ---------- Profile ----------
  r.get("/profile", (req, res) => {
    const p = getProfile(db, req.user!.id);
    if (!p) return void res.json({ profile: null, targets: null });
    res.json({ profile: p, targets: targetsFor(p) });
  });

  r.put("/profile", (req, res) => {
    const parsed = ProfileInput.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    const existing = getProfile(db, req.user!.id);
    saveProfile(db, req.user!.id, parsed.data);
    // First-time setup or weight change: record a weigh-in for today.
    if (!existing || existing.weight_kg !== parsed.data.weight_kg) {
      const date = DateStr.safeParse(req.body?.date).success ? (req.body.date as string) : today();
      db.prepare(
        `INSERT INTO weight_entries (user_id, date, weight_kg) VALUES (?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg`,
      ).run(req.user!.id, date, parsed.data.weight_kg);
    }
    const p = getProfile(db, req.user!.id)!;
    res.json({ profile: p, targets: targetsFor(p) });
  });

  r.patch("/profile/mode", (req, res) => {
    const parsed = z.object({ mode: z.enum(["food", "workout"]) }).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    const info = db.prepare("UPDATE profiles SET mode = ?, updated_at = datetime('now') WHERE user_id = ?").run(parsed.data.mode, req.user!.id);
    if (info.changes === 0) return void res.status(404).json({ error: "Complete your profile first." });
    const p = getProfile(db, req.user!.id)!;
    res.json({ profile: p, targets: targetsFor(p) });
  });

  // ---------- Catalog ----------
  r.get("/catalog/foods", (req, res) => {
    const q = String(req.query.q ?? "").toLowerCase().trim();
    res.json(q ? FOODS.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 20) : FOODS);
  });
  r.get("/catalog/exercises", (_req, res) => res.json(EXERCISES));
  r.get("/catalog/templates", (_req, res) => res.json(TEMPLATES));

  // ---------- Food log ----------
  r.get("/food", (req, res) => {
    const date = dateParam(req);
    const entries = db.prepare("SELECT * FROM food_entries WHERE user_id = ? AND date = ? ORDER BY id").all(req.user!.id, date);
    const water = db.prepare("SELECT ml FROM water_logs WHERE user_id = ? AND date = ?").get(req.user!.id, date) as { ml: number } | undefined;
    res.json({ date, entries, water_ml: water?.ml ?? 0 });
  });

  r.post("/food", (req, res) => {
    const parsed = z.union([FoodEntry, z.array(FoodEntry).min(1).max(30)]).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    const items = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
    const insert = db.prepare(
      `INSERT INTO food_entries (user_id, date, meal, name, calories, protein_g, carbs_g, fat_g)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const ids = transaction(db, () =>
      items.map((f) => Number(insert.run(req.user!.id, f.date, f.meal, f.name, f.calories, f.protein_g, f.carbs_g, f.fat_g).lastInsertRowid)),
    );
    res.status(201).json({ ids });
  });

  r.delete("/food/:id", (req, res) => {
    const info = db.prepare("DELETE FROM food_entries WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user!.id);
    res.status(info.changes ? 200 : 404).json({ ok: info.changes > 0 });
  });

  r.get("/food/recent", (req, res) => {
    // Distinct recently-logged foods for one-tap re-logging.
    const rows = db
      .prepare(
        `SELECT name, calories, protein_g, carbs_g, fat_g, MAX(id) last_id FROM food_entries
         WHERE user_id = ? GROUP BY name, calories ORDER BY last_id DESC LIMIT 12`,
      )
      .all(req.user!.id);
    res.json(rows);
  });

  r.put("/water", (req, res) => {
    const parsed = z.object({ date: DateStr, ml: z.number().int().min(0).max(10000) }).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    db.prepare(
      `INSERT INTO water_logs (user_id, date, ml) VALUES (?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET ml = excluded.ml`,
    ).run(req.user!.id, parsed.data.date, parsed.data.ml);
    res.json({ ml: parsed.data.ml });
  });

  // ---------- Weight ----------
  r.get("/weight", (req, res) => {
    res.json(db.prepare("SELECT id, date, weight_kg FROM weight_entries WHERE user_id = ? ORDER BY date").all(req.user!.id));
  });

  r.post("/weight", (req, res) => {
    const parsed = z.object({ date: DateStr, weight_kg: z.number().min(30).max(350) }).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    const { date, weight_kg } = parsed.data;
    transaction(db, () => {
      db.prepare(
        `INSERT INTO weight_entries (user_id, date, weight_kg) VALUES (?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg`,
      ).run(req.user!.id, date, weight_kg);
      // Keep the profile weight (and therefore targets) in sync with the latest weigh-in.
      const latest = db.prepare("SELECT weight_kg FROM weight_entries WHERE user_id = ? ORDER BY date DESC LIMIT 1").get(req.user!.id) as { weight_kg: number };
      db.prepare("UPDATE profiles SET weight_kg = ?, updated_at = datetime('now') WHERE user_id = ?").run(latest.weight_kg, req.user!.id);
    });
    res.status(201).json({ ok: true });
  });

  r.delete("/weight/:id", (req, res) => {
    const info = db.prepare("DELETE FROM weight_entries WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user!.id);
    const latest = db.prepare("SELECT weight_kg FROM weight_entries WHERE user_id = ? ORDER BY date DESC LIMIT 1").get(req.user!.id) as
      | { weight_kg: number }
      | undefined;
    if (latest) db.prepare("UPDATE profiles SET weight_kg = ?, updated_at = datetime('now') WHERE user_id = ?").run(latest.weight_kg, req.user!.id);
    res.status(info.changes ? 200 : 404).json({ ok: info.changes > 0 });
  });

  // ---------- Workouts ----------
  const exercisesFor = db.prepare("SELECT name, sets, reps, weight_kg FROM workout_exercises WHERE workout_id = ? ORDER BY position");

  r.get("/workouts", (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const rows = db
      .prepare("SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT ?")
      .all(req.user!.id, limit) as { id: number }[];
    res.json(rows.map((w) => ({ ...w, exercises: exercisesFor.all(w.id) })));
  });

  r.post("/workouts", (req, res) => {
    const parsed = WorkoutInput.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed.error);
    const w = parsed.data;
    const profile = getProfile(db, req.user!.id);
    const weight = profile?.weight_kg ?? 70;
    // Use the exercise library's MET when the whole workout is one known cardio activity.
    const single = w.exercises.length === 1 ? EXERCISES.find((e) => e.name === w.exercises[0].name) : undefined;
    const met = single?.muscle === "Cardio" ? single.met : INTENSITY_MET[w.intensity as Intensity];
    const burned = caloriesBurned(met, weight, w.duration_min);
    const id = transaction(db, () => {
      const info = db
        .prepare(
          `INSERT INTO workouts (user_id, date, name, duration_min, intensity, calories_burned, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(req.user!.id, w.date, w.name, w.duration_min, w.intensity, burned, w.notes);
      const workoutId = Number(info.lastInsertRowid);
      const ins = db.prepare("INSERT INTO workout_exercises (workout_id, name, sets, reps, weight_kg, position) VALUES (?, ?, ?, ?, ?, ?)");
      w.exercises.forEach((e, i) => ins.run(workoutId, e.name, e.sets, e.reps, e.weight_kg, i));
      return workoutId;
    });
    res.status(201).json({ id, calories_burned: burned });
  });

  r.delete("/workouts/:id", (req, res) => {
    const info = db.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user!.id);
    res.status(info.changes ? 200 : 404).json({ ok: info.changes > 0 });
  });

  // ---------- Dashboard ----------
  r.get("/dashboard", (req, res) => {
    const userId = req.user!.id;
    const date = dateParam(req);
    const p = getProfile(db, userId);
    if (!p) return void res.status(404).json({ error: "Complete your profile first." });

    const totals = db
      .prepare(
        `SELECT COALESCE(SUM(calories),0) calories, COALESCE(SUM(protein_g),0) protein_g,
                COALESCE(SUM(carbs_g),0) carbs_g, COALESCE(SUM(fat_g),0) fat_g
         FROM food_entries WHERE user_id = ? AND date = ?`,
      )
      .get(userId, date);
    const byMeal = db
      .prepare(`SELECT meal, COALESCE(SUM(calories),0) calories, COUNT(*) n FROM food_entries WHERE user_id = ? AND date = ? GROUP BY meal`)
      .all(userId, date);
    const water = db.prepare("SELECT ml FROM water_logs WHERE user_id = ? AND date = ?").get(userId, date) as { ml: number } | undefined;
    const workoutsToday = db
      .prepare("SELECT id, name, duration_min, calories_burned FROM workouts WHERE user_id = ? AND date = ? ORDER BY id")
      .all(userId, date);
    const week = db
      .prepare(
        `SELECT COUNT(*) sessions, COALESCE(SUM(duration_min),0) minutes, COALESCE(SUM(calories_burned),0) calories
         FROM workouts WHERE user_id = ? AND date > date(?, '-7 days') AND date <= ?`,
      )
      .get(userId, date, date);
    const weights = db
      .prepare("SELECT date, weight_kg FROM weight_entries WHERE user_id = ? AND date >= date(?, '-90 days') ORDER BY date")
      .all(userId, date);
    const startWeight = db.prepare("SELECT weight_kg FROM weight_entries WHERE user_id = ? ORDER BY date LIMIT 1").get(userId) as
      | { weight_kg: number }
      | undefined;

    // Streak: consecutive days (ending today or yesterday) with any food or workout log.
    const activeDays = new Set(
      (
        db
          .prepare(
            `SELECT date FROM food_entries WHERE user_id = ? AND date <= ? UNION SELECT date FROM workouts WHERE user_id = ? AND date <= ?`,
          )
          .all(userId, date, userId, date) as { date: string }[]
      ).map((r) => r.date),
    );
    let streak = 0;
    const cursor = new Date(`${date}T12:00:00Z`);
    if (!activeDays.has(date)) cursor.setUTCDate(cursor.getUTCDate() - 1);
    while (activeDays.has(cursor.toISOString().slice(0, 10))) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }

    res.json({
      date,
      profile: p,
      targets: targetsFor(p),
      totals,
      byMeal,
      water_ml: water?.ml ?? 0,
      workoutsToday,
      week,
      weights,
      start_weight_kg: startWeight?.weight_kg ?? p.weight_kg,
      streak,
    });
  });

  // ---------- Saved plans ----------
  r.get("/plans", (req, res) => {
    const rows = db.prepare("SELECT id, kind, title, content, created_at FROM plans WHERE user_id = ? ORDER BY id DESC").all(req.user!.id) as {
      content: string;
    }[];
    res.json(rows.map((p) => ({ ...p, content: JSON.parse(p.content) })));
  });

  r.delete("/plans/:id", (req, res) => {
    const info = db.prepare("DELETE FROM plans WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user!.id);
    res.status(info.changes ? 200 : 404).json({ ok: info.changes > 0 });
  });

  return r;
}
