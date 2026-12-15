# FitForge

A fitness app with secure sign-in, two goal modes, and an AI coach powered by Claude. It runs as a self-contained Android app (APK) that needs no server, and also as a web app served by its own Node server.

- **🥗 Food mode** helps you lose weight mainly through diet. You get a safe daily calorie target, macro tracking, a food log, AI nutrition estimates and AI meal plans.
- **💪 Workout mode** helps you train. You get ready-made routines, a live workout tracker with sets and a timer, workout history, an exercise library and AI training plans.
- **✦ AI Coach ("Forge")** is a streaming chat that knows your profile, targets and today's logs. It can also generate 7-day meal and workout plans and turn "2 eggs and toast" into food-log entries.

You can switch modes at any time from the toggle in the header. The dashboard, navigation, accent color and coach suggestions all change to match.

## Features

| Area | What's included |
|---|---|
| Accounts | Email and password sign-up and sign-in, fingerprint sign-in in the Android app, httpOnly session cookies, change password (signs out other devices), delete account, rate-limited sign-in |
| Onboarding | Mode choice, metric or imperial units, body stats, goal weight and pace, activity level, training experience and equipment, diet preference and allergies |
| Targets | Mifflin-St Jeor BMR and TDEE, a deficit or surplus based on your goal and mode, protein, carb and fat targets, BMI, and an estimate of weeks to goal |
| Food log | Per-meal log with date navigation, AI "describe it" estimates, a built-in database of common foods with servings, recent foods, manual entry, and a water tracker |
| Workouts | 8 routines for home, dumbbells or gym, a live session with set check-off and a timer, manual logging, history, calories burned (MET-based), and a 30-exercise library with form cues |
| Progress | Weigh-ins (these update your targets automatically), a weight trend chart with a goal line, goal progress, and a workout-consistency chart for the last 8 weeks |
| AI recommendations | Tell the coach what you normally eat, and it recommends foods: easy swaps for things you already eat, and a full recommended day you can log in one tap. Tell it what you normally lift (weight, sets, reps, how it felt), and it recommends next session's weights, sets and reps, plus exercises to fill gaps. Then start that session directly. Both can be filled in from your own logs, and the latest recommendations are saved |
| AI plans | Structured 7-day meal plans (with a grocery list) and workout plans (start any day as a live session), all saved to your account |

### Built for teens (13–17)

FitForge is for ages 13 and up, and anyone under 18 gets teen rules:

- **No dieting by default.** A teen's target is their energy needs from the Institute of Medicine equations for ages 9–18, which include energy for growth. Workout mode can add a small 250 kcal surplus for building muscle.
- **Parent-approved weight loss.** A parent or guardian can turn on a gentle weight-loss plan in the profile (during setup or in Settings), with tighter limits than adults get:
  - at most about 1 lb (0.45 kg) a week, and no more than 1% of bodyweight;
  - never below the Dietary Guidelines' estimate for a *sedentary* teen of the same age and sex (girls 1,600–1,800 kcal, boys 2,000–2,400 kcal);
  - no deficit if the teen is already light for their height.
  If their needs are already near that floor, calories stay steady and the app suggests being more active instead.
- **No weight-chasing unless a plan is on.** Teens never see adult BMI categories, since doctors use age-and-sex percentiles for them. Without a parent-approved plan there is also no "lost so far", "to goal" or goal line, and no red "over" when they eat above target.
- **Teen-safe coaching.** The AI coach follows extra rules for teens:
  - It focuses on habits, and only uses a deficit when a parent has approved one (never below the target, no skipped meals, fasting or faster loss).
  - Its strength advice is form first, 8–15 reps, small increases and no max-out singles.
  - It recommends no supplements.
  - It reminds them to get 8–10 hours of sleep.
  - It talks about what their body can do rather than how it looks.
  - If they mention eating-disorder warning signs, it points them to a parent, counselor or doctor.
- These choices follow pediatric guidance. The American Academy of Pediatrics discourages unsupervised dieting and weight talk for teens, while supporting gradual, supervised weight loss for those who need it.

### Safety guardrails

- Adults: calorie targets never go below 1,200 kcal (women) or 1,500 kcal (men).
- The weekly loss pace is capped at about 1% of bodyweight, and at 0.5 kg/week in Workout mode.
- No deficit is set if BMI is already under 18.5.
- The coach's system prompt forbids crash diets and handles signs of disordered eating carefully. It also points users to professionals for medical issues.

