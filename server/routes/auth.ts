import { Router } from "../router.js";
import * as z from "zod/v4";
import type { DB } from "../sql.js";
import {
  clearSessionCookie,
  createDeviceCredential,
  createSession,
  destroySession,
  hashPassword,
  rateLimiter,
  requestToken,
  requireAuth,
  setSessionCookie,
  useDeviceCredential,
  verifyPassword,
  wantsToken,
} from "../auth.js";
import { getProfile } from "../profile.js";

const SignUp = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  email: z.email("Enter a valid email").max(200).transform((e) => e.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});
const SignIn = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().max(200),
});

// A real hash to compare against when the email doesn't exist, so response
// timing doesn't reveal which emails have accounts.
const dummyHash = hashPassword("not-a-real-password");

export function authRoutes(db: DB): Router {
  const r = new Router();
  const limit = rateLimiter(10, 15 * 60 * 1000);

  const me = (userId: number) => {
    const user = db.prepare("SELECT id, email, name, created_at FROM users WHERE id = ?").get(userId);
    return { user, hasProfile: Boolean(getProfile(db, userId)) };
  };

  r.post("/signup", async (req, res) => {
    if (!limit(`signup:${req.ip}`)) return void res.status(429).json({ error: "Too many attempts. Try again later." });
    const parsed = SignUp.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0].message });
    const { name, email, password } = parsed.data;
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      return void res.status(409).json({ error: "An account with that email already exists." });
    }
    const hash = await hashPassword(password);
    const info = db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)").run(email, name, hash);
    const userId = Number(info.lastInsertRowid);
    const token = await createSession(db, userId);
    setSessionCookie(res, token);
    res.status(201).json({ ...me(userId), ...(wantsToken(req) ? { token } : {}) });
  });

  r.post("/signin", async (req, res) => {
    const parsed = SignIn.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Enter your email and password." });
    const { email, password } = parsed.data;
    if (!limit(`signin:${req.ip}:${email}`)) {
      return void res.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
    }
    const row = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
      | { id: number; password_hash: string }
      | undefined;
    const ok = await verifyPassword(password, row?.password_hash ?? (await dummyHash));
    if (!row || !ok) return void res.status(401).json({ error: "Incorrect email or password." });
    const token = await createSession(db, Number(row.id));
    setSessionCookie(res, token);
    res.json({ ...me(Number(row.id)), ...(wantsToken(req) ? { token } : {}) });
  });

  r.post("/signout", async (req, res) => {
    await destroySession(db, requestToken(req));
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  r.get("/me", requireAuth, (req, res) => {
    res.json(me(req.user!.id));
  });

  r.post("/change-password", requireAuth, async (req, res) => {
    const body = z
      .object({ current: z.string().max(200), next: z.string().min(8, "New password must be at least 8 characters").max(200) })
      .safeParse(req.body);
    if (!body.success) return void res.status(400).json({ error: body.error.issues[0].message });
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user!.id) as { password_hash: string };
    if (!(await verifyPassword(body.data.current, row.password_hash))) {
      return void res.status(401).json({ error: "Current password is incorrect." });
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(body.data.next), req.user!.id);
    // Sign out other sessions, keep this one.
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(req.user!.id);
    // A new password also revokes fingerprint sign-in on every device.
    db.prepare("DELETE FROM device_credentials WHERE user_id = ?").run(req.user!.id);
    const token = await createSession(db, req.user!.id);
    setSessionCookie(res, token);
    res.json({ ok: true, ...(wantsToken(req) ? { token } : {}) });
  });

  // ---------- Fingerprint sign-in (Android app) ----------

  /** Create a device credential for fingerprint sign-in. Requires the password again. */
  r.post("/devices", requireAuth, async (req, res) => {
    const body = z.object({ password: z.string().max(200), label: z.string().trim().max(60).default("") }).safeParse(req.body);
    if (!body.success) return void res.status(400).json({ error: "Enter your password." });
    if (!limit(`device:${req.user!.id}`)) return void res.status(429).json({ error: "Too many attempts. Try again later." });
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user!.id) as { password_hash: string };
    if (!(await verifyPassword(body.data.password, row.password_hash))) {
      return void res.status(401).json({ error: "Password is incorrect." });
    }
    const count = (db.prepare("SELECT COUNT(*) n FROM device_credentials WHERE user_id = ?").get(req.user!.id) as { n: number }).n;
    if (count >= 10) return void res.status(409).json({ error: "You have 10 fingerprint devices already. Remove one in Settings first." });
    const cred = await createDeviceCredential(db, req.user!.id, body.data.label || "Android phone");
    res.status(201).json(cred);
  });

  r.get("/devices", requireAuth, (req, res) => {
    res.json(
      db
        .prepare("SELECT id, label, created_at, last_used_at FROM device_credentials WHERE user_id = ? AND expires_at > ? ORDER BY id DESC")
        .all(req.user!.id, Date.now()),
    );
  });

  r.delete("/devices/:id", requireAuth, (req, res) => {
    const info = db.prepare("DELETE FROM device_credentials WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user!.id);
    res.status(info.changes ? 200 : 404).json({ ok: info.changes > 0 });
  });

  /** Exchange a fingerprint-unlocked device credential for a new session. */
  r.post("/device-signin", async (req, res) => {
    if (!limit(`device-signin:${req.ip}`)) return void res.status(429).json({ error: "Too many attempts. Try again later." });
    const body = z.object({ deviceToken: z.string().min(20).max(200) }).safeParse(req.body);
    const userId = body.success ? await useDeviceCredential(db, body.data.deviceToken) : null;
    if (!userId) {
      return void res.status(401).json({ error: "Fingerprint sign-in has expired or was turned off. Sign in with your password." });
    }
    const token = await createSession(db, userId);
    setSessionCookie(res, token);
    res.json({ ...me(userId), ...(wantsToken(req) ? { token } : {}) });
  });

  r.delete("/account", requireAuth, async (req, res) => {
    const body = z.object({ password: z.string().max(200) }).safeParse(req.body);
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user!.id) as { password_hash: string };
    if (!body.success || !(await verifyPassword(body.data.password, row.password_hash))) {
      return void res.status(401).json({ error: "Password is incorrect." });
    }
    db.prepare("DELETE FROM users WHERE id = ?").run(req.user!.id);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return r;
}
