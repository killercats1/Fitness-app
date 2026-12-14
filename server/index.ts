import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./db.js";
import { createApp } from "./app.js";

// Load .env if present (ANTHROPIC_API_KEY, PORT, DATABASE_PATH).
if (fs.existsSync(".env")) process.loadEnvFile(".env");

const here = path.dirname(fileURLToPath(import.meta.url));
const db = openDatabase();
// In production the compiled server lives in dist/server and the client in dist/client.
const app = createApp({ db, staticDir: path.resolve(here, "../client") });

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => {
  console.log(`FitForge API listening on http://localhost:${port}`);
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.log("Note: ANTHROPIC_API_KEY is not set. The AI coach needs it (or an `ant auth login` profile).");
  }
});
