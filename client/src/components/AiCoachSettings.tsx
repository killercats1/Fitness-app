import { useState, type FormEvent } from "react";
import { AI_MODELS, apiKeyHint, deleteApiKey, getModelChoice, saveApiKey, setModelChoice, type AiModelChoice } from "../local/aiSettings";

/** Phone app only: the Anthropic API key and model the AI coach uses. */
export default function AiCoachSettings() {
  const [hint, setHint] = useState(apiKeyHint);
  const [editing, setEditing] = useState(() => !apiKeyHint());
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [model, setModel] = useState(getModelChoice);

  async function save(e: FormEvent) {
    e.preventDefault();
    const k = key.trim();
    setError("");
    setStatus("");
    if (!k.startsWith("sk-ant-")) {
      setError("That doesn't look like an Anthropic API key. Keys start with sk-ant-.");
      return;
    }
    setBusy(true);
    try {
      const { checkApiKey } = await import("../local/backend");
      await checkApiKey(k);
      await saveApiKey(k);
      setHint(apiKeyHint());
      setKey("");
      setEditing(false);
      setStatus("Key checked and saved. The AI coach is ready.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Remove the API key from this phone? The AI coach will stop working until a key is added again.")) return;
    await deleteApiKey();
    setHint(null);
    setEditing(true);
    setStatus("");
  }

  function choose(choice: AiModelChoice) {
    setModelChoice(choice);
    setModel(choice);
  }

  return (
    <section className="card" id="ai-coach">
      <h2>AI coach</h2>
      {hint && !editing ? (
        <div className="ai-key-row">
          <p>
            <span className="badge good">✓ Key saved</span> <span className="muted">ending in …{hint}</span>
          </p>
          <div className="row-actions">
            <button className="btn small" onClick={() => setEditing(true)}>Replace</button>
            <button className="btn small danger" onClick={() => void remove()}>Remove</button>
          </div>
        </div>
      ) : (
        <>
          <p className="muted small">
            The coach runs on Claude by Anthropic. There's no subscription: you pay Anthropic only for what the coach uses.
            A parent sets this up once:
          </p>
          <ol className="muted small setup-steps">
            <li>
              Sign up at{" "}
              <a href="https://console.anthropic.com" target="_blank" rel="noreferrer">console.anthropic.com</a>{" "}
              and add a few dollars of credit.
            </li>
            <li>Set a monthly spend limit there (Settings → Limits), so it can never cost more than you choose.</li>
            <li>Create an API key and paste it below.</li>
          </ol>
          <form onSubmit={save} className="ai-key-form">
            <label>
              Anthropic API key
              <input
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="sk-ant-…"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
              />
              <small className="muted">Saved encrypted on this phone. It's only ever sent to Anthropic.</small>
            </label>
            <div className="row-actions">
              <button className="btn primary" disabled={busy}>{busy ? "Checking…" : "Save key"}</button>
              {hint && (
                <button type="button" className="btn" onClick={() => { setEditing(false); setKey(""); setError(""); }}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {status && <div className="notice success" role="status">{status}</div>}

      <h3 className="ai-model-head">Answer quality</h3>
      <div className="segmented" role="radiogroup" aria-label="AI model">
        {(Object.keys(AI_MODELS) as AiModelChoice[]).map((c) => (
          <button key={c} role="radio" aria-checked={model === c} className={model === c ? "active" : ""} onClick={() => choose(c)}>
            {c === "budget" ? "💲 " : "✦ "}
            {AI_MODELS[c].label}
          </button>
        ))}
      </div>
      <p className="muted small">{AI_MODELS[model].detail} Prices are estimates.</p>
    </section>
  );
}
