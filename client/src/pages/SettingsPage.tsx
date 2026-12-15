import { useState, type FormEvent } from "react";
import { api, isNativeApp, localMode } from "../api";
import { useAuthed } from "../session";
import ProfileForm from "../components/ProfileForm";
import FingerprintSettings from "../components/FingerprintSettings";
import AiCoachSettings from "../components/AiCoachSettings";
import { forgetBiometricLocally } from "../biometric";

export default function SettingsPage() {
  const { user, profile, targets, setProfile, signOut, refresh } = useAuthed();
  const [saved, setSaved] = useState(false);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">{user.name} · {user.email}</p>
        </div>
        <button className="btn" onClick={() => void signOut()}>Sign out</button>
      </div>

      <section className="card">
        <h2>Your targets</h2>
        <div className="stat-tiles wide">
          <div className="tile"><strong>{targets.calories}</strong><span>kcal / day</span></div>
          <div className="tile"><strong>{targets.protein_g} g</strong><span>protein</span></div>
          <div className="tile"><strong>{targets.carbs_g} g</strong><span>carbs</span></div>
          <div className="tile"><strong>{targets.fat_g} g</strong><span>fat</span></div>
        </div>
        {targets.teen ? (
          <p className="muted small">
            Daily energy needs {targets.tdee} kcal, including energy for growing
            {targets.daily_adjustment > 0 ? `, plus ${targets.daily_adjustment} kcal for building muscle` : ""}
            {targets.daily_adjustment < 0 ? `, minus a parent-approved ${-targets.daily_adjustment} kcal for gentle weight loss` : ""}.
            Under 18, targets use the Institute of Medicine equations for ages 9–18. A calorie deficit only applies when a parent
            or guardian turns on weight loss below, and then it's at most ~1 lb a week and never below what a sedentary teen of
            the same age needs. Targets update automatically when you log a new weight.
          </p>
        ) : (
          <p className="muted small">
            Resting metabolism {targets.bmr} kcal · maintenance {targets.tdee} kcal · daily {targets.daily_adjustment < 0 ? "deficit" : "adjustment"} {targets.daily_adjustment} kcal.
            Targets use the Mifflin-St Jeor equation and update automatically when you log a new weight.
          </p>
        )}
      </section>

      {localMode && <AiCoachSettings />}

      <section className="card">
        <h2>Profile & goals</h2>
        {saved && <div className="notice success" role="status">Saved. Your targets have been updated.</div>}
        <ProfileForm
          key={JSON.stringify(profile)}
          initial={profile}
          submitLabel="Save changes"
          onSaved={(p, t) => {
            setProfile(p, t);
            setSaved(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </section>

      {localMode && (
        <section className="card">
          <h2>Your data</h2>
          <p className="muted small">
            Everything you log is saved on this phone only. It isn't uploaded anywhere, so it stays private, but uninstalling
            the app or resetting the phone deletes it. App updates keep it.
          </p>
        </section>
      )}
      <FingerprintSettings />
      <ChangePassword />
      <DeleteAccount onDeleted={refresh} />
    </div>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post("/auth/change-password", { current, next });
      setMsg({ ok: true, text: "Password changed. Other devices have been signed out and fingerprint sign-in was reset." });
      if (isNativeApp) await forgetBiometricLocally();
      setCurrent("");
      setNext("");
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }
  return (
    <section className="card">
      <h2>Change password</h2>
      <form className="grid2" onSubmit={submit}>
        <label>Current password<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" /></label>
        <label>New password<input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
        <button className="btn">Update password</button>
      </form>
      {msg && <p className={msg.ok ? "success-text" : "error"}>{msg.text}</p>}
    </section>
  );
}

function DeleteAccount({ onDeleted }: { onDeleted: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!confirm("Permanently delete your account and all your data? This cannot be undone.")) return;
    try {
      await api.del("/auth/account", { password });
      if (isNativeApp) await forgetBiometricLocally();
      await onDeleted();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <section className="card danger-zone">
      <h2>Delete account</h2>
      <p className="muted small">Removes your profile, logs, plans and coach history.</p>
      <form className="row gap wrap" onSubmit={submit}>
        <input type="password" placeholder="Confirm password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-label="Confirm password" autoComplete="current-password" />
        <button className="btn danger">Delete my account</button>
      </form>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
