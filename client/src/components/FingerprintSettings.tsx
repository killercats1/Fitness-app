import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, isNativeApp } from "../api";
import { useAuthed } from "../session";
import { biometricAvailable, biometricEnabledHere, BiometricError, disableBiometric, enableBiometric } from "../biometric";

interface Device {
  id: number;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

const fmt = (sqlDate: string) => new Date(sqlDate.replace(" ", "T") + "Z").toLocaleDateString();

/**
 * Settings: turn fingerprint sign-in on/off for this phone (app only) and review or
 * remove every device that can sign in with a fingerprint (app and web, e.g. for a lost phone).
 */
export default function FingerprintSettings() {
  const { user } = useAuthed();
  const [devices, setDevices] = useState<Device[]>([]);
  const [available, setAvailable] = useState<boolean | null>(isNativeApp ? null : false);
  const [enabledHere, setEnabledHere] = useState(() => biometricEnabledHere());
  const [askPassword, setAskPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    api.get<Device[]>("/auth/devices").then(setDevices, () => undefined);
  }, []);

  useEffect(() => {
    load();
    if (isNativeApp) void biometricAvailable().then(setAvailable);
  }, [load]);

  async function turnOn(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await enableBiometric(user, password);
      setEnabledHere(biometricEnabledHere());
      setAskPassword(false);
      setMsg({ ok: true, text: "Fingerprint sign-in is on for this phone." });
      load();
    } catch (err) {
      if (!(err instanceof BiometricError && err.cancelled)) setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    await disableBiometric();
    setEnabledHere(null);
    setMsg({ ok: true, text: "Fingerprint sign-in is off for this phone." });
    setBusy(false);
    load();
  }

  async function remove(d: Device) {
    if (!confirm(`Stop "${d.label}" from signing in with a fingerprint?`)) return;
    await api.del(`/auth/devices/${d.id}`);
    if (enabledHere?.id === d.id) {
      await disableBiometric();
      setEnabledHere(null);
    }
    load();
  }

  if (!isNativeApp && devices.length === 0) return null;

  return (
    <section className="card">
      <h2>👆 Fingerprint sign-in</h2>
      {isNativeApp && (
        <div className="stack">
          {available === false && !enabledHere ? (
            <p className="muted small">
              No fingerprint is set up on this phone. Add one in Android Settings → Security, then come back here.
            </p>
          ) : enabledHere ? (
            <div className="row between wrap">
              <span>✅ On for this phone. You can sign in with your fingerprint instead of your password.</span>
              <button className="btn small danger" onClick={turnOff} disabled={busy}>Turn off</button>
            </div>
          ) : askPassword ? (
            <form className="row gap wrap" onSubmit={turnOn}>
              <input
                type="password"
                placeholder="Confirm your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                aria-label="Confirm your password"
                style={{ flex: 1, minWidth: 180 }}
              />
              <button className="btn primary" disabled={busy}>{busy ? "Waiting for fingerprint…" : "Continue"}</button>
              <button type="button" className="btn" onClick={() => setAskPassword(false)} disabled={busy}>Cancel</button>
            </form>
          ) : (
            <div className="row between wrap">
              <span className="muted">Skip typing your password: unlock FitForge with your fingerprint.</span>
              <button className="btn primary small" onClick={() => setAskPassword(true)} disabled={available === null}>Turn on</button>
            </div>
          )}
          <p className="muted small">
            Your password is never stored on the phone. A sign-in key is kept in Android's secure hardware and only unlocks with
            your fingerprint. Adding a new fingerprint to the phone turns this off for safety.
          </p>
        </div>
      )}
      {msg && <p className={msg.ok ? "success-text" : "error"}>{msg.text}</p>}
      {devices.length > 0 && (
        <>
          <h3 className="small-title">Devices that can sign in with a fingerprint</h3>
          <ul className="entry-list">
            {devices.map((d) => (
              <li key={d.id}>
                <div>
                  <span>
                    {d.label}
                    {enabledHere?.id === d.id && <span className="badge" style={{ marginLeft: 6 }}>this phone</span>}
                  </span>
                  <small className="muted">
                    Added {fmt(d.created_at)}
                    {d.last_used_at ? ` · last used ${fmt(d.last_used_at)}` : ""}
                  </small>
                </div>
                <button className="btn small danger" onClick={() => remove(d)}>Remove</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
