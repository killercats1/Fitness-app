# FitForge: notes for Claude

FitForge is a fitness app: TypeScript backend code (`server/`), a React client (`client/`), an Android app built with Capacitor (`android/`), and an AI coach that uses the Anthropic SDK (`server/coach.ts`). See README.md for details.

The Android app is self-contained and is what the owner's family uses: it runs the backend in-process (`client/src/local/`) on sql.js, and calls Anthropic with a key saved in the app's Settings. The Express server (`server/index.ts`, `app.ts`, `db.ts`) only serves the web version. So code in `server/` other than those three files must also run in a WebView: no Node-only imports (use `crypto.ts`, `env.ts`), and SQL must work on both node:sqlite and sql.js (the API tests run on both). The owner wants costs as low as possible.

## Checks

Run all three before you commit:

```bash
npm run typecheck
npm test
npm run build
```

## Shipping changes (the owner wants this automatic)

The owner does not want to merge or pull anything by hand. When a change is done and the checks pass, ship it without asking:

1. Commit and push to your `claude/...` branch.
2. Open a pull request into `main`, using `gh api` (REST).
3. The CI workflow (`.github/workflows/ci.yml`) re-runs the checks. It merges pull requests from `claude/...` branches into `main` by itself, and starts a new APK build when the app changed. If CI fails, fix the failure and push again.
4. If CI cannot merge it, merge it yourself: `gh api -X PUT repos/{owner}/{repo}/pulls/{n}/merge -f merge_method=merge`. Use a merge commit, not a squash, so the branch stays an ancestor of `main`.

The owner has pre-approved opening and merging pull requests for this repository. Never merge with failing checks, and never force-push `main`.

After a merge, the rest happens without you:

- `android.yml` publishes the APK as the newest GitHub Release, and the Android app offers the update.
- If a computer runs the web version with `npm run serve:auto`, it pulls `main`, rebuilds and restarts. The Android app doesn't need it.

## Android

- `android/app/fitforge-debug.keystore` signs every build, local and CI, so updates install over the old app. Do not replace it: a different key forces an uninstall, which deletes the app's saved data.
- CI sets `APP_BUILD` (the version code) and `VITE_APP_BUILD`/`VITE_UPDATE_REPO`, which the app uses to check for updates (`client/src/updates.ts`).
