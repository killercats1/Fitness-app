import * as z from "zod/v4";
import type { DB } from "./sql.js";
import { computeTargets, type Targets, type ActivityLevel, type Mode, type Sex } from "./fitness.js";

export interface ProfileRow {
  user_id: number;
  sex: Sex;
  age: number;
  height_cm: number;
  weight_kg: number;
  goal_weight_kg: number;
  activity_level: ActivityLevel;
  mode: Mode;
  weekly_rate_kg: number;
  experience: "beginner" | "intermediate" | "advanced";
  equipment: "none" | "dumbbells" | "gym";
  workout_days: number;
  diet_preference: string;
  allergies: string;
  units: "metric" | "imperial";
  water_goal_ml: number;
  /** Under 18 only: a parent approved gentle weight loss. */
  teen_weight_loss: boolean;
}

export const ProfileInput = z.object({
  sex: z.enum(["male", "female"]),
  age: z.number().int().min(13, "FitForge is for ages 13 and up.").max(100),
  height_cm: z.number().min(100).max(250),
  weight_kg: z.number().min(30).max(350),
  goal_weight_kg: z.number().min(30).max(350),
  activity_level: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  mode: z.enum(["food", "workout"]),
  weekly_rate_kg: z.number().min(0.1).max(1).default(0.5),
  experience: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  equipment: z.enum(["none", "dumbbells", "gym"]).default("none"),
  workout_days: z.number().int().min(1).max(7).default(3),
  diet_preference: z
    .enum(["none", "vegetarian", "vegan", "pescatarian", "keto", "mediterranean", "high_protein"])
    .default("none"),
  allergies: z.string().max(200).default(""),
  units: z.enum(["metric", "imperial"]).default("metric"),
  water_goal_ml: z.number().int().min(500).max(6000).default(2500),
  teen_weight_loss: z.boolean().default(false),
});
export type ProfileInputT = z.infer<typeof ProfileInput>;

const COLUMNS = Object.keys(ProfileInput.shape) as (keyof ProfileInputT)[];

export function getProfile(db: DB, userId: number): ProfileRow | undefined {
  const row = db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId) as
    | (Omit<ProfileRow, "teen_weight_loss"> & { teen_weight_loss: number; updated_at?: string })
    | undefined;
  return row ? { ...row, teen_weight_loss: row.teen_weight_loss === 1 } : undefined;
}

export function saveProfile(db: DB, userId: number, p: ProfileInputT): void {
  const placeholders = COLUMNS.map(() => "?").join(", ");
  const updates = COLUMNS.map((c) => `${c} = excluded.${c}`).join(", ");
  db.prepare(
    `INSERT INTO profiles (user_id, ${COLUMNS.join(", ")}) VALUES (?, ${placeholders})
     ON CONFLICT(user_id) DO UPDATE SET ${updates}, updated_at = datetime('now')`,
  ).run(userId, ...COLUMNS.map((c) => (typeof p[c] === "boolean" ? (p[c] ? 1 : 0) : (p[c] as string | number))));
}

export function targetsFor(p: ProfileRow): Targets {
  return computeTargets(p);
}

/** Today's date as YYYY-MM-DD in server local time (clients normally send their own date). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Plain-text summary of profile, targets and recent activity for the AI coach. */
export function profileSummary(db: DB, userId: number, date: string): string {
  const p = getProfile(db, userId);
  if (!p) return "The user has not completed their profile yet.";
  const t = targetsFor(p);
  const food = db
    .prepare(
      `SELECT COALESCE(SUM(calories),0) cal, COALESCE(SUM(protein_g),0) protein, COUNT(*) n
       FROM food_entries WHERE user_id = ? AND date = ?`,
    )
    .get(userId, date) as { cal: number; protein: number; n: number };
  const meals = db
    .prepare("SELECT meal, name, calories FROM food_entries WHERE user_id = ? AND date = ? ORDER BY id")
    .all(userId, date) as { meal: string; name: string; calories: number }[];
  const workouts = db
    .prepare(
      `SELECT date, name, duration_min, calories_burned FROM workouts
       WHERE user_id = ? AND date >= date(?, '-7 days') ORDER BY date DESC LIMIT 10`,
    )
    .all(userId, date) as { date: string; name: string; duration_min: number; calories_burned: number }[];
  const weights = db
    .prepare("SELECT date, weight_kg FROM weight_entries WHERE user_id = ? ORDER BY date DESC LIMIT 5")
    .all(userId) as { date: string; weight_kg: number }[];

  const foodMode = !t.teen
    ? "Food mode (lose weight mainly through diet)"
    : t.teen_weight_loss
      ? "Food mode (parent-approved gentle weight loss)"
      : "Food mode (eat healthier; no calorie deficit)";
  const lines = [
    ...(t.teen
      ? [
          "Age group: teen (under 18). Follow the teen rules.",
          `Parent-approved weight loss: ${t.teen_weight_loss ? "on (the calorie target below includes a gentle deficit)" : "off"}.`,
        ]
      : []),
    `Current mode: ${p.mode === "food" ? foodMode : "Workout mode (training focused)"}`,
    `Sex: ${p.sex}, age ${p.age}, height ${p.height_cm} cm, weight ${p.weight_kg} kg, goal weight ${p.goal_weight_kg} kg (goal: ${t.goal}).`,
    `${t.teen ? "" : `BMI ${t.bmi} (${t.bmi_category}). `}Activity: ${p.activity_level}. Preferred units: ${p.units}.`,
    `Training: ${p.experience}, equipment: ${p.equipment === "none" ? "bodyweight only" : p.equipment}, ${p.workout_days} days/week.`,
    `Diet preference: ${p.diet_preference}${p.allergies ? `; allergies/avoid: ${p.allergies}` : ""}.`,
    `Daily targets: ${t.calories} kcal (TDEE ${t.tdee}, ${t.daily_adjustment >= 0 ? "+" : ""}${t.daily_adjustment}), protein ${t.protein_g} g, carbs ${t.carbs_g} g, fat ${t.fat_g} g.`,
    `Today (${date}): eaten ${Math.round(food.cal)} kcal and ${Math.round(food.protein)} g protein across ${food.n} entries` +
      (meals.length ? `: ${meals.map((m) => `${m.meal}: ${m.name} (${Math.round(m.calories)} kcal)`).join("; ")}.` : "."),
    workouts.length
      ? `Workouts in the last 7 days: ${workouts.map((w) => `${w.date} ${w.name} ${w.duration_min} min (~${Math.round(w.calories_burned)} kcal)`).join("; ")}.`
      : "No workouts logged in the last 7 days.",
    weights.length
      ? `Recent weigh-ins: ${weights.map((w) => `${w.date}: ${w.weight_kg} kg`).join(", ")}.`
      : "No weigh-ins logged yet.",
  ];
  if (t.warnings.length) lines.push(`Notes: ${t.warnings.join(" ")}`);
  return lines.join("\n");
}
