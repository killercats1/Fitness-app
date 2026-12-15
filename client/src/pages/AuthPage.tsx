import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../session";
import { isNativeApp, localMode } from "../api";
import { BiometricError, biometricEnabledHere } from "../biometric";

export default function AuthPage({ mode }: { mode: "signin" | "signup" }) {
  const { signIn, signUp, signInWithFingerprint } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => (isNativeApp && mode === "signin" ? biometricEnabledHere()?.email ?? "" : ""));
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const [fingerprint, setFingerprint] = useState(() => (isNativeApp && !signup ? biometricEnabledHere() : null));
  const autoPrompted = useRef(false);

  async function fingerprintSignIn() {
    setError("");
    setBusy(true);
    try {
      await signInWithFingerprint();
    } catch (err) {
      if (!(err instanceof BiometricError && err.cancelled)) setError((err as Error).message);
      setFingerprint(biometricEnabledHere());
    } finally {
      setBusy(false);
    }
  }

  // Open the fingerprint prompt straight away when the app lands on the sign-in screen.
  useEffect(() => {
    if (fingerprint && !autoPrompted.current) {
      autoPrompted.current = true;
      void fingerprintSignIn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        <h1>Eat better. Get stronger. Coached by AI.</h1>
        <ul className="hero-list">
          <li><strong>🥗 Food mode</strong> — healthy eating made simple: smart swaps, meal ideas and food tracking, with targets that fit your age.</li>
          <li><strong>💪 Workout mode</strong> — routines for home or gym, workout logging and AI-built training plans.</li>
          <li><strong>✦ AI coach</strong> — ask anything about training or nutrition; it knows your goals and today's log.</li>
        </ul>
      </section>
      <form className="card auth-card" onSubmit={submit}>
        <h2>{signup ? "Create your account" : fingerprint ? `Welcome back, ${fingerprint.name.split(" ")[0]}` : "Welcome back"}</h2>
        {fingerprint && (
          <>
            <button type="button" className="btn primary block fingerprint-btn" onClick={fingerprintSignIn} disabled={busy}>
              <span aria-hidden>👆</span> Sign in with fingerprint
            </button>
            <p className="muted small center">{fingerprint.email}</p>
            <div className="divider"><span>or use your password</span></div>
          </>
        )}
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
          {signup && <small className="muted">FitForge is for ages 13 and up.</small>}
          {signup && localMode && <small className="muted">Your account and data stay on this phone.</small>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className={`btn block ${fingerprint ? "" : "primary"}`} disabled={busy}>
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
