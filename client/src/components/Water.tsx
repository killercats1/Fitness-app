import { useState } from "react";
import { api } from "../api";

export default function Water({ date, ml, goal, onChange }: { date: string; ml: number; goal: number; onChange: (ml: number) => void }) {
  const [busy, setBusy] = useState(false);
  const glasses = Math.ceil(goal / 250);
  const filled = Math.floor(ml / 250);

  async function update(next: number) {
    next = Math.max(0, Math.min(next, 10000));
    setBusy(true);
    try {
      await api.put("/water", { date, ml: next });
      onChange(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="water">
      <div className="water-head">
        <span>💧 Water</span>
        <span className="muted">{(ml / 1000).toFixed(2)} / {(goal / 1000).toFixed(1)} L</span>
      </div>
      <div className="glasses" aria-hidden>
        {Array.from({ length: glasses }, (_, i) => (
          <span key={i} className={i < filled ? "glass full" : "glass"} />
        ))}
      </div>
      <div className="row gap">
        <button className="btn small" disabled={busy || ml <= 0} onClick={() => update(ml - 250)} aria-label="Remove a glass">− 250 ml</button>
        <button className="btn small primary" disabled={busy} onClick={() => update(ml + 250)} aria-label="Add a glass">+ 250 ml</button>
      </div>
    </div>
  );
}
