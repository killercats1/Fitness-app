import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, localDate } from "../api";
import { useAuthed } from "../session";
import Ring from "../components/Ring";
import MacroBars from "../components/MacroBars";
import Water from "../components/Water";
import type { Profile, Targets } from "../types";
import { fmtWeight } from "../units";
import RecCta from "../components/RecCta";

interface DashboardData {
  date: string;
  profile: Profile;
  targets: Targets;
  totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  byMeal: { meal: string; calories: number; n: number }[];
  water_ml: number;
  workoutsToday: { id: number; name: string; duration_min: number; calories_burned: number }[];
  week: { sessions: number; minutes: number; calories: number };
  weights: { date: string; weight_kg: number }[];
  start_weight_kg: number;
  streak: number;
}

const FOOD_PROMPTS = [
  "What should I eat for dinner with the calories I have left?",
  "Give me 3 high-protein snacks under 200 kcal",
  "How do I stop late-night snacking?",
];
const TEEN_FOOD_PROMPTS = [
  "What's a good breakfast before school?",
  "Give me 3 healthy after-school snacks",
  "How do I drink less soda?",
];
const WORKOUT_PROMPTS = [
  "What should I train today based on my week so far?",
  "How do I progress my push-ups?",
  "What should I eat before and after a workout?",
];

const TEEN_NOTE_KEY = "fitforge.teenNoteSeen";

