import { useState, type FormEvent } from "react";
import { api, localDate } from "../api";
import type { Profile, Targets, Units } from "../types";
import { cmToFtIn, ftInToCm, kgToLb, lbToKg, weightUnit } from "../units";

const ACTIVITY = [
  ["sedentary", "Sedentary", "Desk job, little exercise"],
  ["light", "Lightly active", "Exercise 1–3 days/week"],
  ["moderate", "Moderately active", "Exercise 3–5 days/week"],
  ["active", "Very active", "Hard exercise 6–7 days/week"],
  ["very_active", "Athlete", "Physical job plus training"],
] as const;

const DIETS = [
  ["none", "No preference"],
  ["vegetarian", "Vegetarian"],
  ["vegan", "Vegan"],
  ["pescatarian", "Pescatarian"],
  ["mediterranean", "Mediterranean"],
  ["high_protein", "High protein"],
  ["keto", "Low carb / keto"],
] as const;

export const DEFAULT_PROFILE: Profile = {
  sex: "female",
  age: 16,
  height_cm: 168,
  weight_kg: 62,
  goal_weight_kg: 62,
  activity_level: "light",
  mode: "food",
  weekly_rate_kg: 0.5,
  experience: "beginner",
  equipment: "none",
  workout_days: 3,
  diet_preference: "none",
  allergies: "",
  units: "metric",
  water_goal_ml: 2500,
  teen_weight_loss: false,
};

const round1 = (n: number) => Math.round(n * 10) / 10;
/** ~1 lb a week: the fastest pace FitForge allows for teens (the server enforces it too). */
const TEEN_MAX_RATE = 0.45;

