import { Capacitor } from "@capacitor/core";

/**
 * In the browser the app is served by the API server itself, so requests are
 * same-origin and authenticated by an httpOnly cookie. Inside the Android app
 * the UI is bundled in the APK, so it talks to a server address the user
 * enters, and authenticates with a bearer token.
 */
export const isNativeApp = Capacitor.isNativePlatform();

const SERVER_KEY = "fitforge.server";
const TOKEN_KEY = "fitforge.token";

export function getServerUrl(): string {
  return localStorage.getItem(SERVER_KEY) ?? import.meta.env.VITE_DEFAULT_SERVER ?? "";
}

/** Normalise and store the server address. Adds http:// and strips trailing slashes. */
export function setServerUrl(url: string): string {
  let u = url.trim().replace(/\/+$/, "");
  if (u && !/^https?:\/\//i.test(u)) u = `http://${u}`;
  localStorage.setItem(SERVER_KEY, u);
  return u;
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function apiUrl(path: string): string {
  return isNativeApp ? `${getServerUrl()}/api${path}` : `/api${path}`;
}

function authHeaders(): Record<string, string> {
  if (!isNativeApp) return {};
  const token = localStorage.getItem(TOKEN_KEY);
  return { "X-Client": "mobile", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  if (isNativeApp && !getServerUrl()) throw new ApiError("Set your FitForge server address first.", 0);
  let res: Response;
  try {
    res = await fetch(apiUrl(url), {
      method,
      credentials: "same-origin",
      headers: { ...authHeaders(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      isNativeApp ? `Can't reach the server at ${getServerUrl()}. Check the address and that the server is running.` : "Network error. Check your connection.",
      0,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (isNativeApp && typeof data.token === "string") setToken(data.token);
  if (isNativeApp && res.status === 401) setToken(null);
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
  const res = await fetch(apiUrl("/coach/chat"), {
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
