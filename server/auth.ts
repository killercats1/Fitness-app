import crypto from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response, NextFunction } from "express";
import type { DB } from "./db.js";

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, keylen: number, opts: crypto.ScryptOptions) => Promise<Buffer>;

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 64;
export const SESSION_COOKIE = "ff_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LEN, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(actual, expected);
}

export const DEVICE_CREDENTIAL_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days, renewed on use

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createSession(db: DB, userId: number): string {
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token),
    userId,
    Date.now() + SESSION_TTL_MS,
  );
  // Opportunistic cleanup of expired sessions.
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  return token;
}

export function destroySession(db: DB, token: string | undefined): void {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export interface AuthedUser {
  id: number;
  email: string;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

export function sessionMiddleware(db: DB) {
  const lookup = db.prepare(
    `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  );
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = requestToken(req);
    if (token) {
      const row = lookup.get(hashToken(token), Date.now()) as AuthedUser | undefined;
      if (row) req.user = { id: Number(row.id), email: row.email, name: row.name };
    }
    next();
  };
}

/** Session token from the cookie (web) or an `Authorization: Bearer` header (mobile app). */
export function requestToken(req: Request): string | undefined {
  const header = req.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7).trim() || undefined;
  return req.cookies?.[SESSION_COOKIE];
}

/** The Android app asks for the token in the response body instead of relying on cookies. */
export function wantsToken(req: Request): boolean {
  return req.get("x-client") === "mobile";
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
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
export function createDeviceCredential(db: DB, userId: number, label: string): { id: number; deviceToken: string } {
  const deviceToken = crypto.randomBytes(32).toString("base64url");
  const info = db
    .prepare("INSERT INTO device_credentials (user_id, token_hash, label, expires_at) VALUES (?, ?, ?, ?)")
    .run(userId, hashToken(deviceToken), label, Date.now() + DEVICE_CREDENTIAL_TTL_MS);
  return { id: Number(info.lastInsertRowid), deviceToken };
}

/** Validate a device credential; on success renew its expiry and return the user id. */
export function useDeviceCredential(db: DB, deviceToken: string): number | null {
  const row = db
    .prepare("SELECT id, user_id FROM device_credentials WHERE token_hash = ? AND expires_at > ?")
    .get(hashToken(deviceToken), Date.now()) as { id: number; user_id: number } | undefined;
  if (!row) return null;
  db.prepare("UPDATE device_credentials SET last_used_at = datetime('now'), expires_at = ? WHERE id = ?").run(
    Date.now() + DEVICE_CREDENTIAL_TTL_MS,
    row.id,
  );
  return Number(row.user_id);
}
