import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { initSchema, type DB } from "./sql.js";

export type { DB } from "./sql.js";
export { transaction } from "./sql.js";

export function openDatabase(file = process.env.DATABASE_PATH ?? "data/fitforge.db"): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  initSchema(db as unknown as DB);
  return db as unknown as DB;
}
