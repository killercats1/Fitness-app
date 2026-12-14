# FitForge

A full-stack fitness app with secure sign-in, two goal modes, and an AI coach powered by Claude.

- **🥗 Food mode** helps you lose weight mainly through diet. You get a safe daily calorie target, macro tracking, a food log, AI nutrition estimates and AI meal plans.
- **💪 Workout mode** helps you train. You get ready-made routines, a live workout tracker with sets and a timer, workout history, an exercise library and AI training plans.
- **✦ AI Coach ("Forge")** is a streaming chat that knows your profile, targets and today's logs. It can also generate 7-day meal and workout plans and turn "2 eggs and toast" into food-log entries.

You can switch modes at any time from the toggle in the header. The dashboard, navigation, accent color and coach suggestions all change to match.

## Features

| Area | What's included |
|---|---|
| Accounts | Email and password sign-up and sign-in, httpOnly session cookies, change password (signs out other devices), delete account, rate-limited sign-in |
| Onboarding | Mode choice, metric or imperial units, body stats, goal weight and pace, activity level, training experience and equipment, diet preference and allergies |
| Targets | Mifflin-St Jeor BMR and TDEE, a deficit or surplus based on your goal and mode, protein, carb and fat targets, BMI, and an estimate of weeks to goal |
| Food log | Per-meal log with date navigation, AI "describe it" estimates, a built-in database of common foods with servings, recent foods, manual entry, and a water tracker |
| Workouts | 8 routines for home, dumbbells or gym, a live session with set check-off and a timer, manual logging, history, calories burned (MET-based), and a 30-exercise library with form cues |
| Progress | Weigh-ins (these update your targets automatically), a weight trend chart with a goal line, goal progress, and a workout-consistency chart for the last 8 weeks |
| AI plans | Structured 7-day meal plans (with a grocery list) and workout plans (start any day as a live session), all saved to your account |

### Safety guardrails

- Calorie targets never go below 1,200 kcal (women) or 1,500 kcal (men).
- The weekly loss pace is capped at about 1% of bodyweight, and at 0.5 kg/week in Workout mode.
- No deficit is set if BMI is already under 18.5.
- The coach's system prompt forbids crash diets and handles signs of disordered eating carefully. It also points users to professionals for medical issues.

## Tech stack

- **Backend:** Node.js 22 with Express and TypeScript, SQLite through the built-in `node:sqlite` (no native dependencies), Zod validation, and scrypt password hashing
- **Frontend:** React 19, React Router and Vite, with hand-written CSS (light and dark themes, mobile bottom nav)
- **AI:** the Anthropic TypeScript SDK (`@anthropic-ai/sdk`) with model `claude-opus-5-5`, streaming chat over Server-Sent Events, structured outputs (Zod schemas) for plans and nutrition estimates, and a server-side refusal fallback

## Getting started

Requirements: **Node.js 22.13 or newer**.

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

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | Credentials for the AI coach |
| `COACH_MODEL` | `claude-opus-5-5` | Claude model used by the coach |
| `PORT` | `3001` | HTTP port |
| `DATABASE_PATH` | `data/fitforge.db` | SQLite database file |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | API (watch mode) and Vite dev server with `/api` proxy |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm test` | Vitest suite (fitness math and API integration tests with a fake coach) |
| `npm run typecheck` | Type-check client and server |

## Project layout

```
server/
  index.ts          entry point (loads .env, opens DB, serves API + built client)
  app.ts            Express app factory (security headers, routes, SPA fallback)
  db.ts             SQLite schema
  auth.ts           password hashing, sessions, auth middleware, rate limiter
  fitness.ts        BMR/TDEE/macros/BMI/calories-burned math
  catalog.ts        exercise library, common foods, workout templates
  coach.ts          Claude integration: chat streaming, plans, nutrition estimates
  profile.ts        profile storage + the context summary given to the coach
  routes/           auth, data (profile/food/water/weight/workouts/dashboard/plans), coach
client/src/
  pages/            Auth, Onboarding, Dashboard, Food, Workouts, Coach, Plans, Progress, Settings
  components/       Layout, ModeToggle, ProfileForm, Ring, MacroBars, WeightChart, Water, Markdown
```

## Disclaimer

FitForge gives general fitness and nutrition information, not medical advice. Check with a healthcare professional before making big changes to your diet or exercise, especially if you have a medical condition.
