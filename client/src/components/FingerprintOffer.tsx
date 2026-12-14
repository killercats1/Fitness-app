import { useState } from "react";
import { useSession } from "../session";
import { BiometricError, enableBiometric } from "../biometric";

/** Shown once after a password sign-in in the Android app when the phone has a fingerprint enrolled. */
export default function FingerprintOffer() {
  const { user, fingerprintOffer, clearFingerprintOffer } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!user || !fingerprintOffer) return null;

  async function turnOn() {
    setBusy(true);
    setError("");
    try {
      await enableBiometric(user!, fingerprintOffer!);
      clearFingerprintOffer();
    } catch (err) {
      if (err instanceof BiometricError && err.cancelled) return;
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function notNow() {
    localStorage.setItem("fitforge.biometricDismissed", user!.email);
    clearFingerprintOffer();
  }

  return (
    <div className="fingerprint-offer card" role="dialog" aria-labelledby="fp-title">
      <div className="fp-icon" aria-hidden>👆</div>
      <div className="fp-body">
        <strong id="fp-title">Sign in with your fingerprint?</strong>
        <p className="muted small">Next time, skip the password. You can turn this off any time in Settings.</p>
        {error && <p className="error small">{error}</p>}
        <div className="row gap">
          <button className="btn primary small" onClick={turnOn} disabled={busy}>{busy ? "Waiting for fingerprint…" : "Turn on"}</button>
          <button className="btn small" onClick={notNow} disabled={busy}>Not now</button>
        </div>
      </div>
    </div>
  );
}
