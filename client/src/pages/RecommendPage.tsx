import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, localDate, prettyDate } from "../api";
import { useAuthed } from "../session";
import CoachTabs from "../components/CoachTabs";
import type { Exercise, FoodRecs, LiftEntry, LiftRecs, Meal, SavedRecs, WeightUnitName } from "../types";
import { kgToLb, lbToKg } from "../units";
import { saveSession } from "../workoutSession";

type Kind = "food" | "lifts";

const MEALS: Meal[] = ["breakfast", "lunch", "dinner", "snack"];
const MEAL_LABEL: Record<Meal, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snacks" };

const FOOD_PLACEHOLDER = `For example:
Breakfast: bowl of cereal with milk, orange juice
Lunch: turkey sandwich, chips, soda
Dinner: pasta with meatballs, garlic bread
Snacks: chocolate bar, a few beers on weekends`;

/** "Here's what I normally eat / lift" → the coach recommends foods and weights. */
export default function RecommendPage() {
  const { profile } = useAuthed();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("kind") === "food" || params.get("kind") === "lifts"
    ? (params.get("kind") as Kind)
    : profile.mode === "food" ? "food" : "lifts";
  const [saved, setSaved] = useState<SavedRecs | null>(null);

  useEffect(() => {
    api.get<SavedRecs>("/coach/recommend").then(setSaved).catch(() => setSaved({ food: null, lifts: null }));
  }, []);

  return (
    <div className="page recommend-page">
      <CoachTabs />
      <div className="page-head">
        <div>
          <h1>Recommendations</h1>
          <p className="muted small">Tell Forge what you normally do. It recommends foods and weights that fit your goals.</p>
        </div>
      </div>
      <div className="segmented" role="tablist" aria-label="Recommendation type">
        <button role="tab" aria-selected={kind === "food"} className={kind === "food" ? "active" : ""} onClick={() => setParams({ kind: "food" }, { replace: true })}>
          🍽 What I eat
        </button>
        <button role="tab" aria-selected={kind === "lifts"} className={kind === "lifts" ? "active" : ""} onClick={() => setParams({ kind: "lifts" }, { replace: true })}>
          🏋 What I lift
        </button>
      </div>
      {!saved ? (
        <p className="muted">Loading…</p>
      ) : kind === "food" ? (
        <FoodRecommender initial={saved.food} />
      ) : (
        <LiftRecommender initial={saved.lifts} />
      )}
    </div>
  );
}

// ---------------- Food ----------------

