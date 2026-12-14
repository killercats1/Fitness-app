import { useCallback, useEffect, useState } from "react";
import { api, localDate, prettyDate } from "../api";
import { useAuthed } from "../session";
import type { Exercise, Template, Workout, WorkoutExercise } from "../types";
import { kgToLb, lbToKg, weightUnit } from "../units";

type Tab = "routines" | "log" | "history" | "library";

interface Session {
  name: string;
  intensity: Workout["intensity"];
  startedAt: number;
  plannedMin: number;
  exercises: (WorkoutExercise & { done: boolean[] })[];
}

const SESSION_KEY = "fitforge.activeSession";

export default function WorkoutsPage() {
  const { profile } = useAuthed();
  const [tab, setTab] = useState<Tab>("routines");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [history, setHistory] = useState<Workout[]>([]);
  const [session, setSession] = useState<Session | null>(() => {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  });
  const [flash, setFlash] = useState("");

  const loadHistory = useCallback(() => {
    api.get<Workout[]>("/workouts").then(setHistory);
  }, []);

  useEffect(() => {
    api.get<Template[]>("/catalog/templates").then(setTemplates);
    api.get<Exercise[]>("/catalog/exercises").then(setLibrary);
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }, [session]);

  function start(t: Template) {
    setSession({
      name: t.name,
      intensity: t.intensity,
      startedAt: Date.now(),
      plannedMin: t.duration_min,
      exercises: t.exercises.map((e) => ({ name: e.name, sets: e.sets, reps: e.reps, weight_kg: 0, done: Array(e.sets).fill(false) })),
    });
  }

  async function saved(message: string) {
    setFlash(message);
    loadHistory();
    setTab("history");
    setTimeout(() => setFlash(""), 5000);
  }

  const order: Exclude<Tab, "library">[] = ["routines", "log", "history"];
  const levelOk = (t: Template) => profile.experience !== "beginner" || t.level === "beginner" || t.intensity !== "vigorous";
  const equipOk = (t: Template) =>
    t.equipment === "none" || profile.equipment === "gym" || (profile.equipment === "dumbbells" && t.equipment === "dumbbells");
  const sorted = [...templates].sort((a, b) => Number(equipOk(b) && levelOk(b)) - Number(equipOk(a) && levelOk(a)));

  if (session) {
    return <ActiveSession session={session} onChange={setSession} onFinished={(m) => { setSession(null); void saved(m); }} />;
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Workouts</h1>
      </div>
      {flash && <div className="notice success" role="status">{flash}</div>}
      <div className="tabs" role="tablist">
        {[...order, "library" as const].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
            {t === "routines" ? "Routines" : t === "log" ? "Log manually" : t === "history" ? "History" : "Exercise library"}
          </button>
        ))}
      </div>

      {tab === "routines" && (
        <div className="cards-grid">
          {sorted.map((t) => {
            const ok = equipOk(t);
            return (
              <article key={t.id} className={`card routine ${ok ? "" : "dim"}`}>
                <div className="card-head">
                  <h3>{t.name}</h3>
                  <span className={`badge ${t.intensity}`}>{t.intensity}</span>
                </div>
                <p className="muted small">{t.description}</p>
                <p className="small">⏱ {t.duration_min} min · {t.equipment === "none" ? "No equipment" : t.equipment === "gym" ? "Gym" : "Dumbbells"} · {t.level}</p>
                <ul className="small plain-list">
                  {t.exercises.map((e) => (
                    <li key={e.name}>{e.name} — {e.sets} × {e.reps}{/Plank|Walk/.test(e.name) ? (e.name.includes("Walk") ? " min" : "s") : ""}</li>
                  ))}
                </ul>
                <button className="btn primary block" onClick={() => start(t)}>▶ Start workout</button>
                {!ok && <p className="muted small">Needs equipment you haven't listed.</p>}
              </article>
            );
          })}
        </div>
      )}

      {tab === "log" && <ManualWorkout library={library} onSaved={saved} />}

      {tab === "history" && (
        <section className="card">
          {history.length === 0 ? (
            <p className="muted">No workouts yet. Start a routine to log your first one.</p>
          ) : (
            <ul className="history">
              {history.map((w) => (
                <li key={w.id}>
                  <div className="history-head">
                    <div>
                      <strong>{w.name}</strong>
                      <span className="muted small"> · {prettyDate(w.date)} · {w.duration_min} min · ~{Math.round(w.calories_burned)} kcal</span>
                    </div>
                    <button
                      className="icon-btn danger"
                      aria-label={`Delete ${w.name}`}
                      onClick={async () => {
                        if (!confirm(`Delete "${w.name}"?`)) return;
                        await api.del(`/workouts/${w.id}`);
                        loadHistory();
                      }}
                    >
                      ×
                    </button>
                  </div>
                  {w.exercises.length > 0 && (
                    <p className="small muted">
                      {w.exercises.map((e) => `${e.name} ${e.sets}×${e.reps}${e.weight_kg ? ` @ ${fmtLoad(e.weight_kg, profile.units)}` : ""}`).join(" · ")}
                    </p>
                  )}
                  {w.notes && <p className="small">{w.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "library" && <Library library={library} />}
    </div>
  );
}

function fmtLoad(kg: number, units: "metric" | "imperial") {
  return units === "imperial" ? `${Math.round(kgToLb(kg))} lb` : `${kg} kg`;
}

function useElapsed(startedAt: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

function ActiveSession({ session, onChange, onFinished }: { session: Session; onChange: (s: Session | null) => void; onFinished: (msg: string) => void }) {
  const { profile } = useAuthed();
  const elapsed = useElapsed(session.startedAt);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const totalSets = session.exercises.reduce((s, e) => s + e.done.length, 0);
  const doneSets = session.exercises.reduce((s, e) => s + e.done.filter(Boolean).length, 0);
  const wu = weightUnit(profile.units);

  const update = (i: number, patch: Partial<Session["exercises"][number]>) =>
    onChange({ ...session, exercises: session.exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  async function finish() {
    setBusy(true);
    setError("");
    try {
      const minutes = Math.max(1, Math.round(elapsed / 60));
      const res = await api.post<{ calories_burned: number }>("/workouts", {
        date: localDate(),
        name: session.name,
        duration_min: minutes,
        intensity: session.intensity,
        notes,
        exercises: session.exercises.map((e) => ({ name: e.name, sets: e.done.filter(Boolean).length || e.sets, reps: e.reps, weight_kg: e.weight_kg })),
      });
      onFinished(`Nice work! "${session.name}" logged: ${minutes} min, ~${res.calories_burned} kcal burned.`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{session.name}</h1>
          <p className="muted">{doneSets} / {totalSets} sets done</p>
        </div>
        <div className="timer" aria-label="Elapsed time">{mm}:{ss}</div>
      </div>
      <div className="meter big"><div style={{ width: `${(doneSets / Math.max(totalSets, 1)) * 100}%` }} /></div>
      <div className="stack">
        {session.exercises.map((e, i) => (
          <section key={i} className="card">
            <div className="card-head">
              <h3>{e.name}</h3>
            </div>
            <div className="row gap wrap">
              <label className="inline">
                Reps
                <input type="number" className="tiny" min={0} value={e.reps} onChange={(ev) => update(i, { reps: Number(ev.target.value) })} />
              </label>
              <label className="inline">
                Load ({wu})
                <input
                  type="number"
                  className="tiny"
                  min={0}
                  step="0.5"
                  value={e.weight_kg ? Math.round((profile.units === "imperial" ? kgToLb(e.weight_kg) : e.weight_kg) * 2) / 2 : ""}
                  placeholder="0"
                  onChange={(ev) => update(i, { weight_kg: profile.units === "imperial" ? lbToKg(Number(ev.target.value)) : Number(ev.target.value) })}
                />
              </label>
            </div>
            <div className="sets">
              {e.done.map((d, s) => (
                <button
                  key={s}
                  className={`set ${d ? "done" : ""}`}
                  aria-pressed={d}
                  onClick={() => update(i, { done: e.done.map((x, k) => (k === s ? !x : x)) })}
                >
                  {d ? "✓" : `Set ${s + 1}`}
                </button>
              ))}
            </div>
          </section>
        ))}
        <label>
          Notes
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" maxLength={1000} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="row gap">
          <button className="btn primary" disabled={busy} onClick={finish}>{busy ? "Saving…" : "✓ Finish & log"}</button>
          <button className="btn" disabled={busy} onClick={() => confirm("Discard this workout?") && onChange(null)}>Discard</button>
        </div>
      </div>
    </div>
  );
}

function ManualWorkout({ library, onSaved }: { library: Exercise[]; onSaved: (msg: string) => void }) {
  const { profile } = useAuthed();
  const [name, setName] = useState("");
  const [date, setDate] = useState(localDate());
  const [duration, setDuration] = useState(30);
  const [intensity, setIntensity] = useState<Workout["intensity"]>("moderate");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<WorkoutExercise[]>([]);
  const [error, setError] = useState("");
  const wu = weightUnit(profile.units);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api.post<{ calories_burned: number }>("/workouts", { date, name, duration_min: duration, intensity, notes, exercises: rows });
      onSaved(`"${name}" logged: ~${res.calories_burned} kcal burned.`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <div className="grid2">
        <label>
          Workout name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Evening run" required maxLength={80} list="exercise-names" />
        </label>
        <label>
          Date
          <input type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          Duration (min)
          <input type="number" min={1} max={600} value={duration} onChange={(e) => setDuration(Number(e.target.value))} required />
        </label>
        <label>
          Intensity
          <select value={intensity} onChange={(e) => setIntensity(e.target.value as Workout["intensity"])}>
            <option value="light">Light (walk, yoga, stretching)</option>
            <option value="moderate">Moderate (weights, steady cardio)</option>
            <option value="vigorous">Vigorous (HIIT, running, heavy circuits)</option>
          </select>
        </label>
      </div>
      <datalist id="exercise-names">
        {library.map((e) => <option key={e.name} value={e.name} />)}
      </datalist>
      <h3 className="small-title">Exercises (optional)</h3>
      {rows.map((r, i) => (
        <div key={i} className="exercise-row">
          <input aria-label="Exercise" list="exercise-names" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Exercise" required />
          <input aria-label="Sets" type="number" className="tiny" min={0} value={r.sets} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, sets: Number(e.target.value) } : x)))} />
          <span>×</span>
          <input aria-label="Reps" type="number" className="tiny" min={0} value={r.reps} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, reps: Number(e.target.value) } : x)))} />
          <span>@</span>
          <input
            aria-label={`Load in ${wu}`}
            type="number"
            className="tiny"
            min={0}
            step="0.5"
            placeholder={wu}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, weight_kg: profile.units === "imperial" ? lbToKg(Number(e.target.value)) : Number(e.target.value) } : x)))}
          />
          <button type="button" className="icon-btn danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove exercise">×</button>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => setRows([...rows, { name: "", sets: 3, reps: 10, weight_kg: 0 }])}>+ Add exercise</button>
      <label>
        Notes
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary">Save workout</button>
    </form>
  );
}

function Library({ library }: { library: Exercise[] }) {
  const [filter, setFilter] = useState<"all" | Exercise["equipment"]>("all");
  const [q, setQ] = useState("");
  const shown = library.filter(
    (e) => (filter === "all" || e.equipment === filter) && (e.name + e.muscle).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <section className="card">
      <div className="row gap wrap">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises or muscles" aria-label="Search exercises" />
        <div className="seg">
          {(["all", "none", "dumbbells", "gym"] as const).map((f) => (
            <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "none" ? "Bodyweight" : f === "dumbbells" ? "Dumbbells" : "Gym"}
            </button>
          ))}
        </div>
      </div>
      <ul className="library">
        {shown.map((e) => (
          <li key={e.name}>
            <div className="row between">
              <strong>{e.name}</strong>
              <span className="badge">{e.muscle}</span>
            </div>
            <p className="small muted">{e.cue}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
