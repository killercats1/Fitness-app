import { useState } from "react";
import { useAuthed } from "../session";
import type { Mode } from "../types";

export default function ModeToggle() {
  const { profile, setMode } = useAuthed();
  const [busy, setBusy] = useState(false);

  async function choose(mode: Mode) {
    if (mode === profile.mode || busy) return;
    setBusy(true);
    try {
      await setMode(mode);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mode-toggle" role="radiogroup" aria-label="App mode">
      {(["food", "workout"] as Mode[]).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={profile.mode === m}
          className={profile.mode === m ? "active" : ""}
          onClick={() => choose(m)}
          disabled={busy}
          title={m === "food" ? "Food mode: lose weight through diet" : "Workout mode: train to get fit"}
        >
          {m === "food" ? "🥗 Food" : "💪 Workout"}
        </button>
      ))}
    </div>
  );
}
