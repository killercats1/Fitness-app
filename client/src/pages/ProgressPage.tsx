import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, localDate, prettyDate } from "../api";
import { useAuthed } from "../session";
import WeightChart from "../components/WeightChart";
import type { Profile, Targets, Workout } from "../types";
import { fmtWeight, toKg, weightUnit, weightValue } from "../units";

interface WeightEntry {
  id: number;
  date: string;
  weight_kg: number;
}

export default function ProgressPage() {
  const { profile, targets, setProfile } = useAuthed();
  // Teens without a parent-approved weight-loss plan don't get a goal weight to chase.
  const growOnly = targets.teen && !targets.teen_weight_loss;
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [value, setValue] = useState(String(weightValue(profile.weight_kg, profile.units)));
  const [date, setDate] = useState(localDate());
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setWeights(await api.get<WeightEntry[]>("/weight"));
    const p = await api.get<{ profile: Profile; targets: Targets }>("/profile");
    setProfile(p.profile, p.targets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
    api.get<Workout[]>("/workouts?limit=200").then(setWorkouts);
  }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/weight", { date, weight_kg: Math.round(toKg(Number(value), profile.units) * 10) / 10 });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: number) {
    await api.del(`/weight/${id}`);
    await load();
  }

  const start = weights[0]?.weight_kg ?? profile.weight_kg;
  const change = profile.weight_kg - start;
  const totalToLose = start - profile.goal_weight_kg;
  const pct = totalToLose > 0 ? Math.min(100, Math.max(0, ((start - profile.weight_kg) / totalToLose) * 100)) : 0;

  // Workout consistency: sessions per week for the last 8 weeks.
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const end = new Date();
    end.setDate(end.getDate() - i * 7);
    const begin = new Date(end);
    begin.setDate(end.getDate() - 6);
    const b = localDate(begin);
    const en = localDate(end);
    return { label: i === 0 ? "This week" : `${i}w ago`, count: workouts.filter((w) => w.date >= b && w.date <= en).length };
  }).reverse();

  return (
    <div className="page">
      <div className="page-head">
        <h1>Progress</h1>
      </div>
      <div className="stat-tiles wide">
        <div className="tile"><strong>{fmtWeight(profile.weight_kg, profile.units)}</strong><span>current</span></div>
        <div className="tile"><strong>{change <= 0 ? "−" : "+"}{fmtWeight(Math.abs(change), profile.units)}</strong><span>since start</span></div>
        {!growOnly && <div className="tile"><strong>{fmtWeight(profile.goal_weight_kg, profile.units)}</strong><span>goal</span></div>}
        {!targets.teen && <div className="tile"><strong>{targets.bmi}</strong><span>BMI · {targets.bmi_category}</span></div>}
      </div>
      {targets.goal === "lose" && (
        <section className="card">
          <div className="row between"><strong>Goal progress</strong><span className="muted">{Math.round(pct)}%</span></div>
          <div className="meter big"><div style={{ width: `${pct}%` }} /></div>
        </section>
      )}
      <div className="grid-2col">
        <section className="card">
          <h2>Weight trend</h2>
          <WeightChart points={weights} goalKg={growOnly ? undefined : profile.goal_weight_kg} units={profile.units} />
        </section>
        <section className="card stack">
          <h2>Log weight</h2>
          <form className="row gap wrap" onSubmit={submit}>
            <label className="inline">
              {weightUnit(profile.units)}
              <input type="number" step="0.1" min={1} value={value} onChange={(e) => setValue(e.target.value)} required className="small-input" />
            </label>
            <input type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value)} aria-label="Date" required />
            <button className="btn primary">Save</button>
          </form>
          {error && <p className="error">{error}</p>}
          <p className="muted small">Tip: weigh in first thing in the morning, after the bathroom, before eating. Daily numbers bounce around; watch the weekly trend.</p>
          <ul className="entry-list scroll">
            {[...weights].reverse().map((w) => (
              <li key={w.id}>
                <span>{prettyDate(w.date)}</span>
                <span className="kcal">{fmtWeight(w.weight_kg, profile.units)}</span>
                <button className="icon-btn danger" onClick={() => remove(w.id)} aria-label={`Delete weigh-in ${w.date}`}>×</button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="card">
        <h2>Workout consistency</h2>
        <div className="week-bars" role="img" aria-label={`Workouts per week, last 8 weeks: ${weeks.map((w) => w.count).join(", ")}`}>
          {weeks.map((w) => (
            <div key={w.label} className="week-bar" title={`${w.label}: ${w.count} workouts`}>
              <span className="count">{w.count}</span>
              <div className="bar-track">
                <div className="bar" style={{ height: `${Math.min(100, (w.count / Math.max(profile.workout_days, 1)) * 100)}%` }} />
              </div>
              <span className="label">{w.label}</span>
            </div>
          ))}
        </div>
        <p className="muted small">Bar height is relative to your goal of {profile.workout_days} sessions per week.</p>
      </section>
    </div>
  );
}
