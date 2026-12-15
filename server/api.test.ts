import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import initSqlJs from "sql.js";
import { openDatabase } from "./db.js";
import { initSchema, type DB } from "./sql.js";
import { wrapSqlJs } from "./sqljs.js";
import { createApp } from "./app.js";
import type { CoachImpl } from "./routes/coach.js";

const fakeCoach: CoachImpl = {
  async streamChat(ctx, history, onText) {
    onText("Hello ");
    onText(ctx.name);
    return `Hello ${ctx.name} (${history.length})`;
  },
  async generatePlan(_ctx, kind) {
    return { title: `Test ${kind} plan`, summary: "s", days: [], tips: [] } as never;
  },
  async estimateNutrition() {
    return { items: [{ name: "Egg", calories: 72, protein_g: 6, carbs_g: 0, fat_g: 5 }], note: "" };
  },
  async recommendFood(_ctx, description) {
    return {
      summary: `About: ${description}`,
      usual_day: { calories: 2400, protein_g: 70, carbs_g: 300, fat_g: 90 },
      swaps: [{ instead_of: "Soda", try_this: "Sparkling water", calories_saved: 140, why: "Liquid sugar" }],
      recommended_day: [{ meal: "breakfast", name: "Greek yogurt", why: "Protein", calories: 200, protein_g: 20, carbs_g: 15, fat_g: 5 }],
      tips: [],
    };
  },
  async recommendLifts(_ctx, lifts) {
    return {
      summary: "s",
      exercises: lifts.map((l) => ({ ...l, change: "increase" as const, weight: l.weight + 5, rest_sec: 90, why: "w" })),
      tips: [],
    };
  },
};

const profile = {
  sex: "female", age: 28, height_cm: 165, weight_kg: 72, goal_weight_kg: 63,
  activity_level: "light", mode: "food", weekly_rate_kg: 0.5, date: "2026-12-14",
};

// The server stores data with node:sqlite and the phone app with sql.js:
// run every API test against both.
const SQL = await initSqlJs();
const backends: Record<string, () => DB> = {
  "node:sqlite": () => openDatabase(":memory:"),
  "sql.js (phone)": () => {
    const db = wrapSqlJs(new SQL.Database());
    initSchema(db);
    return db;
  },
};