function FoodRecommender({ initial }: { initial: SavedRecs["food"] }) {
  const { targets } = useAuthed();
  const [text, setText] = useState(initial?.input.description ?? "");
  const [recs, setRecs] = useState<FoodRecs | null>(initial?.result ?? null);
  const [when, setWhen] = useState(initial?.created_at ?? "");
  const [busy, setBusy] = useState(false);
  const [prefilling, setPrefilling] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [logged, setLogged] = useState<Set<number>>(new Set());

  async function prefill() {
    setPrefilling(true);
    setError("");
    setNote("");
    try {
      const res = await api.get<{ description: string; days: number }>(`/coach/recommend/prefill?kind=food&date=${localDate()}`);
      if (!res.description) setNote("Nothing in your food log from the last two weeks yet. Type it in instead.");
      else {
        setText(res.description);
        setNote(`Filled in from ${res.days} day${res.days === 1 ? "" : "s"} of your food log. Edit anything that isn't typical.`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPrefilling(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api.post<FoodRecs>("/coach/recommend/food", { description: text, date: localDate() });
      setRecs(res);
      setWhen("");
      setLogged(new Set());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function log(indexes: number[]) {
    if (!recs) return;
    const items = indexes.filter((i) => !logged.has(i));
    if (!items.length) return;
    setError("");
    try {
      await api.post(
        "/food",
        items.map((i) => {
          const f = recs.recommended_day[i];
          return { date: localDate(), meal: f.meal, name: f.name, calories: f.calories, protein_g: f.protein_g, carbs_g: f.carbs_g, fat_g: f.fat_g };
        }),
      );
      setLogged((s) => new Set([...s, ...items]));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const day = recs?.recommended_day ?? [];
  const dayTotals = day.reduce(
    (t, f) => ({ calories: t.calories + f.calories, protein_g: t.protein_g + f.protein_g }),
    { calories: 0, protein_g: 0 },
  );

  return (
    <>
      <form className="card rec-input" onSubmit={submit}>
        <label htmlFor="usual-food"><strong>What do you normally eat in a day?</strong></label>
        <p className="muted small">Meals, snacks, drinks, rough portions. The more honest, the better the advice.</p>
        <textarea id="usual-food" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={FOOD_PLACEHOLDER} maxLength={3000} />
        {note && <p className="muted small">{note}</p>}
        {error && <p className="error small" role="alert">{error}</p>}
        <div className="row gap wrap">
          <button type="button" className="btn" onClick={prefill} disabled={prefilling || busy}>
            {prefilling ? "Filling in…" : "Fill in from my food log"}
          </button>
          <button className="btn primary" disabled={busy || text.trim().length < 3}>
            {busy ? "Forge is thinking…" : recs ? "Update recommendations" : "Get food recommendations"}
          </button>
        </div>
      </form>

      {busy && <RecSkeleton />}

      {recs && !busy && (
        <div className="rec-results">
          <section className="card">
            <div className="compare">
              <div>
                <span className="muted small">Your usual day</span>
                <strong>{recs.usual_day.calories.toLocaleString()} kcal</strong>
                <span className="small">{recs.usual_day.protein_g} g protein</span>
              </div>
              <span className="compare-arrow" aria-hidden>→</span>
              <div>
                <span className="muted small">{targets.teen && !targets.teen_weight_loss ? "What you need" : "Your target"}</span>
                <strong>{targets.calories.toLocaleString()} kcal</strong>
                <span className="small">{targets.protein_g} g protein</span>
              </div>
            </div>
            <p>{recs.summary}</p>
            {when && <p className="muted small">From {prettyDate(when.slice(0, 10))}. Update it any time your eating changes.</p>}
          </section>

          {recs.swaps.length > 0 && (
            <section className="card">
              <h2>Easy swaps</h2>
              <ul className="swaps">
                {recs.swaps.map((s, i) => (
                  <li key={i}>
                    <div className="swap-line">
                      <span className="swap-from">{s.instead_of}</span>
                      <span aria-hidden>→</span>
                      <strong>{s.try_this}</strong>
                      {/* Teens get swaps for eating better, not for eating less, so no calorie badge. */}
                      {!(targets.teen && !targets.teen_weight_loss) && s.calories_saved !== 0 && (
                        <span className={`badge ${s.calories_saved > 0 ? "good" : ""}`}>
                          {s.calories_saved > 0 ? `−${s.calories_saved}` : `+${-s.calories_saved}`} kcal
                        </span>
                      )}
                    </div>
                    <p className="muted small">{s.why}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {day.length > 0 && (
            <section className="card">
              <div className="row between wrap gap">
                <h2>Recommended day</h2>
                <button className="btn small primary" onClick={() => log(day.map((_, i) => i))} disabled={logged.size === day.length}>
                  {logged.size === day.length ? "All logged ✓" : "Log all for today"}
                </button>
              </div>
              <p className="muted small">
                About {Math.round(dayTotals.calories).toLocaleString()} kcal and {Math.round(dayTotals.protein_g)} g protein. Tap a food to log it for today.
              </p>
              {MEALS.filter((m) => day.some((f) => f.meal === m)).map((meal) => (
                <div key={meal} className="rec-meal">
                  <h3>{MEAL_LABEL[meal]}</h3>
                  <ul>
                    {day.map((f, i) => f.meal !== meal ? null : (
                      <li key={i} className="rec-food">
                        <div>
                          <strong>{f.name}</strong>
                          <p className="muted small">{f.why}</p>
                        </div>
                        <div className="rec-food-side">
                          <span className="small">{f.calories} kcal · {f.protein_g} g P</span>
                          <button className="btn small" onClick={() => log([i])} disabled={logged.has(i)} aria-label={`Log ${f.name}`}>
                            {logged.has(i) ? "Logged ✓" : "+ Log"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          <Tips tips={recs.tips} />
        </div>
      )}
    </>
  );
}

// ---------------- Lifts ----------------

interface Row {
  name: string;
  weight: string;
  sets: string;
  reps: string;
}

const emptyRow = (): Row => ({ name: "", weight: "", sets: "3", reps: "10" });
const toRow = (l: LiftEntry): Row => ({ name: l.name, weight: l.weight ? String(l.weight) : "", sets: String(l.sets), reps: String(l.reps) });
const roundTo = (n: number, step: number) => Math.round(n / step) * step;

function LiftRecommender({ initial }: { initial: SavedRecs["lifts"] }) {
  const { profile } = useAuthed();
  const navigate = useNavigate();
  const unit: WeightUnitName = profile.units === "imperial" ? "lb" : "kg";
  // Saved input may be in the other unit if the user switched units since.
  const convert = (w: number, from: WeightUnitName) =>
    from === unit ? w : unit === "lb" ? roundTo(kgToLb(w), 0.5) : roundTo(lbToKg(w), 0.5);
  const [rows, setRows] = useState<Row[]>(() =>
    initial?.input.lifts.length
      ? initial.input.lifts.map((l) => toRow({ ...l, weight: convert(l.weight, initial.input.unit) }))
      : [emptyRow(), emptyRow(), emptyRow()],
  );
  const [notes, setNotes] = useState(initial?.input.notes ?? "");
  const [recs, setRecs] = useState<LiftRecs | null>(initial?.result ?? null);
  const [when, setWhen] = useState(initial?.created_at ?? "");
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [busy, setBusy] = useState(false);
  const [prefilling, setPrefilling] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    api.get<Exercise[]>("/catalog/exercises").then(setLibrary).catch(() => {});
  }, []);

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const filled = rows.filter((r) => r.name.trim());

  async function prefill() {
    setPrefilling(true);
    setError("");
    setNote("");
    try {
      const res = await api.get<{ lifts: { name: string; weight_kg: number; sets: number; reps: number }[] }>("/coach/recommend/prefill?kind=lifts");
      if (!res.lifts.length) setNote("No logged sets with reps yet. Type your usual lifts in instead.");
      else {
        setRows(res.lifts.map((l) => toRow({ ...l, weight: unit === "lb" ? roundTo(kgToLb(l.weight_kg), 0.5) : l.weight_kg })));
        setNote("Filled in from your latest workouts. Adjust anything that isn't typical.");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPrefilling(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const lifts = filled.map((r) => ({
      name: r.name.trim(),
      weight: Math.max(0, Number(r.weight) || 0),
      sets: Math.min(20, Math.max(1, Math.round(Number(r.sets) || 3))),
      reps: Math.min(200, Math.max(1, Math.round(Number(r.reps) || 10))),
    }));
    if (!lifts.length) return setError("Add at least one exercise.");
    setBusy(true);
    setError("");
    try {
      const res = await api.post<LiftRecs>("/coach/recommend/lifts", { lifts, unit, notes, date: localDate() });
      setRecs(res);
      setWhen("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function startSession() {
    if (!recs) return;
    const toKg = (w: number) => (recs.unit === "lb" ? lbToKg(w) : w);
    const exercises = recs.exercises.map((e) => ({
      name: e.name,
      sets: e.sets,
      reps: e.reps,
      weight_kg: Math.round(toKg(e.weight) * 100) / 100,
      done: Array(e.sets).fill(false),
    }));
    // ~40 s per set plus the recommended rest.
    const seconds = recs.exercises.reduce((t, e) => t + e.sets * (40 + e.rest_sec), 0);
    saveSession({
      name: "Coach's recommendations",
      intensity: "moderate",
      startedAt: Date.now(),
      plannedMin: Math.max(15, Math.round(seconds / 60)),
      exercises,
    });
    navigate("/workouts");
  }

  const fmt = (w: number, u: WeightUnitName) => (w > 0 ? `${w} ${u}` : "Bodyweight");
  const before = (name: string) => filled.find((r) => r.name.trim().toLowerCase() === name.toLowerCase());

  return (
    <>
      <form className="card rec-input" onSubmit={submit}>
        <strong>What do you normally lift?</strong>
        <p className="muted small">Your usual working weight, sets and reps. Leave weight empty for bodyweight moves.</p>
        <datalist id="exercise-names">
          {library.map((x) => <option key={x.name} value={x.name} />)}
        </datalist>
        <div className="lift-rows">
          <div className="lift-row lift-head" aria-hidden>
            <span>Exercise</span><span>Weight ({unit})</span><span>Sets</span><span>Reps</span><span />
          </div>
          {rows.map((r, i) => (
            <div className="lift-row" key={i}>
              <input list="exercise-names" value={r.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="e.g. Bench Press" aria-label={`Exercise ${i + 1}`} maxLength={80} />
              <label className="lift-field">
                <span>{unit}</span>
                <input type="number" inputMode="decimal" min={0} step="any" value={r.weight} onChange={(e) => update(i, { weight: e.target.value })} placeholder="0" aria-label={`Weight in ${unit} for exercise ${i + 1}`} />
              </label>
              <label className="lift-field">
                <span>sets</span>
                <input type="number" inputMode="numeric" min={1} max={20} value={r.sets} onChange={(e) => update(i, { sets: e.target.value })} aria-label={`Sets for exercise ${i + 1}`} />
              </label>
              <label className="lift-field">
                <span>reps</span>
                <input type="number" inputMode="numeric" min={1} max={200} value={r.reps} onChange={(e) => update(i, { reps: e.target.value })} aria-label={`Reps for exercise ${i + 1}`} />
              </label>
              <button type="button" className="icon-btn" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [emptyRow()]))} aria-label={`Remove exercise ${i + 1}`}>×</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn small" onClick={() => setRows((rs) => [...rs, emptyRow()])} disabled={rows.length >= 20}>+ Add exercise</button>
        <label htmlFor="lift-notes" className="small">How does it feel? (optional)</label>
        <textarea id="lift-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Bench feels easy, squats hurt my knee a bit, I want bigger arms" maxLength={1000} />
        {note && <p className="muted small">{note}</p>}
        {error && <p className="error small" role="alert">{error}</p>}
        <div className="row gap wrap">
          <button type="button" className="btn" onClick={prefill} disabled={prefilling || busy}>
            {prefilling ? "Filling in…" : "Fill in from my workouts"}
          </button>
          <button className="btn primary" disabled={busy || !filled.length}>
            {busy ? "Forge is thinking…" : recs ? "Update recommendations" : "Get weight recommendations"}
          </button>
        </div>
      </form>

      {busy && <RecSkeleton />}

      {recs && !busy && (
        <div className="rec-results">
          <section className="card">
            <p>{recs.summary}</p>
            {when && <p className="muted small">From {prettyDate(when.slice(0, 10))}. Update it after your next few sessions.</p>}
          </section>

          <section className="card">
            <div className="row between wrap gap">
              <h2>Next session</h2>
              <button className="btn small primary" onClick={startSession}>Start this workout</button>
            </div>
            <ul className="lift-recs">
              {recs.exercises.map((e, i) => {
                const prev = before(e.name);
                return (
                  <li key={i}>
                    <div className="lift-rec-top">
                      <strong>{e.name}</strong>
                      <span className={`badge change-${e.change}`}>
                        {{ increase: "↑ Go up", hold: "= Hold", decrease: "↓ Back off", new: "＋ New" }[e.change]}
                      </span>
                    </div>
                    <div className="lift-rec-nums">
                      {prev && e.change !== "new" && (
                        <span className="muted small">
                          Now: {fmt(Number(prev.weight) || 0, unit)} · {prev.sets}×{prev.reps}
                        </span>
                      )}
                      <span className="lift-next">
                        {fmt(e.weight, recs.unit)} · {e.sets}×{e.reps}
                        <span className="muted small"> · rest {e.rest_sec >= 60 ? `${Math.round(e.rest_sec / 6) / 10} min` : `${e.rest_sec}s`}</span>
                      </span>
                    </div>
                    <p className="muted small">{e.why}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <Tips tips={recs.tips} />
        </div>
      )}
    </>
  );
}

// ---------------- Shared ----------------

function Tips({ tips }: { tips: string[] }) {
  if (!tips.length) return null;
  return (
    <section className="card">
      <h2>Tips</h2>
      <ul className="tips">
        {tips.map((t, i) => <li key={i}>{t}</li>)}
      </ul>
    </section>
  );
}

function RecSkeleton() {
  return (
    <section className="card rec-skeleton" aria-live="polite">
      <p className="muted">Forge is looking at your routine and your goals. This takes a few seconds…</p>
      <div className="skeleton-line" />
      <div className="skeleton-line short" />
      <div className="skeleton-line" />
    </section>
  );
}
