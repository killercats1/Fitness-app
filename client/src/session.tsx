import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, isNativeApp, setToken } from "./api";
import { biometricAvailable, biometricEnabledHere, signInWithBiometric } from "./biometric";
import type { Mode, Profile, Targets, User } from "./types";

interface SessionState {
  loading: boolean;
  user: User | null;
  profile: Profile | null;
  targets: Targets | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  signInWithFingerprint: () => Promise<void>;
  /** Password held in memory (only) right after a password sign-in, to offer fingerprint setup. */
  fingerprintOffer: string | null;
  clearFingerprintOffer: () => void;
  setProfile: (profile: Profile, targets: Targets) => void;
  setMode: (mode: Mode) => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [targets, setTargets] = useState<Targets | null>(null);
  const [fingerprintOffer, setFingerprintOffer] = useState<string | null>(null);

  const maybeOfferFingerprint = useCallback(async (email: string, password: string) => {
    if (!isNativeApp || biometricEnabledHere()) return;
    if (localStorage.getItem("fitforge.biometricDismissed") === email) return;
    if (await biometricAvailable()) setFingerprintOffer(password);
  }, []);

  const loadProfile = useCallback(async () => {
    const res = await api.get<{ profile: Profile | null; targets: Targets | null }>("/profile");
    setProfileState(res.profile);
    setTargets(res.targets);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<{ user: User }>("/auth/me");
      setUser(me.user);
      await loadProfile();
    } catch (err) {
      // 401 = signed out; 0 = app has no server address yet / server unreachable.
      if (!(err instanceof ApiError)) console.error(err);
      setUser(null);
      setProfileState(null);
      setTargets(null);
    } finally {
      setLoading(false);
    }
  }, [loadProfile]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value: SessionState = {
    loading,
    user,
    profile,
    targets,
    async signIn(email, password) {
      const res = await api.post<{ user: User }>("/auth/signin", { email, password });
      setUser(res.user);
      await loadProfile();
      void maybeOfferFingerprint(res.user.email, password);
    },
    async signInWithFingerprint() {
      const u = await signInWithBiometric();
      setUser(u);
      await loadProfile();
    },
    fingerprintOffer,
    clearFingerprintOffer: () => setFingerprintOffer(null),
    async signUp(name, email, password) {
      const res = await api.post<{ user: User }>("/auth/signup", { name, email, password });
      setUser(res.user);
      setProfileState(null);
      setTargets(null);
      void maybeOfferFingerprint(res.user.email, password);
    },
    async signOut() {
      await api.post("/auth/signout").catch(() => undefined);
      setToken(null);
      setUser(null);
      setProfileState(null);
      setTargets(null);
      setFingerprintOffer(null);
    },
    setProfile(p, t) {
      setProfileState(p);
      setTargets(t);
    },
    async setMode(mode) {
      const res = await api.patch<{ profile: Profile; targets: Targets }>("/profile/mode", { mode });
      setProfileState(res.profile);
      setTargets(res.targets);
    },
    refresh,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** Session where the user is signed in and has a profile (inside the app shell). */
export function useAuthed() {
  const s = useSession();
  return { ...s, user: s.user!, profile: s.profile!, targets: s.targets! };
}