## Tech stack

- **Backend:** TypeScript routes with Zod validation and PBKDF2 password hashing (Web Crypto). The same code runs in two places: on a Node.js 22 + Express server with SQLite through `node:sqlite`, and inside the Android app with SQLite compiled to WebAssembly (`sql.js`)
- **Frontend:** React 19, React Router and Vite, with hand-written CSS (light and dark themes, mobile bottom nav)
- **AI:** the Anthropic TypeScript SDK (`@anthropic-ai/sdk`) with model `claude-opus-5-5` (or `claude-haiku-5-5`, the cheapest, chosen in the app's Settings), streaming chat, structured outputs (Zod schemas) for plans and nutrition estimates, and a server-side refusal fallback where the model supports it

## Getting started

**Just want the app?** Install the APK from the [latest release](../../releases/latest) and see [Android app](#android-app-apk). Nothing below is needed.

To develop, or to run the web version: requirements: **Node.js 22.13 or newer**.

```bash
npm install
cp .env.example .env      # then add your ANTHROPIC_API_KEY
npm run dev               # API on :3001, web app on http://localhost:5173
```

The AI coach needs Anthropic credentials. Locally, you can sign in with `ant auth login` instead of using a key, or you can set `ANTHROPIC_API_KEY` in `.env`. Everything else works without credentials. If none are set, the coach shows a friendly "not configured" message.

### Production

```bash
npm run build             # builds the client to dist/client and the server to dist/server
npm start                 # serves the API and the built app on PORT (default 3001)
```

Run it behind HTTPS in production, because session cookies are marked `Secure` when `NODE_ENV=production`. For a quick local test of the production build over plain HTTP, set `INSECURE_COOKIES=1`.

### Automatic updates

Nothing needs to be merged or pulled by hand:

- **Merging.** Pull requests from Claude's `claude/...` branches are merged into `main` by the `CI` workflow once typecheck, tests and build pass. Pull requests from other branches still get the checks but are not merged automatically.
- **Phone.** When the app changes, the `Android APK` workflow publishes a new APK as the latest [GitHub Release](../../releases/latest). The app checks on launch and shows an **Update** button. Tap it, then open the downloaded file to install over the current app (Android always asks you to confirm an install from outside the Play Store). The newest APK is always at `releases/latest/download/FitForge.apk`.
- **Server (web version only).** The Android app doesn't need a server. If you run the web version, start it with `npm run serve:auto` (on the `main` branch) instead of `npm start`. Every 5 minutes it pulls `main`; when there is something new, it runs `npm ci` if dependencies changed, then rebuilds and restarts. Set `UPDATE_INTERVAL_MINUTES` to change how often it checks.

## Android app (APK)

The `android/` folder is a [Capacitor](https://capacitorjs.com) project. The app is **self-contained**: there's no server to run or pay for, and it works anywhere with an internet connection for the AI coach.

- **Your data stays on the phone.** The same backend code the server runs is built into the app and stores everything in a SQLite database file in the app's private storage. App updates keep it. Uninstalling the app or resetting the phone deletes it.
- **The AI coach calls Anthropic directly.** A parent enters an Anthropic API key once in **Settings → AI coach**. The app checks the key (with a free request), then stores it encrypted with a key from the Android Keystore, and sends it only to Anthropic. There's no subscription: Anthropic bills for what the coach uses. Set a monthly spend limit in the [Anthropic Console](https://console.anthropic.com) to cap the cost.
- **Pick the cost.** Settings → AI coach → *Answer quality*: **Best answers** (Claude Opus 5.5, roughly 1–3¢ per chat message and 5–15¢ per plan or recommendation) or **Cheapest** (Claude Haiku 5.5, 40× cheaper). Each account is also limited to 40 coach requests an hour.

To install: download `FitForge.apk` from the [latest release](../../releases/latest) on the phone, open it, and allow "Install unknown apps" when Android asks.

To run the phone version in a desktop browser (development), build with `VITE_LOCAL_MODE=1`: `VITE_LOCAL_MODE=1 npx vite build && npx vite preview`.

### Fingerprint sign-in

After you sign in with your password, the app offers **fingerprint sign-in**. You can also turn it on later in **Settings → Fingerprint sign-in**.

- **Turning it on:** after you confirm your password, the app creates a separate long-lived *device key*. The phone saves it in Android's hardware-backed Keystore, and it unlocks only after a successful fingerprint check. Your password is never stored on the phone.
- **Signing in:** the sign-in screen opens the fingerprint prompt automatically. The unlocked device key is exchanged for a new session. Signing out keeps fingerprint sign-in available.
- **Built-in safety:**
  - Adding a new fingerprint to the phone invalidates the key.
  - Changing your password turns off fingerprint sign-in on every device.
  - Device keys expire after 180 days without use.
- **Removing a device:** **Settings** lists every device that can sign in with a fingerprint, on the web too, so you can remove a lost phone.

This uses [`@capgo/capacitor-native-biometric`](https://github.com/Cap-go/capacitor-native-biometric).

The app signs in to its built-in backend with a token stored on the device instead of a cookie. It supports the Android back button and edge-to-edge screens, and it uses the FitForge icon and splash screen.

### Building the APK yourself

You need the Android SDK (platform 36) and JDK 21. Android Studio installs both.

```bash
export ANDROID_HOME=~/Android/Sdk      # wherever your SDK lives
npm run android:apk                     # → android/app/build/outputs/apk/debug/app-debug.apk
```

You can also open the project in Android Studio with `npx cap open android`.

**GitHub Actions:** the `Android APK` workflow (`.github/workflows/android.yml`) builds the APK and publishes it as the latest GitHub Release, keeping the five newest builds. It runs on pushes to `main` that touch the app, after automatic merges, or manually from the Actions tab.

Every build, local and CI, is signed with `android/app/fitforge-debug.keystore`, so new APKs install over the old app. Keep that file: an APK signed with a different key has to be uninstalled first, which deletes the app's local data. The key is in the public repository, so treat these builds as personal builds, not as trusted releases.

The workflow builds a *debug* APK, which is fine for installing on your own devices. To publish on Google Play, create a release keystore and run `./gradlew bundleRelease`. See [Capacitor's Android deployment guide](https://capacitorjs.com/docs/android/deploying-to-google-play).

### Environment variables (server)

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | Credentials for the AI coach |
| `COACH_MODEL` | `claude-opus-5-5` | Claude model used by the coach |
| `PORT` | `3001` | HTTP port |
| `DATABASE_PATH` | `data/fitforge.db` | SQLite database file |
| `CORS_ORIGINS` | – | Extra comma-separated origins allowed to call the API |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | API (watch mode) and Vite dev server with `/api` proxy |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run serve:auto` | Run the production build and keep it updated from GitHub (pull, rebuild, restart) |
| `npm test` | Vitest suite (fitness math, and API integration tests with a fake coach against both node:sqlite and sql.js) |
| `npm run typecheck` | Type-check client and server |
| `npm run android:sync` | Build the UI and copy it into the Android project |
| `npm run android:apk` | Build the Android debug APK |

## Project layout

```
server/             backend; everything except index.ts, app.ts and db.ts also runs inside the Android app
  index.ts          entry point (loads .env, opens DB, serves API + built client)
  app.ts            Express app factory (security headers, routes, SPA fallback)
  db.ts             opens the SQLite file with node:sqlite
  sql.ts            schema and the small database interface the routes use
  sqljs.ts          that interface over sql.js (SQLite in WebAssembly) for the phone
  router.ts         tiny router that works as Express middleware and in-process
  api.ts            all /api routes in one router
  crypto.ts         PBKDF2 passwords and tokens with Web Crypto
  auth.ts           sessions, auth middleware, rate limiter
  fitness.ts        BMR/TDEE/macros/BMI/calories-burned math
  catalog.ts        exercise library, common foods, workout templates
  coach.ts          Claude integration: chat streaming, plans, nutrition estimates, recommendations
  profile.ts        profile storage + the context summary given to the coach
  routes/           auth, data (profile/food/water/weight/workouts/dashboard/plans), coach
client/src/
  local/            the phone's backend: runs the API in-process, saves the database, AI key and model settings
  pages/            Auth, Onboarding, Dashboard, Food, Workouts, Coach, Plans, Progress, Settings
  components/       Layout, ModeToggle, ProfileForm, Ring, MacroBars, WeightChart, Water, Markdown
```

## Disclaimer

FitForge gives general fitness and nutrition information, not medical advice. Check with a healthcare professional before making big changes to your diet or exercise, especially if you have a medical condition.
