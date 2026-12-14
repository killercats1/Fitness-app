import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../session";

export default function AuthPage({ mode }: { mode: "signin" | "signup" }) {
  const { signIn, signUp } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (signup) await signUp(name, email, password);
      else await signIn(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brand big"><span className="brand-mark" aria-hidden>▮▬▮</span> FitForge</div>
        <h1>Lose weight with food. Get strong with workouts. Coached by AI.</h1>
        <ul className="hero-list">
          <li><strong>🥗 Food mode</strong> — a safe calorie target, macro tracking and AI meal plans to lose weight through diet.</li>
          <li><strong>💪 Workout mode</strong> — routines for home or gym, workout logging and AI-built training plans.</li>
          <li><strong>✦ AI coach</strong> — ask anything about training or nutrition; it knows your goals and today's log.</li>
        </ul>
      </section>
      <form className="card auth-card" onSubmit={submit}>
        <h2>{signup ? "Create your account" : "Welcome back"}</h2>
        {signup && (
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoComplete="name" />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={signup ? 8 : undefined}
            autoComplete={signup ? "new-password" : "current-password"}
          />
          {signup && <small className="muted">At least 8 characters.</small>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary block" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Sign up" : "Sign in"}
        </button>
        <p className="muted center">
          {signup ? (
            <>Already have an account? <Link to="/signin">Sign in</Link></>
          ) : (
            <>New here? <Link to="/signup">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}
