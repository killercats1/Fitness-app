import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, localDate } from "../api";
import { useAuthed } from "../session";
import type { MealPlan, SavedPlan, WorkoutPlan } from "../types";

export default function PlansPage() {
  const { profile, targets } = useAuthed();
  const location = useLocation();
  const initialKind = (location.state as { generate?: "meal" | "workout" } | null)?.generate;
  const [plans, setPlans] = useState<SavedPlan[] | null>(null);
  const [kind, setKind] = useState<"meal" | "workout">(initialKind ?? (profile.mode === "food" ? "meal" : "workout"));
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    api.get<SavedPlan[]>("/plans").then((p) => {
      setPlans(p);
      if (p.length) setOpenId(p[0].id);
    });
  }, []);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const plan = await api.post<SavedPlan>("/coach/plan", { kind, request, date: localDate() });
      setPlans((ps) => [{ ...plan, created_at: new Date().toISOString() } as SavedPlan, ...(ps ?? [])]);
      setOpenId(plan.id);
      setRequest("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("Delete this plan?")) return;
    await api.del(`/plans/${id}`);
    setPlans((ps) => ps?.filter((p) => p.id !== id) ?? null);
  }

  const open = plans?.find((p) => p.id === openId);

  return (
    <div className="page">
      <div className="page-head">
        <h1>AI Plans</h1>
      </div>
      <section className="card stack">
        <h2>Generate a new plan</h2>
        <div className="seg">
          <button className={kind === "meal" ? "active" : ""} onClick={() => setKind("meal")}>🥗 7-day meal plan</button>
          <button className={kind === "workout" ? "active" : ""} onClick={() => setKind("workout")}>💪 7-day workout plan</button>
        </div>
        <p className="muted small">
          {kind === "meal"
            ? `Built around your ${targets.calories} kcal / ${targets.protein_g} g protein target and your ${profile.diet_preference === "none" ? "" : profile.diet_preference.replace("_", " ") + " "}preferences.`
            : `Built for ${profile.workout_days} training days/week, ${profile.equipment === "none" ? "bodyweight only" : profile.equipment}, ${profile.experience} level.`}
        </p>
        <label>
          Anything else? (optional)
          <input
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            maxLength={1000}
            placeholder={kind === "meal" ? "e.g. quick breakfasts, no fish, cook in batches on Sunday" : "e.g. bad knees, 30 minutes max, want bigger glutes"}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" onClick={generate} disabled={busy}>
          {busy ? "✦ Building your plan (this can take up to a minute)…" : "✦ Generate plan"}
        </button>
      </section>

      {plans && plans.length > 0 && (
        <div className="plans-layout">
          <aside className="card plan-list">
            <h2>Saved plans</h2>
            <ul>
              {plans.map((p) => (
                <li key={p.id}>
                  <button className={p.id === openId ? "active" : ""} onClick={() => setOpenId(p.id)}>
                    {p.kind === "meal" ? "🥗" : "💪"} {p.title}
                    <small className="muted">{new Date(p.created_at.replace(" ", "T") + (p.created_at.includes("Z") ? "" : "Z")).toLocaleDateString()}</small>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          {open && (
            <article className="card plan-view">
              <div className="card-head">
                <h2>{open.title}</h2>
                <button className="btn small danger" onClick={() => remove(open.id)}>Delete</button>
              </div>
              {open.kind === "workout" ? <WorkoutPlanView plan={open.content} /> : <MealPlanView plan={open.content} />}
            </article>
          )}
        </div>
      )}
      {plans && plans.length === 0 && !busy && <p className="muted center">No plans yet. Generate your first one above.</p>}
    </div>
  );
}

function WorkoutPlanView({ plan }: { plan: WorkoutPlan }) {
  const navigate = useNavigate();
  function startDay(day: WorkoutPlan["days"][number]) {
    const session = {
      name: `${day.day}: ${day.focus}`,
      intensity: "moderate",
      startedAt: Date.now(),
      plannedMin: day.duration_min,
      exercises: day.exercises.map((e) => ({
        name: e.name,
        sets: e.sets,
        reps: parseInt(e.reps, 10) || 10,
        weight_kg: 0,
        done: Array(Math.max(1, e.sets)).fill(false),
      })),
    };
    localStorage.setItem("fitforge.activeSession", JSON.stringify(session));
    navigate("/workouts");
  }
  return (
    <div className="stack">
      <p>{plan.summary}</p>
      <div className="days">
        {plan.days.map((d) => (
          <section key={d.day} className="day">
            <div className="row between">
              <h3>{d.day} <span className="muted small">· {d.focus}{d.duration_min ? ` · ${d.duration_min} min` : ""}</span></h3>
              {d.exercises.length > 0 && <button className="btn small" onClick={() => startDay(d)}>▶ Start</button>}
            </div>
            {d.exercises.length > 0 ? (
              <table className="plan-table">
                <thead><tr><th>Exercise</th><th>Sets × reps</th><th>Rest</th></tr></thead>
                <tbody>
                  {d.exercises.map((e, i) => (
                    <tr key={i}>
                      <td>{e.name}{e.notes && <small className="muted block">{e.notes}</small>}</td>
                      <td>{e.sets} × {e.reps}</td>
                      <td>{e.rest_sec}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted small">Rest / recovery</p>
            )}
          </section>
        ))}
      </div>
      {plan.tips.length > 0 && (
        <>
          <h3>Tips</h3>
          <ul>{plan.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </>
      )}
    </div>
  );
}

function MealPlanView({ plan }: { plan: MealPlan }) {
  return (
    <div className="stack">
      <p>{plan.summary}</p>
      <p className="muted small">≈ {plan.daily_calories} kcal / day</p>
      <div className="days">
        {plan.days.map((d) => {
          const total = d.meals.reduce((s, m) => s + m.calories, 0);
          const protein = d.meals.reduce((s, m) => s + m.protein_g, 0);
          return (
            <section key={d.day} className="day">
              <h3>{d.day} <span className="muted small">· {Math.round(total)} kcal · {Math.round(protein)} g protein</span></h3>
              <ul className="meal-plan-list">
                {d.meals.map((m, i) => (
                  <li key={i}>
                    <span className="badge">{m.meal}</span>
                    <div>
                      <strong>{m.name}</strong> <span className="muted small">{Math.round(m.calories)} kcal · P {Math.round(m.protein_g)} g</span>
                      <p className="small muted">{m.description}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {plan.grocery_list.length > 0 && (
        <details>
          <summary><strong>🛒 Grocery list ({plan.grocery_list.length})</strong></summary>
          <ul className="grocery">{plan.grocery_list.map((g, i) => <li key={i}><label className="inline"><input type="checkbox" /> {g}</label></li>)}</ul>
        </details>
      )}
      {plan.tips.length > 0 && (
        <>
          <h3>Tips</h3>
          <ul>{plan.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </>
      )}
    </div>
  );
}