export default function Dashboard() {
  const [teenNoteSeen, setTeenNoteSeen] = useState(() => localStorage.getItem(TEEN_NOTE_KEY) ?? "");
  const { user, profile } = useAuthed();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const date = localDate();

  const load = useCallback(() => {
    api.get<DashboardData>(`/dashboard?date=${date}`).then(setData, (e) => setError(e.message));
  }, [date]);
  useEffect(load, [load, profile.mode, profile.weight_kg]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <div className="splash">Loading…</div>;

  const t = data.targets;
  // A teen without a parent-approved weight-loss plan: no deficit, no countdown, no "over".
  const growOnly = t.teen && !t.teen_weight_loss;
  const units = profile.units;
  const eaten = Math.round(data.totals.calories);
  const remaining = t.calories - eaten;
  const food = profile.mode === "food";
  const lost = data.start_weight_kg - profile.weight_kg;
  const toGo = profile.weight_kg - profile.goal_weight_kg;
  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";

  const ask = (q: string) => navigate("/coach", { state: { prompt: q } });

  const calorieCard = (
    <section className="card">
      <div className="card-head">
        <h2>Calories</h2>
        <Link to="/food" className="btn small">+ Log food</Link>
      </div>
      <div className="calorie-row">
        <Ring
          value={eaten}
          max={t.calories}
          label={remaining >= 0 ? `${remaining}` : `+${-remaining}`}
          sublabel={growOnly ? (remaining >= 0 ? "kcal to go" : "kcal above") : remaining >= 0 ? "kcal left" : "kcal over"}
        />
        <dl className="stat-list">
          <div><dt>Target</dt><dd>{t.calories} kcal</dd></div>
          <div><dt>Eaten</dt><dd>{eaten} kcal</dd></div>
          <div><dt>Burned (exercise)</dt><dd>{Math.round(data.workoutsToday.reduce((s, w) => s + w.calories_burned, 0))} kcal</dd></div>
          <div><dt>Maintenance</dt><dd>{t.tdee} kcal</dd></div>
        </dl>
      </div>
      <MacroBars
        protein={{ name: "Protein", value: data.totals.protein_g, target: t.protein_g }}
        carbs={{ name: "Carbs", value: data.totals.carbs_g, target: t.carbs_g }}
        fat={{ name: "Fat", value: data.totals.fat_g, target: t.fat_g }}
      />
    </section>
  );

  const trainingCard = (
    <section className="card">
      <div className="card-head">
        <h2>Training this week</h2>
        <Link to="/workouts" className="btn small">+ Log workout</Link>
      </div>
      <div className="stat-tiles">
        <div className="tile"><strong>{data.week.sessions}<small>/{profile.workout_days}</small></strong><span>sessions</span></div>
        <div className="tile"><strong>{Math.round(data.week.minutes)}</strong><span>minutes</span></div>
        <div className="tile"><strong>{Math.round(data.week.calories)}</strong><span>kcal burned</span></div>
      </div>
      <div className="meter big" role="meter" aria-label="Weekly sessions" aria-valuenow={data.week.sessions} aria-valuemin={0} aria-valuemax={profile.workout_days}>
        <div style={{ width: `${Math.min(100, (data.week.sessions / profile.workout_days) * 100)}%` }} />
      </div>
      {data.workoutsToday.length > 0 ? (
        <ul className="plain-list">
          {data.workoutsToday.map((w) => (
            <li key={w.id}>✅ {w.name} · {w.duration_min} min · ~{Math.round(w.calories_burned)} kcal</li>
          ))}
        </ul>
      ) : (
        <p className="muted">No workout logged today yet. {food ? "A brisk walk counts!" : "Pick a routine and get moving."}</p>
      )}
    </section>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greeting}, {user.name.split(" ")[0]}</h1>
          <p className="muted">
            {food
              ? growOnly
                ? "🥗 Food mode — eating well to fuel a growing body."
                : t.teen
                  ? "🥗 Food mode — parent-approved, gentle weight loss."
                  : "🥗 Food mode — losing weight through what you eat."
              : "💪 Workout mode — training to get fitter and stronger."}
            {data.streak > 0 && <> · 🔥 {data.streak}-day streak</>}
          </p>
        </div>
      </div>

      {t.teen ? (
        t.warnings.length > 0 && teenNoteSeen !== t.warnings.join(" ") && (
          // Information, not a warning: shown until the teen taps "Got it".
          <div className="notice info" role="note">
            {t.warnings.map((w) => <p key={w}>{w}</p>)}
            <button
              className="btn small"
              onClick={() => {
                // Remember which note was dismissed, so a new one (e.g. after a parent changes the plan) still shows.
                localStorage.setItem(TEEN_NOTE_KEY, t.warnings.join(" "));
                setTeenNoteSeen(t.warnings.join(" "));
              }}
            >
              Got it
            </button>
          </div>
        )
      ) : (
        t.warnings.length > 0 && (
          <div className="notice" role="note">
            {t.warnings.map((w) => <p key={w}>{w}</p>)}
          </div>
        )
      )}

      <RecCta kind={food ? "food" : "lifts"} />

      <div className="grid-dash">
        {food ? calorieCard : trainingCard}

        <section className="card">
          <div className="card-head">
            <h2>Weight</h2>
            <Link to="/progress" className="btn small">Log weight</Link>
          </div>
          {growOnly ? (
            // Teens without a weight-loss plan: no "lost so far" or "to goal"; weight is tracked, not chased.
            <div className="stat-tiles">
              <div className="tile"><strong>{fmtWeight(profile.weight_kg, units)}</strong><span>current</span></div>
              <div className="tile"><strong>{lost > 0 ? "−" : "+"}{fmtWeight(Math.abs(lost), units)}</strong><span>since you started</span></div>
            </div>
          ) : (
            <div className="stat-tiles">
              <div className="tile"><strong>{fmtWeight(profile.weight_kg, units)}</strong><span>current</span></div>
              <div className="tile"><strong>{fmtWeight(Math.abs(lost), units)}</strong><span>{lost >= 0 ? "lost so far" : "gained so far"}</span></div>
              <div className="tile"><strong>{fmtWeight(Math.max(0, Math.abs(toGo)), units)}</strong><span>to goal</span></div>
            </div>
          )}
          <p className="muted small">
            {growOnly
              ? "Your weight naturally changes as you grow. Focus on habits, not the number."
              : t.teen
                ? "Parent-approved plan at a gentle pace"
                : `BMI ${t.bmi} (${t.bmi_category})`}
            {t.weeks_to_goal ? ` · about ${t.weeks_to_goal} weeks to your goal at this pace` : ""}
          </p>
        </section>

        {food ? trainingCard : calorieCard}

        <section className="card">
          <Water date={date} ml={data.water_ml} goal={profile.water_goal_ml} onChange={(ml) => setData({ ...data, water_ml: ml })} />
        </section>

        <section className="card coach-card">
          <h2>✦ Ask your coach</h2>
          <div className="chips">
            {(food ? (growOnly ? TEEN_FOOD_PROMPTS : FOOD_PROMPTS) : WORKOUT_PROMPTS).map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)}>{q}</button>
            ))}
          </div>
          <div className="row gap wrap">
            <Link to="/plans" state={{ generate: food ? "meal" : "workout" }} className="btn primary">
              {food ? "Build my meal plan" : "Build my workout plan"}
            </Link>
            <Link to="/coach/recommend" className="btn">Get recommendations</Link>
            <Link to="/coach" className="btn">Open chat</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
