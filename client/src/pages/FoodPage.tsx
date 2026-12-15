import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api, prettyDate, shiftDate, localDate } from "../api";
import { useAuthed } from "../session";
import MacroBars from "../components/MacroBars";
import Water from "../components/Water";
import RecCta from "../components/RecCta";
import { MEALS, type CatalogFood, type FoodEntry, type Meal } from "../types";

interface Draft {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

function defaultMeal(): Meal {
  const h = new Date().getHours();
  return h < 11 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack";
}

export default function FoodPage() {
  const { targets, profile } = useAuthed();
  const growOnly = targets.teen && !targets.teen_weight_loss;
  const [date, setDate] = useState(localDate());
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [water, setWater] = useState(0);
  const [meal, setMeal] = useState<Meal>(defaultMeal());
  const [tab, setTab] = useState<"ai" | "search" | "manual">("ai");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get<{ entries: FoodEntry[]; water_ml: number }>(`/food?date=${date}`).then(
      (r) => {
        setEntries(r.entries);
        setWater(r.water_ml);
      },
      (e) => setError(e.message),
    );
  }, [date]);
  useEffect(load, [load]);

  const totals = useMemo(
    () =>
      entries.reduce(
        (a, e) => ({ calories: a.calories + e.calories, protein_g: a.protein_g + e.protein_g, carbs_g: a.carbs_g + e.carbs_g, fat_g: a.fat_g + e.fat_g }),
        { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      ),
    [entries],
  );

  async function add(items: Draft[]) {
    setError("");
    try {
      await api.post("/food", items.map((i) => ({ ...i, date, meal })));
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(id: number) {
    await api.del(`/food/${id}`);
    setEntries((es) => es.filter((e) => e.id !== id));
  }

  const remaining = Math.round(targets.calories - totals.calories);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Food log</h1>
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">‹</button>
          <span>{prettyDate(date)}</span>
          <button className="icon-btn" onClick={() => setDate(shiftDate(date, 1))} disabled={date >= localDate()} aria-label="Next day">›</button>
        </div>
      </div>

      <RecCta kind="food" />

      <section className="card summary-bar">
        <div className="big-number">
          {/* Teens' targets are what they need to grow, so going above isn't flagged in red. */}
          <strong className={remaining < 0 && !growOnly ? "over" : ""}>{Math.abs(remaining)}</strong>
          <span>
            kcal {growOnly ? (remaining >= 0 ? "to go" : "above") : remaining >= 0 ? "left" : "over"} · {Math.round(totals.calories)} of {targets.calories}
          </span>
        </div>
        <MacroBars
          protein={{ name: "Protein", value: totals.protein_g, target: targets.protein_g }}
          carbs={{ name: "Carbs", value: totals.carbs_g, target: targets.carbs_g }}
          fat={{ name: "Fat", value: totals.fat_g, target: targets.fat_g }}
        />
      </section>

      <div className="grid-2col">
        <section className="card">
          <h2>Add food</h2>
          <div className="seg" role="tablist" aria-label="Meal">
            {MEALS.map((m) => (
              <button key={m} className={meal === m ? "active" : ""} onClick={() => setMeal(m)} aria-pressed={meal === m}>
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "ai"} className={tab === "ai" ? "active" : ""} onClick={() => setTab("ai")}>✦ Describe it</button>
            <button role="tab" aria-selected={tab === "search"} className={tab === "search" ? "active" : ""} onClick={() => setTab("search")}>Search</button>
            <button role="tab" aria-selected={tab === "manual"} className={tab === "manual" ? "active" : ""} onClick={() => setTab("manual")}>Manual</button>
          </div>
          {tab === "ai" && <AiEstimate onAdd={add} />}
          {tab === "search" && <FoodSearch onAdd={add} />}
          {tab === "manual" && <ManualEntry onAdd={add} />}
          {error && <p className="error">{error}</p>}
        </section>

        <section className="card">
          <h2>{prettyDate(date)}'s meals</h2>
          {MEALS.map((m) => {
            const items = entries.filter((e) => e.meal === m);
            const kcal = items.reduce((s, e) => s + e.calories, 0);
            return (
              <div key={m} className="meal-group">
                <div className="meal-head">
                  <strong>{m[0].toUpperCase() + m.slice(1)}</strong>
                  <span className="muted">{Math.round(kcal)} kcal</span>
                </div>
                {items.length === 0 ? (
                  <p className="muted small">Nothing logged.</p>
                ) : (
                  <ul className="entry-list">
                    {items.map((e) => (
                      <li key={e.id}>
                        <div>
                          <span>{e.name}</span>
                          <small className="muted">P {Math.round(e.protein_g)}g · C {Math.round(e.carbs_g)}g · F {Math.round(e.fat_g)}g</small>
                        </div>
                        <span className="kcal">{Math.round(e.calories)}</span>
                        <button className="icon-btn danger" onClick={() => remove(e.id)} aria-label={`Delete ${e.name}`}>×</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          <hr />
          <Water date={date} ml={water} goal={profile.water_goal_ml} onChange={setWater} />
        </section>
      </div>
    </div>
  );
}

function AiEstimate({ onAdd }: { onAdd: (items: Draft[]) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ items: Draft[]; note: string } | null>(null);
  const [error, setError] = useState("");

  async function estimate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await api.post<{ items: Draft[]; note: string }>("/coach/estimate", { description: text }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form onSubmit={estimate} className="stack">
        <label>
          What did you eat?
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 2 scrambled eggs, a slice of wholegrain toast with butter and a latte" maxLength={500} required />
        </label>
        <button className="btn primary" disabled={busy || text.trim().length < 2}>{busy ? "Estimating…" : "✦ Estimate with AI"}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {result && (
        <div className="estimate">
          {result.items.length === 0 ? (
            <p className="muted">{result.note || "No food found in that description."}</p>
          ) : (
            <>
              <ul className="entry-list">
                {result.items.map((i, idx) => (
                  <li key={idx}>
                    <div>
                      <span>{i.name}</span>
                      <small className="muted">P {i.protein_g}g · C {i.carbs_g}g · F {i.fat_g}g</small>
                    </div>
                    <span className="kcal">{i.calories}</span>
                  </li>
                ))}
              </ul>
              {result.note && <p className="muted small">{result.note}</p>}
              <p className="muted small">AI estimates can be off. Adjust in Manual if you know the exact numbers.</p>
              <button
                className="btn primary block"
                onClick={async () => {
                  await onAdd(result.items);
                  setResult(null);
                  setText("");
                }}
              >
                Add {result.items.length} item{result.items.length > 1 ? "s" : ""} ({result.items.reduce((s, i) => s + i.calories, 0)} kcal)
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function FoodSearch({ onAdd }: { onAdd: (items: Draft[]) => Promise<void> }) {
  const [q, setQ] = useState("");
  const [foods, setFoods] = useState<CatalogFood[]>([]);
  const [recent, setRecent] = useState<Draft[]>([]);
  const [servings, setServings] = useState<Record<string, number>>({});

  useEffect(() => {
    api.get<CatalogFood[]>("/catalog/foods").then(setFoods);
    api.get<Draft[]>("/food/recent").then(setRecent);
  }, []);

  const matches = q.trim() ? foods.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())) : foods.slice(0, 12);

  return (
    <div className="stack">
      <input type="search" placeholder="Search foods (e.g. chicken, oats, banana)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" />
      {!q && recent.length > 0 && (
        <>
          <h3 className="small-title">Recent</h3>
          <ul className="pick-list">
            {recent.map((r) => (
              <li key={`${r.name}-${r.calories}`}>
                <span>{r.name} <small className="muted">{Math.round(r.calories)} kcal</small></span>
                <button className="btn small" onClick={() => onAdd([{ name: r.name, calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g }])}>Add</button>
              </li>
            ))}
          </ul>
          <h3 className="small-title">Common foods</h3>
        </>
      )}
      <ul className="pick-list">
        {matches.map((f) => {
          const n = servings[f.name] ?? 1;
          return (
            <li key={f.name}>
              <span>
                {f.name} <small className="muted">{f.serving} · {f.calories} kcal · P {f.protein_g}g</small>
              </span>
              <span className="row gap">
                <input
                  type="number"
                  className="tiny"
                  min={0.25}
                  step={0.25}
                  value={n}
                  aria-label={`Servings of ${f.name}`}
                  onChange={(e) => setServings({ ...servings, [f.name]: Number(e.target.value) })}
                />
                <button
                  className="btn small"
                  disabled={!(n > 0)}
                  onClick={() =>
                    onAdd([{
                      name: n === 1 ? `${f.name} (${f.serving})` : `${f.name} (${n} × ${f.serving})`,
                      calories: Math.round(f.calories * n),
                      protein_g: Math.round(f.protein_g * n * 10) / 10,
                      carbs_g: Math.round(f.carbs_g * n * 10) / 10,
                      fat_g: Math.round(f.fat_g * n * 10) / 10,
                    }])
                  }
                >
                  Add
                </button>
              </span>
            </li>
          );
        })}
        {matches.length === 0 && <li className="muted">No match. Try "Describe it" to let the AI estimate it.</li>}
      </ul>
    </div>
  );
}

function ManualEntry({ onAdd }: { onAdd: (items: Draft[]) => Promise<void> }) {
  const empty: Draft = { name: "", calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const [d, setD] = useState<Draft>(empty);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        await onAdd([d]);
        setD(empty);
      }}
    >
      <label>
        Food
        <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} required maxLength={120} />
      </label>
      <div className="grid4">
        {(["calories", "protein_g", "carbs_g", "fat_g"] as const).map((k) => (
          <label key={k}>
            {k === "calories" ? "kcal" : k.replace("_g", " (g)")}
            <input type="number" min={0} step="any" value={d[k] || ""} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} required={k === "calories"} />
          </label>
        ))}
      </div>
      <button className="btn primary">Add</button>
    </form>
  );
}
