import { Capacitor } from "@capacitor/core";

/**
 * The Android app is self-contained: its backend runs inside the app (see `local/backend.ts`),
 * with the data in a file on the phone. In a browser the app is served by the FitForge server,
 * and requests go to it (same-origin, authenticated by an httpOnly cookie).
 *
 * Set VITE_LOCAL_MODE=1 to run the phone version in a browser (for development and tests).
 */
export const isNativeApp = Capacitor.isNativePlatform();
export const localMode = isNativeApp || import.meta.env.VITE_LOCAL_MODE === "1";

const TOKEN_KEY = "fitforge.token";

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** `fetch` for `/api/...`: in-process on the phone, over the network in a browser. */
async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  if (!localMode) return fetch(`/api${path}`, { credentials: "same-origin", ...init });
  const { localFetch } = await import("./local/backend");
  return localFetch(`/api${path}`, init);
}

/** The phone's backend authenticates with a token kept in localStorage (it has no cookies). */
function authHeaders(): Record<string, string> {
  if (!localMode) return {};
  const token = localStorage.getItem(TOKEN_KEY);
  return { "X-Client": "mobile", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(url, {
      method,
      headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (localMode) console.error(err);
    throw new ApiError(localMode ? "Something went wrong on this phone. Please try again." : "Network error. Check your connection.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (localMode && typeof data.token === "string") setToken(data.token);
  if (localMode && res.status === 401) setToken(null);
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>("PUT", url, body),
  patch: <T>(url: string, body: unknown) => request<T>("PATCH", url, body),
  del: <T>(url: string, body?: unknown) => request<T>("DELETE", url, body),
};

/** POST and read a Server-Sent Events stream of `delta` / `done` / `error` events. */
export async function streamChat(
  message: string,
  date: string,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await apiFetch("/coach/chat", {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ message, date }),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? "The coach is unavailable.", res.status);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event: (.*)$/m.exec(chunk)?.[1];
      const data = /^data: (.*)$/m.exec(chunk)?.[1];
      if (!event || !data) continue;
      const payload = JSON.parse(data);
      if (event === "delta") onDelta(payload.text);
      else if (event === "error") throw new ApiError(payload.error, 502);
    }
  }
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

export function prettyDate(date: string): string {
  const today = localDate();
  if (date === today) return "Today";
  if (date === shiftDate(today, -1)) return "Yesterday";
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
