import type { Database, SqlValue } from "sql.js";
import type { DB, RunResult, Statement } from "./sql.js";

/**
 * Wraps a sql.js database (SQLite compiled to WebAssembly, used by the phone app)
 * in the same small interface as node:sqlite, so the route code runs unchanged.
 *
 * Statements are prepared per call and freed right away: `Database.export()`, which
 * the app uses to save the database, frees every open statement.
 */
export function wrapSqlJs(db: Database): DB {
  const bind = (params: unknown[]): SqlValue[] =>
    params.map((p) => {
      if (p === undefined) return null;
      if (typeof p === "boolean") return p ? 1 : 0;
      if (typeof p === "bigint") return Number(p);
      return p as SqlValue;
    });

  const query = (sql: string, params: unknown[], limit: number): Record<string, SqlValue>[] => {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(bind(params));
      const rows: Record<string, SqlValue>[] = [];
      while (rows.length < limit && stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  };

  return {
    prepare(sql: string): Statement {
      return {
        run(...params: unknown[]): RunResult {
          db.run(sql, bind(params));
          const changes = db.getRowsModified();
          const lastInsertRowid = Number(db.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0] ?? 0);
          return { changes, lastInsertRowid };
        },
        get: (...params: unknown[]) => query(sql, params, 1)[0],
        all: (...params: unknown[]) => query(sql, params, Infinity),
      };
    },
    exec(sql: string) {
      db.exec(sql);
    },
  };
}
