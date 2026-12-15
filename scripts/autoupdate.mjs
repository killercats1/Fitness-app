#!/usr/bin/env node
// Runs the FitForge server and keeps it up to date with GitHub: every few minutes it checks
// origin/main, and when there is something new it pulls, reinstalls/rebuilds and restarts the server.
// Usage: npm run serve:auto        (UPDATE_INTERVAL_MINUTES=5 by default)
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const intervalMs = Number(process.env.UPDATE_INTERVAL_MINUTES || 5) * 60_000;
const isWindows = process.platform === "win32";

const log = (msg) => console.log(`[autoupdate ${new Date().toLocaleTimeString()}] ${msg}`);
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: root, encoding: "utf8", shell: isWindows, stdio: ["ignore", "pipe", "inherit"] }).trim();
const npm = (...args) => execFileSync("npm", args, { cwd: root, stdio: "inherit", shell: isWindows });

function checkBranch() {
  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== "main") {
    console.error(`This checkout is on "${branch}". Run "git checkout main" first, then start this again.`);
    process.exit(1);
  }
}

/** Pulls origin/main. Returns true when new code arrived (and was built). */
function update({ force = false } = {}) {
  try {
    run("git", ["fetch", "--quiet", "origin", "main"]);
  } catch {
    log("Could not reach GitHub; will try again later.");
    return false;
  }
  const before = run("git", ["rev-parse", "HEAD"]);
  const remote = run("git", ["rev-parse", "origin/main"]);
  if (before === remote && !force) return false;
  if (before !== remote) {
    try {
      run("git", ["merge", "--ff-only", "origin/main"]);
    } catch {
      log('Could not fast-forward (local edits or commits?). Fix with "git status", then it resumes.');
      return false;
    }
    const changed = run("git", ["diff", "--name-only", before, "HEAD"]).split("\n");
    log(`Pulled ${run("git", ["log", "--oneline", `${before}..HEAD`]).split("\n").length} new commit(s).`);
    if (changed.some((f) => f === "package.json" || f === "package-lock.json")) {
      log("Dependencies changed; running npm ci…");
      npm("ci");
    }
  }
  log("Building…");
  npm("run", "build");
  return true;
}

let server = null;
let stopping = false;

function startServer() {
  server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "dist/server/index.js"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "production" },
  });
  server.on("exit", (code, signal) => {
    server = null;
    if (stopping) return;
    log(`Server stopped (${signal ?? `exit ${code}`}); restarting in 5 seconds.`);
    setTimeout(startServer, 5000);
  });
}

function restartServer() {
  if (!server) return startServer();
  stopping = true;
  server.once("exit", () => {
    stopping = false;
    startServer();
  });
  server.kill("SIGTERM");
}

checkBranch();
try {
  update({ force: true }); // always build once at start so dist/ matches the code
} catch (err) {
  log(`Build failed: ${err.message}. Starting whatever was built last.`);
}
startServer();
log(`Watching origin/main every ${intervalMs / 60_000} minute(s).`);

setInterval(() => {
  try {
    if (update()) {
      log("Restarting the server with the new version.");
      restartServer();
    }
  } catch (err) {
    log(`Update failed: ${err.message}. The server keeps running; retrying next time.`);
  }
}, intervalMs);

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    stopping = true;
    server?.kill("SIGTERM");
    process.exit(0);
  });
}
