import type { DB } from "./sql.js";
import { randomToken, sha256Hex } from "./crypto.js";
import { env } from "./env.js";
import type { AuthedUser, Handler, Next, Req, Res } from "./router.js";

export { hashPassword, verifyPassword } from "./crypto.js";
export type { AuthedUser } from "./router.js";

export const SESSION_COOKIE = "ff_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const DEVICE_CREDENTIAL_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days, renewed on use

export const hashToken = sha256Hex;

export async function createSession(db: DB, userId: number): Promise<string> {
  const token = randomToken();
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    await hashToken(token),
    userId,
    Date.now() + SESSION_TTL_MS,
  );
  // Opportunistic cleanup of expired sessions.
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  return token;
}

export async function destroySession(db: DB, token: string | undefined): Promise<void> {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(await hashToken(token));
}

export function setSessionCookie(res: Res, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env("NODE_ENV") === "production" && env("INSECURE_COOKIES") !== "1",
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Res): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function sessionMiddleware(db: DB): Handler {
  return async (req: Req, _res: Res, next: Next) => {
    const token = requestToken(req);
    if (token) {
      const row = db
        .prepare(
          `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.expires_at > ?`,
        )
        .get(await hashToken(token), Date.now()) as AuthedUser | undefined;
      if (row) req.user = { id: Number(row.id), email: row.email, name: row.name };
    }
    next();
  };
}

/** Session token from the cookie (web) or an `Authorization: Bearer` header (mobile app). */
export function requestToken(req: Req): string | undefined {
  const header = req.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7).trim() || undefined;
  return req.cookies?.[SESSION_COOKIE];
}

/** The Android app asks for the token in the response body instead of relying on cookies. */
export function wantsToken(req: Req): boolean {
  return req.get("x-client") === "mobile";
}

export function requireAuth(req: Req, res: Res, next: Next) {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in." });
    return;
  }
  next();
}

/** Tiny in-memory fixed-window rate limiter (per key). */
export function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      }
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

/** Create a fingerprint sign-in credential. Returns the secret once; only its hash is stored. */
export async function createDeviceCredential(db: DB, userId: number, label: string): Promise<{ id: number; deviceToken: string }> {
  const deviceToken = randomToken();
  const info = db
    .prepare("INSERT INTO device_credentials (user_id, token_hash, label, expires_at) VALUES (?, ?, ?, ?)")
    .run(userId, await hashToken(deviceToken), label, Date.now() + DEVICE_CREDENTIAL_TTL_MS);
  return { id: Number(info.lastInsertRowid), deviceToken };
}

/** Validate a device credential; on success renew its expiry and return the user id. */
export async function useDeviceCredential(db: DB, deviceToken: string): Promise<number | null> {
  const row = db
    .prepare("SELECT id, user_id FROM device_credentials WHERE token_hash = ? AND expires_at > ?")
    .get(await hashToken(deviceToken), Date.now()) as { id: number; user_id: number } | undefined;
  if (!row) return null;
  db.prepare("UPDATE device_credentials SET last_used_at = datetime('now'), expires_at = ? WHERE id = ?").run(
    Date.now() + DEVICE_CREDENTIAL_TTL_MS,
    row.id,
  );
  return Number(row.user_id);
}
