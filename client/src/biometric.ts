import { AccessControl, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { api, isNativeApp } from "./api";
import type { User } from "./types";

/**
 * Fingerprint sign-in for the Android app.
 *
 * Enabling it asks the app's backend for a long-lived *device credential* (after re-entering
 * the password) and stores that secret in the Android Keystore, encrypted with a key that
 * can only be used after a successful fingerprint check (and is invalidated if a new
 * fingerprint is enrolled). Signing in unlocks it with a fingerprint and exchanges it for
 * a fresh session. The password itself is never stored on the device.
 */

const SECRET_KEY = "fitforge.deviceCredential";
const MARKER_KEY = "fitforge.biometric";
/** Markers from older versions name the server they were for; those no longer apply. */
const HERE = "phone";

/** Non-secret info shown on the sign-in screen ("Sign in as Sam"). */
export interface BiometricMarker {
  id: number;
  email: string;
  name: string;
  server: string;
}

export class BiometricError extends Error {
  constructor(
    message: string,
    /** The user dismissed the prompt: show nothing. */
    public cancelled = false,
  ) {
    super(message);
  }
}

// BiometricAuthError codes reported by the plugin.
const CANCEL_CODES = new Set(["11", "13", "15", "16"]);
const LOCKOUT_CODES = new Set(["2", "4"]);
const NO_DATA = "21";

function errorCode(err: unknown): string {
  return String((err as { code?: string | number })?.code ?? "");
}

export function getMarker(): BiometricMarker | null {
  try {
    const raw = localStorage.getItem(MARKER_KEY);
    return raw ? (JSON.parse(raw) as BiometricMarker) : null;
  } catch {
    return null;
  }
}

/** Fingerprint sign-in is set up on this phone. */
export function biometricEnabledHere(): BiometricMarker | null {
  const m = getMarker();
  return m && m.server === HERE ? m : null;
}

/** Whether the phone has a fingerprint (or other biometric) enrolled that we can use. */
export async function biometricAvailable(): Promise<boolean> {
  if (!isNativeApp) return false;
  try {
    const r = await NativeBiometric.isAvailable({ useFallback: false });
    return r.isAvailable;
  } catch {
    return false;
  }
}

function deviceLabel(): string {
  const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent);
  const model = m?.[1]?.replace(/ Build\/.*$/, "").trim();
  return model && model !== "K" ? model : "Android phone";
}

export async function enableBiometric(user: User, password: string): Promise<void> {
  const { id, deviceToken } = await api.post<{ id: number; deviceToken: string }>("/auth/devices", {
    password,
    label: deviceLabel(),
  });
  try {
    await NativeBiometric.setData({
      key: SECRET_KEY,
      value: deviceToken,
      accessControl: AccessControl.BIOMETRY_CURRENT_SET,
      title: "Turn on fingerprint sign-in",
      negativeButtonText: "Cancel",
      maxAttempts: 5,
    });
  } catch (err) {
    // Nothing was stored behind the fingerprint, so don't leave a usable credential behind.
    await api.del(`/auth/devices/${id}`).catch(() => undefined);
    if (CANCEL_CODES.has(errorCode(err))) throw new BiometricError("Fingerprint setup cancelled.", true);
    throw new BiometricError("Couldn't set up fingerprint sign-in on this phone.");
  }
  // Replace any previous enrolment from this phone.
  const previous = getMarker();
  if (previous && previous.id !== id && previous.server === HERE) {
    await api.del(`/auth/devices/${previous.id}`).catch(() => undefined);
  }
  localStorage.setItem(MARKER_KEY, JSON.stringify({ id, email: user.email, name: user.name, server: HERE } satisfies BiometricMarker));
}

/** Prompt for a fingerprint and sign in. Resolves with the signed-in user. */
export async function signInWithBiometric(): Promise<User> {
  let deviceToken: string;
  try {
    const { value } = await NativeBiometric.getSecureData({
      key: SECRET_KEY,
      title: "Sign in to FitForge",
      subtitle: getMarker()?.email,
      negativeButtonText: "Use password",
      maxAttempts: 5,
    });
    deviceToken = value;
  } catch (err) {
    const code = errorCode(err);
    if (CANCEL_CODES.has(code)) throw new BiometricError("", true);
    if (LOCKOUT_CODES.has(code)) throw new BiometricError("Too many attempts. Fingerprint is locked for now; sign in with your password.");
    if (code === NO_DATA) {
      await forgetBiometricLocally();
      throw new BiometricError("Fingerprint sign-in isn't set up anymore. Sign in with your password, then turn it on again.");
    }
    if (code === "10") throw new BiometricError("Fingerprint not recognised. Try again or use your password.");
    // Typically the Keystore key was invalidated because a new fingerprint was enrolled.
    await forgetBiometricLocally();
    throw new BiometricError("Fingerprint sign-in needs to be set up again. Sign in with your password, then turn it on in Settings.");
  }
  try {
    const res = await api.post<{ user: User }>("/auth/device-signin", { deviceToken });
    return res.user;
  } catch (err) {
    if ((err as { status?: number }).status === 401) await forgetBiometricLocally();
    throw err;
  }
}

/** Remove the secret and marker from this phone (leaves the stored credential). */
export async function forgetBiometricLocally(): Promise<void> {
  localStorage.removeItem(MARKER_KEY);
  await NativeBiometric.deleteData({ key: SECRET_KEY }).catch(() => undefined);
}

/** Turn off fingerprint sign-in on this phone and revoke its credential. */
export async function disableBiometric(): Promise<void> {
  const m = getMarker();
  if (m) await api.del(`/auth/devices/${m.id}`).catch(() => undefined);
  await forgetBiometricLocally();
}
