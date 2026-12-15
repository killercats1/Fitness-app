import type { Workout, WorkoutExercise } from "./types";

/** A workout in progress, kept in localStorage so it survives reloads. */
export interface Session {
  name: string;
  intensity: Workout["intensity"];
  startedAt: number;
  plannedMin: number;
  exercises: (WorkoutExercise & { done: boolean[] })[];
}

export const SESSION_KEY = "fitforge.activeSession";

export function loadSession(): Session | null {
  const raw = localStorage.getItem(SESSION_KEY);
  return raw ? (JSON.parse(raw) as Session) : null;
}

export function saveSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}
