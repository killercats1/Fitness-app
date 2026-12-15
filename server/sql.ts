/**
 * The database layer shared by the server (node:sqlite) and the phone app (sql.js,
 * SQLite compiled to WebAssembly). Both run the same SQL, so route code only needs
 * this small synchronous interface.
 */

export interface RunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

export interface Statement {
  run(...params: unknown[]): RunResult;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface DB {
  prepare(sql: string): Statement;
  exec(sql: string): void;
}

export const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Long-lived credentials for fingerprint sign-in on the Android app. The secret
-- lives on the phone behind the fingerprint (Android Keystore); only its hash is stored here.
CREATE TABLE IF NOT EXISTS device_credentials (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  label        TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT,
  expires_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_credentials_user ON device_credentials(user_id);

CREATE TABLE IF NOT EXISTS profiles (
  user_id              INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sex                  TEXT NOT NULL CHECK (sex IN ('male','female')),
  age                  INTEGER NOT NULL,
  height_cm            REAL NOT NULL,
  weight_kg            REAL NOT NULL,
  goal_weight_kg       REAL NOT NULL,
  activity_level       TEXT NOT NULL,
  mode                 TEXT NOT NULL CHECK (mode IN ('food','workout')),
  weekly_rate_kg       REAL NOT NULL DEFAULT 0.5,
  experience           TEXT NOT NULL DEFAULT 'beginner',
  equipment            TEXT NOT NULL DEFAULT 'none',
  workout_days         INTEGER NOT NULL DEFAULT 3,
  diet_preference      TEXT NOT NULL DEFAULT 'none',
  allergies            TEXT NOT NULL DEFAULT '',
  units                TEXT NOT NULL DEFAULT 'metric' CHECK (units IN ('metric','imperial')),
  water_goal_ml        INTEGER NOT NULL DEFAULT 2500,
  -- Under 18: a parent or guardian approved a gentle weight-loss plan (0/1).
  teen_weight_loss     INTEGER NOT NULL DEFAULT 0,
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS food_entries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  meal       TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner','snack')),
  name       TEXT NOT NULL,
  calories   REAL NOT NULL,
  protein_g  REAL NOT NULL DEFAULT 0,
  carbs_g    REAL NOT NULL DEFAULT 0,
  fat_g      REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_food_user_date ON food_entries(user_id, date);

CREATE TABLE IF NOT EXISTS water_logs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,
  ml      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE IF NOT EXISTS weight_entries (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date      TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS workouts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date            TEXT NOT NULL,
  name            TEXT NOT NULL,
  duration_min    REAL NOT NULL,
  intensity       TEXT NOT NULL DEFAULT 'moderate',
  calories_burned REAL NOT NULL DEFAULT 0,
  notes           TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts(user_id, date);

CREATE TABLE IF NOT EXISTS workout_exercises (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  sets       INTEGER NOT NULL DEFAULT 0,
  reps       INTEGER NOT NULL DEFAULT 0,
  weight_kg  REAL NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS plans (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('workout','meal')),
  title      TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, id);

-- AI recommendations from what the user normally eats or lifts (latest per kind is shown).
CREATE TABLE IF NOT EXISTS recommendations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('food','lifts')),
  input      TEXT NOT NULL,
  result     TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_recs_user_kind ON recommendations(user_id, kind, id);
`;

/** Create the tables (if needed) and bring older databases up to date. */
export function initSchema(db: DB): void {
  db.exec(SCHEMA);
  migrate(db);
}

/** Brings databases created by older versions up to the current schema. */
function migrate(db: DB) {
  const profileCols = (db.prepare("PRAGMA table_info(profiles)").all() as { name: string }[]).map((c) => c.name);
  if (!profileCols.includes("teen_weight_loss")) {
    db.exec("ALTER TABLE profiles ADD COLUMN teen_weight_loss INTEGER NOT NULL DEFAULT 0");
  }
}

/** Run `fn` inside a transaction, rolling back on error. */
export function transaction<T>(db: DB, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
