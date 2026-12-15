import initSqlJs, { type Database } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { apiRouter } from "../../../server/api";
import { configureCoach } from "../../../server/coach";
import { initSchema } from "../../../server/sql";
import { wrapSqlJs } from "../../../server/sqljs";
import type { Req, Res } from "../../../server/router";
import { AI_MODELS, getApiKey, getModelChoice } from "./aiSettings";
import { loadDatabaseFile, saveDatabaseFile } from "./storage";

/**
 * The phone app's backend. There is no server: the same API routes the server runs
 * are called in-process, against a SQLite database kept in a file on the phone, and
 * the AI coach calls the Anthropic API directly with the key saved in Settings.
 *
 * `localFetch` stands in for `fetch("/api/...")` and returns a real `Response`, so the
 * rest of the app (including the streamed coach chat) works unchanged.
 */

export { checkApiKey } from "../../../server/coach";

configureCoach({
  apiKey: getApiKey,
  model: async () => AI_MODELS[getModelChoice()].id,
  browser: true,
  messages: {
    noKey: "The AI coach needs an Anthropic API key. A parent can add one in Settings → AI coach.",
    badKey: "The Anthropic API key in Settings was rejected. A parent can check it in Settings → AI coach.",
    offline: "Couldn't reach the AI coach. Check your internet connection.",
  },
});

interface Backend {
  sqlite: Database;
  api: ReturnType<typeof apiRouter>;
}

let backend: Promise<Backend> | null = null;

function start(): Promise<Backend> {
  backend ??= (async () => {
    const [SQL, bytes] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), loadDatabaseFile()]);
    const sqlite = new SQL.Database(bytes ?? undefined);
    const db = wrapSqlJs(sqlite);
    initSchema(db);
    // Save right away if the app goes to the background with a save pending.
    if (Capacitor.isNativePlatform()) void App.addListener("pause", () => void flush());
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void flush());
    return { sqlite, api: apiRouter(db) };
  })();
  return backend;
}

// ---------- Saving ----------

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> = Promise.resolve();

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  // A short delay batches the writes of one action into one save.
  saveTimer = setTimeout(() => void flush(), 50);
}

/** Write the database to storage now if there are unsaved changes. */
export function flush(): Promise<void> {
  if (!saveTimer || !backend) return saving;
  clearTimeout(saveTimer);
  saveTimer = null;
  saving = saving.then(async () => {
    const { sqlite } = await backend!;
    const bytes = sqlite.export();
    // export() closes and reopens the database, which resets this setting.
    sqlite.exec("PRAGMA foreign_keys = ON");
    await saveDatabaseFile(bytes).catch((err) => console.error("Couldn't save data", err));
  });
  return saving;
}

// ---------- Requests ----------

const encoder = new TextEncoder();
const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Answer `fetch("/api/...", init)` in-process. */
export async function localFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const { api } = await start();
  const u = new URL(url, "http://local");
  const path = u.pathname.replace(/^\/api/, "") || "/";
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  let body: unknown = {};
  if (typeof init.body === "string") {
    try {
      body = JSON.parse(init.body);
    } catch {
      return jsonResponse(400, { error: "Malformed JSON" });
    }
  }

  return new Promise<Response>((resolve) => {
    let status = 200;
    let finished = false;
    let stream: ReadableStreamDefaultController<Uint8Array> | null = null;
    const closeListeners: (() => void)[] = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      if (method !== "GET") scheduleSave();
    };

    const req: Req = {
      method,
      body,
      query: Object.fromEntries(u.searchParams),
      params: {},
      ip: "local",
      cookies: {},
      get: (name) => headers.get(name) ?? undefined,
    };

    const res: Res = {
      status(code) {
        status = code;
        return res;
      },
      json(data) {
        resolve(jsonResponse(status, data));
        finish();
      },
      cookie: () => undefined,
      clearCookie: () => undefined,
      // Streaming (Server-Sent Events from the coach chat).
      writeHead(code, h) {
        status = code;
        resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start: (c) => void (stream = c),
              cancel: () => closeListeners.forEach((l) => l()),
            }),
            { status, headers: h },
          ),
        );
      },
      write(chunk) {
        stream?.enqueue(encoder.encode(chunk));
        return true;
      },
      end() {
        finish();
        try {
          stream?.close();
        } catch {
          // Already cancelled by the reader.
        }
        closeListeners.forEach((l) => l());
      },
      on(_event, listener) {
        closeListeners.push(listener);
      },
      get writableFinished() {
        return finished;
      },
      get headersSent() {
        return finished || stream !== null;
      },
    };

    // Stopping a request (e.g. leaving the chat mid-answer) closes it like a dropped connection.
    init.signal?.addEventListener("abort", () => closeListeners.forEach((l) => l()));

    api.dispatch(req, res, path, (err) => {
      if (err) console.error(err);
      if (!res.headersSent) res.status(err ? 500 : 404).json({ error: err ? "Something went wrong." : "Not found" });
    });
  });
}