export default function ProfileForm({
  initial,
  submitLabel,
  onSaved,
  showMode = true,
}: {
  initial: Profile;
  submitLabel: string;
  onSaved: (p: Profile, t: Targets) => void;
  showMode?: boolean;
}) {
  const [p, setP] = useState<Profile>(initial);
  const [units, setUnits] = useState<Units>(initial.units);
  // Keep raw text for unit-converted fields so typing isn't fought by rounding.
  const [weight, setWeight] = useState(String(round1(units === "imperial" ? kgToLb(initial.weight_kg) : initial.weight_kg)));
  const [goal, setGoal] = useState(String(round1(units === "imperial" ? kgToLb(initial.goal_weight_kg) : initial.goal_weight_kg)));
  const fi = cmToFtIn(initial.height_cm);
  const [heightCm, setHeightCm] = useState(String(Math.round(initial.height_cm)));
  const [ft, setFt] = useState(String(fi.ft));
  const [inch, setInch] = useState(String(fi.inch));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((prev) => ({ ...prev, [k]: v }));

  function switchUnits(next: Units) {
    if (next === units) return;
    const conv = next === "imperial" ? kgToLb : lbToKg;
    if (weight) setWeight(String(round1(conv(Number(weight)))));
    if (goal) setGoal(String(round1(conv(Number(goal)))));
    if (next === "imperial") {
      const h = cmToFtIn(Number(heightCm) || 0);
      setFt(String(h.ft));
      setInch(String(h.inch));
    } else {
      setHeightCm(String(Math.round(ftInToCm(Number(ft) || 0, Number(inch) || 0))));
    }
    setUnits(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const toKg = (v: string) => round1(units === "imperial" ? lbToKg(Number(v)) : Number(v));
    const body = {
      ...p,
      // Parent approval only means something under 18; teens' pace tops out at ~1 lb/week.
      teen_weight_loss: teen && p.teen_weight_loss,
      weekly_rate_kg: teen ? Math.min(p.weekly_rate_kg, TEEN_MAX_RATE) : p.weekly_rate_kg,
      units,
      weight_kg: toKg(weight),
      goal_weight_kg: toKg(goal),
      height_cm: round1(units === "imperial" ? ftInToCm(Number(ft), Number(inch)) : Number(heightCm)),
      date: localDate(),
    };
    setBusy(true);
    try {
      const res = await api.put<{ profile: Profile; targets: Targets }>("/profile", body);
      onSaved(res.profile, res.targets);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const wu = weightUnit(units);
  // Under 18: no weight-loss pace unless a parent approves, and then only gentle ones.
  const teen = p.age > 0 && p.age < 18;
  const showPace = !teen || p.teen_weight_loss;
  const rateOptions = teen
    ? [
        { value: 0.25, label: units === "imperial" ? "½ lb / week" : "0.25 kg / week", note: " (recommended)" },
        { value: TEEN_MAX_RATE, label: units === "imperial" ? "1 lb / week" : "0.45 kg / week", note: " (most for teens)" },
      ]
    : [0.25, 0.5, 0.75, 1].map((kg) => ({
        value: kg,
        label: units === "imperial" ? `${round1(kgToLb(kg))} lb / week` : `${kg} kg / week`,
        note: kg === 0.5 ? " (recommended)" : kg === 1 ? " (aggressive)" : "",
      }));
  const paceValue = teen ? (p.weekly_rate_kg <= 0.25 ? 0.25 : TEEN_MAX_RATE) : p.weekly_rate_kg;

  return (
    <form onSubmit={submit} className="profile-form">
      {showMode && (
        <fieldset>
          <legend>Choose your mode</legend>
          <div className="mode-cards">
            <button type="button" className={`mode-card ${p.mode === "food" ? "selected" : ""}`} onClick={() => set("mode", "food")}>
              <span className="mode-emoji">🥗</span>
              <strong>Food mode</strong>
              <span>
                {teen
                  ? "Eat better: smart swaps, meal ideas and food tracking, with energy targets for a growing body."
                  : "Lose weight mainly through what you eat: calorie target, macro tracking, meal plans."}
              </span>
            </button>
            <button type="button" className={`mode-card ${p.mode === "workout" ? "selected" : ""}`} onClick={() => set("mode", "workout")}>
              <span className="mode-emoji">💪</span>
              <strong>Workout mode</strong>
              <span>Get fitter and stronger: routines, workout logging, training plans, fuel targets.</span>
            </button>
          </div>
          <small className="muted">You can switch any time from the toggle at the top.</small>
        </fieldset>
      )}

      <fieldset>
        <legend>About you</legend>
        <div className="seg" role="radiogroup" aria-label="Units">
          {(["metric", "imperial"] as Units[]).map((u) => (
            <button type="button" key={u} className={units === u ? "active" : ""} onClick={() => switchUnits(u)} aria-pressed={units === u}>
              {u === "metric" ? "Metric (kg, cm)" : "Imperial (lb, ft)"}
            </button>
          ))}
        </div>
        <div className="grid2">
          <label>
            Sex (for metabolism)
            <select value={p.sex} onChange={(e) => set("sex", e.target.value as Profile["sex"])}>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
          <label>
            Age
            <input type="number" min={13} max={100} value={p.age} onChange={(e) => set("age", Number(e.target.value))} required />
          </label>
          {units === "metric" ? (
            <label>
              Height (cm)
              <input type="number" min={100} max={250} step="0.1" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} required />
            </label>
          ) : (
            <label>
              Height
              <span className="inline-inputs">
                <input type="number" min={3} max={8} value={ft} onChange={(e) => setFt(e.target.value)} required aria-label="Feet" /> ft
                <input type="number" min={0} max={11} value={inch} onChange={(e) => setInch(e.target.value)} required aria-label="Inches" /> in
              </span>
            </label>
          )}
          <label>
            Current weight ({wu})
            <input type="number" step="0.1" min={1} value={weight} onChange={(e) => setWeight(e.target.value)} required />
          </label>
          <label>
            Goal weight ({wu})
            <input type="number" step="0.1" min={1} value={goal} onChange={(e) => setGoal(e.target.value)} required />
          </label>
          {showPace && (
            <label>
              Target pace
              <select value={paceValue} onChange={(e) => set("weekly_rate_kg", Number(e.target.value))}>
                {rateOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}{o.note}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {teen && (
          <div className="teen-note small">
            <p>
              {p.teen_weight_loss
                ? "🌱 Parent-approved weight loss is on: a gentle pace of up to 1 lb a week, and calories never go below what a growing body needs."
                : "🌱 You're under 18, so FitForge won't put you on a calorie deficit unless a parent or guardian turns it on. Your targets are what you need to grow, train and feel good."}
            </p>
            <label className="teen-approve">
              <input
                type="checkbox"
                checked={p.teen_weight_loss}
                onChange={(e) => {
                  set("teen_weight_loss", e.target.checked);
                  if (e.target.checked) set("weekly_rate_kg", 0.25);
                }}
              />
              <span>
                <strong>Parent or guardian:</strong> I approve a gentle weight-loss plan for my teen. We'll check in with their doctor along the way.
              </span>
            </label>
          </div>
        )}
        <label>
          Activity level
          <select value={p.activity_level} onChange={(e) => set("activity_level", e.target.value as Profile["activity_level"])}>
            {ACTIVITY.map(([v, l, d]) => (
              <option key={v} value={v}>{l} — {d}</option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Training</legend>
        <div className="grid2">
          <label>
            Experience
            <select value={p.experience} onChange={(e) => set("experience", e.target.value as Profile["experience"])}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <label>
            Equipment
            <select value={p.equipment} onChange={(e) => set("equipment", e.target.value as Profile["equipment"])}>
              <option value="none">None (bodyweight)</option>
              <option value="dumbbells">Dumbbells at home</option>
              <option value="gym">Full gym</option>
            </select>
          </label>
          <label>
            Workout days / week
            <input type="number" min={1} max={7} value={p.workout_days} onChange={(e) => set("workout_days", Number(e.target.value))} />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Nutrition</legend>
        <div className="grid2">
          <label>
            Diet preference
            <select value={p.diet_preference} onChange={(e) => set("diet_preference", e.target.value)}>
              {DIETS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            Daily water goal (ml)
            <input type="number" min={500} max={6000} step={250} value={p.water_goal_ml} onChange={(e) => set("water_goal_ml", Number(e.target.value))} />
          </label>
        </div>
        <label>
          Allergies or foods to avoid
          <input value={p.allergies} maxLength={200} placeholder="e.g. peanuts, shellfish" onChange={(e) => set("allergies", e.target.value)} />
        </label>
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
    </form>
  );
}
