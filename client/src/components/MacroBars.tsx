interface Macro {
  name: string;
  value: number;
  target: number;
}

/** Progress meters for protein / carbs / fat against their daily targets. */
export default function MacroBars({ protein, carbs, fat }: { protein: Macro; carbs: Macro; fat: Macro }) {
  return (
    <div className="macros">
      {[protein, carbs, fat].map((m) => {
        const pct = m.target > 0 ? Math.min((m.value / m.target) * 100, 100) : 0;
        return (
          <div key={m.name} className="macro">
            <div className="macro-head">
              <span>{m.name}</span>
              <span className="muted">
                {Math.round(m.value)} / {m.target} g
              </span>
            </div>
            <div className="meter" role="meter" aria-label={m.name} aria-valuemin={0} aria-valuemax={m.target} aria-valuenow={Math.round(m.value)}>
              <div style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
