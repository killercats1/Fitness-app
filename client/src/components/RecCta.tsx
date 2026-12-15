import { Link } from "react-router-dom";

const COPY = {
  food: { title: "Tell Forge what you normally eat", sub: "Get recommended foods and easy swaps for your goal" },
  lifts: { title: "Tell Forge what you normally lift", sub: "Get recommended weights, sets and reps for next time" },
};

/** Shortcut into the coach's recommendations. */
export default function RecCta({ kind }: { kind: "food" | "lifts" }) {
  const c = COPY[kind];
  return (
    <Link to={`/coach/recommend?kind=${kind}`} className="rec-cta">
      <span className="rec-cta-icon" aria-hidden>✦</span>
      <span className="rec-cta-text">
        <strong>{c.title}</strong>
        <span>{c.sub}</span>
      </span>
      <span className="rec-cta-chev" aria-hidden>›</span>
    </Link>
  );
}