describe.each(Object.keys(backends))("%s", (backend) => {
  const newDb = backends[backend];

  let agent: ReturnType<typeof request.agent>;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    app = createApp({ db: newDb(), coach: fakeCoach });
    agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ name: "Sam", email: "Sam@Example.com", password: "password123" }).expect(201);
  });

  describe("auth", () => {
    it("rejects unauthenticated access", async () => {
      await request(app).get("/api/dashboard").expect(401);
    });

    it("sets an httpOnly session cookie and returns the user", async () => {
      const res = await request(app).post("/api/auth/signin").send({ email: "sam@example.com", password: "password123" }).expect(200);
      expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/);
      expect(res.body.user.email).toBe("sam@example.com");
      expect(res.body.hasProfile).toBe(false);
    });

    it("rejects wrong passwords and duplicate emails", async () => {
      await request(app).post("/api/auth/signin").send({ email: "sam@example.com", password: "nope-nope" }).expect(401);
      await request(app).post("/api/auth/signup").send({ name: "X", email: "sam@example.com", password: "password123" }).expect(409);
      await request(app).post("/api/auth/signup").send({ name: "X", email: "x@example.com", password: "short" }).expect(400);
    });

    it("signs out", async () => {
      await agent.post("/api/auth/signout").expect(200);
      await agent.get("/api/auth/me").expect(401);
    });
  });

  describe("mobile app auth", () => {
    it("issues a bearer token to the app and accepts it", async () => {
      const res = await request(app)
        .post("/api/auth/signin")
        .set("X-Client", "mobile")
        .set("Origin", "http://localhost")
        .send({ email: "sam@example.com", password: "password123" })
        .expect(200);
      expect(res.headers["access-control-allow-origin"]).toBe("http://localhost");
      expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
      const token = res.body.token as string;
      expect(token).toBeTruthy();
      const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`).expect(200);
      expect(me.body.user.name).toBe("Sam");
      await request(app).post("/api/auth/signout").set("Authorization", `Bearer ${token}`).expect(200);
      await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
    });

    it("does not expose tokens to web clients or unknown origins", async () => {
      const res = await request(app).post("/api/auth/signin").set("Origin", "https://evil.example").send({ email: "sam@example.com", password: "password123" });
      expect(res.body.token).toBeUndefined();
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("answers CORS preflight for the app", async () => {
      const res = await request(app).options("/api/food").set("Origin", "http://localhost").set("Access-Control-Request-Method", "POST").expect(204);
      expect(res.headers["access-control-allow-headers"]).toMatch(/Authorization/);
    });
  });

  describe("fingerprint sign-in", () => {
    const mobileSignin = async () =>
      (await request(app).post("/api/auth/signin").set("X-Client", "mobile").send({ email: "sam@example.com", password: "password123" })).body.token as string;

    it("enrolls a device and signs in with its credential after sign-out", async () => {
      const token = await mobileSignin();
      const auth = { Authorization: `Bearer ${token}`, "X-Client": "mobile" };
      await request(app).post("/api/auth/devices").set(auth).send({ password: "wrong-password" }).expect(401);
      const enrolled = await request(app).post("/api/auth/devices").set(auth).send({ password: "password123", label: "Pixel 9" }).expect(201);
      const { id, deviceToken } = enrolled.body;
      expect(deviceToken).toBeTruthy();

      await request(app).post("/api/auth/signout").set(auth).expect(200);
      const res = await request(app).post("/api/auth/device-signin").set("X-Client", "mobile").send({ deviceToken }).expect(200);
      expect(res.body.user.email).toBe("sam@example.com");
      await request(app).get("/api/auth/me").set("Authorization", `Bearer ${res.body.token}`).expect(200);

      const list = await request(app).get("/api/auth/devices").set("Authorization", `Bearer ${res.body.token}`);
      expect(list.body).toHaveLength(1);
      expect(list.body[0].label).toBe("Pixel 9");
      expect(list.body[0].last_used_at).toBeTruthy();
      expect(JSON.stringify(list.body)).not.toContain(deviceToken);

      await request(app).delete(`/api/auth/devices/${id}`).set("Authorization", `Bearer ${res.body.token}`).expect(200);
      await request(app).post("/api/auth/device-signin").send({ deviceToken }).expect(401);
    });

    it("rejects unknown credentials and revokes all devices on password change", async () => {
      await request(app).post("/api/auth/device-signin").send({ deviceToken: "x".repeat(43) }).expect(401);
      const token = await mobileSignin();
      const auth = { Authorization: `Bearer ${token}`, "X-Client": "mobile" };
      const { deviceToken } = (await request(app).post("/api/auth/devices").set(auth).send({ password: "password123" })).body;
      await request(app).post("/api/auth/change-password").set(auth).send({ current: "password123", next: "newpassword456" }).expect(200);
      await request(app).post("/api/auth/device-signin").send({ deviceToken }).expect(401);
    });

    it("does not let users remove other users' devices", async () => {
      const token = await mobileSignin();
      const { id } = (await request(app).post("/api/auth/devices").set("Authorization", `Bearer ${token}`).send({ password: "password123" })).body;
      const other = request.agent(app);
      await other.post("/api/auth/signup").send({ name: "Other", email: "o2@example.com", password: "password123" });
      await other.delete(`/api/auth/devices/${id}`).expect(404);
    });
  });

  describe("profile, logs and dashboard", () => {
    it("creates a profile with targets and an initial weigh-in", async () => {
      const res = await agent.put("/api/profile").send(profile).expect(200);
      expect(res.body.targets.goal).toBe("lose");
      expect(res.body.targets.calories).toBeGreaterThanOrEqual(1200);
      const weights = await agent.get("/api/weight").expect(200);
      expect(weights.body).toHaveLength(1);
    });

    it("logs food, water and workouts and summarises them", async () => {
      await agent.put("/api/profile").send(profile);
      await agent.post("/api/food").send([
        { date: "2026-12-14", meal: "breakfast", name: "Oats", calories: 300, protein_g: 10 },
        { date: "2026-12-14", meal: "lunch", name: "Salad", calories: 450, protein_g: 30 },
      ]).expect(201);
      await agent.put("/api/water").send({ date: "2026-12-14", ml: 750 }).expect(200);
      const w = await agent.post("/api/workouts").send({
        date: "2026-12-13", name: "Walk", duration_min: 60, intensity: "light",
        exercises: [{ name: "Brisk Walk", sets: 1, reps: 60 }],
      }).expect(201);
      expect(w.body.calories_burned).toBe(Math.round(4.3 * 72));

      const d = await agent.get("/api/dashboard?date=2026-12-14").expect(200);
      expect(d.body.totals.calories).toBe(750);
      expect(d.body.water_ml).toBe(750);
      expect(d.body.week.sessions).toBe(1);
      expect(d.body.streak).toBe(2);
    });

    it("switches mode", async () => {
      await agent.put("/api/profile").send(profile);
      const res = await agent.patch("/api/profile/mode").send({ mode: "workout" }).expect(200);
      expect(res.body.profile.mode).toBe("workout");
    });

    it("updates profile weight from the latest weigh-in", async () => {
      await agent.put("/api/profile").send(profile);
      await agent.post("/api/weight").send({ date: "2026-12-20", weight_kg: 70 }).expect(201);
      const res = await agent.get("/api/profile");
      expect(res.body.profile.weight_kg).toBe(70);
    });

    it("isolates data between users", async () => {
      await agent.post("/api/food").send({ date: "2026-12-14", meal: "snack", name: "Apple", calories: 95 });
      const other = request.agent(app);
      await other.post("/api/auth/signup").send({ name: "Other", email: "o@example.com", password: "password123" });
      const res = await other.get("/api/food?date=2026-12-14");
      expect(res.body.entries).toHaveLength(0);
      const mine = await agent.get("/api/food?date=2026-12-14");
      await other.delete(`/api/food/${mine.body.entries[0].id}`).expect(404);
    });
  });

  describe("coach", () => {
    it("streams chat over SSE and stores history", async () => {
      await agent.put("/api/profile").send(profile);
      const res = await agent.post("/api/coach/chat").send({ message: "Hi coach" }).expect(200);
      expect(res.headers["content-type"]).toMatch(/text\/event-stream/);
      expect(res.text).toContain('event: delta\ndata: {"text":"Hello "}');
      expect(res.text).toContain("event: done");
      const hist = await agent.get("/api/coach/chat");
      expect(hist.body.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    });

    it("saves generated plans", async () => {
      const res = await agent.post("/api/coach/plan").send({ kind: "meal" }).expect(201);
      expect(res.body.title).toBe("Test meal plan");
      const plans = await agent.get("/api/plans");
      expect(plans.body).toHaveLength(1);
    });

    it("estimates nutrition", async () => {
      const res = await agent.post("/api/coach/estimate").send({ description: "an egg" }).expect(200);
      expect(res.body.items[0].calories).toBe(72);
    });

    it("recommends foods from what the user normally eats and remembers the latest", async () => {
      await agent.put("/api/profile").send(profile);
      await agent.post("/api/coach/recommend/food").send({ description: "" }).expect(400);
      const res = await agent.post("/api/coach/recommend/food").send({ description: "Cereal, sandwich, pizza, soda" }).expect(200);
      expect(res.body.swaps[0].try_this).toBe("Sparkling water");
      const latest = await agent.get("/api/coach/recommend").expect(200);
      expect(latest.body.food.input.description).toBe("Cereal, sandwich, pizza, soda");
      expect(latest.body.food.result.usual_day.calories).toBe(2400);
      expect(latest.body.lifts).toBeNull();
    });

    it("recommends weights from what the user normally lifts", async () => {
      await agent.put("/api/profile").send(profile);
      await agent.post("/api/coach/recommend/lifts").send({ lifts: [] }).expect(400);
      const res = await agent
        .post("/api/coach/recommend/lifts")
        .send({ lifts: [{ name: "Bench Press", weight: 135, sets: 3, reps: 8 }], unit: "lb", notes: "felt easy" })
        .expect(200);
      expect(res.body.exercises[0]).toMatchObject({ name: "Bench Press", weight: 140, change: "increase" });
      expect(res.body.unit).toBe("lb");
      const latest = await agent.get("/api/coach/recommend").expect(200);
      expect(latest.body.lifts.input).toMatchObject({ unit: "lb", notes: "felt easy" });
    });

    it("prefills recommendations from the user's own logs", async () => {
      await agent.put("/api/profile").send(profile);
      await agent.post("/api/food").send([
        { date: "2026-12-13", meal: "breakfast", name: "Oats", calories: 300 },
        { date: "2026-12-14", meal: "breakfast", name: "Oats", calories: 300 },
        { date: "2026-12-14", meal: "dinner", name: "Pizza", calories: 800 },
        { date: "2026-10-01", meal: "lunch", name: "Too old", calories: 100 },
      ]).expect(201);
      const food = await agent.get("/api/coach/recommend/prefill?kind=food&date=2026-12-14").expect(200);
      expect(food.body.description).toBe("Breakfast: Oats (2×)\nDinner: Pizza");
      expect(food.body.days).toBe(2);

      await agent.post("/api/workouts").send({
        date: "2026-12-10", name: "Push", duration_min: 45,
        exercises: [{ name: "Bench Press", sets: 3, reps: 8, weight_kg: 55 }],
      }).expect(201);
      await agent.post("/api/workouts").send({
        date: "2026-12-12", name: "Push", duration_min: 45,
        exercises: [{ name: "Bench Press", sets: 3, reps: 8, weight_kg: 60 }, { name: "Push-up", sets: 3, reps: 12 }],
      }).expect(201);
      const lifts = await agent.get("/api/coach/recommend/prefill?kind=lifts").expect(200);
      expect(lifts.body.lifts).toEqual([
        { name: "Bench Press", weight_kg: 60, sets: 3, reps: 8 },
        { name: "Push-up", weight_kg: 0, sets: 3, reps: 12 },
      ]);
      await agent.get("/api/coach/recommend/prefill?kind=nope").expect(400);
    });

    it("applies the teen rules for users under 18", async () => {
      let seen: { teen?: boolean; profileSummary: string } | undefined;
      const spyApp = createApp({
        db: newDb(),
        coach: { ...fakeCoach, recommendFood: async (ctx, d) => { seen = ctx; return fakeCoach.recommendFood(ctx, d); } },
      });
      const a = request.agent(spyApp);
      await a.post("/api/auth/signup").send({ name: "Teen", email: "teen@example.com", password: "password123" }).expect(201);
      const young = await a.put("/api/profile").send({ ...profile, age: 12 }).expect(400);
      expect(young.body.error).toMatch(/13 and up/);
      const res = await a.put("/api/profile").send({ ...profile, age: 15 }).expect(200);
      expect(res.body.targets).toMatchObject({ teen: true, daily_adjustment: 0, goal: "maintain", bmi_category: "" });
      expect(res.body.profile.teen_weight_loss).toBe(false);
      const ok = await a.put("/api/profile").send({ ...profile, age: 15, teen_weight_loss: true }).expect(200);
      expect(ok.body.profile.teen_weight_loss).toBe(true);
      expect(ok.body.targets).toMatchObject({ teen: true, teen_weight_loss: true, goal: "lose" });
      expect(ok.body.targets.daily_adjustment).toBeLessThan(0);
      await a.post("/api/coach/recommend/food").send({ description: "Cereal and pizza" }).expect(200);
      expect(seen?.teen).toBe(true);
      expect(seen?.profileSummary).toContain("Age group: teen");
      expect(seen?.profileSummary).toContain("Parent-approved weight loss: on");
    });

    it("reports coach failures over SSE without keeping the unanswered message", async () => {
      const failing = createApp({
        db: newDb(),
        coach: { ...fakeCoach, streamChat: async () => { throw new Error("boom"); } },
      });
      const a = request.agent(failing);
      await a.post("/api/auth/signup").send({ name: "F", email: "f@example.com", password: "password123" });
      const res = await a.post("/api/coach/chat").send({ message: "hello" }).expect(200);
      expect(res.text).toContain("event: error");
      const hist = await a.get("/api/coach/chat");
      expect(hist.body).toHaveLength(0);
    });
  });
});
