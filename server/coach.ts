import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { env } from "./env.js";

/**
 * AI Coach powered by Claude.
 *
 * - Chat: streamed answers about workouts / nutrition, grounded in the user's profile and recent logs.
 * - Plan generation: structured weekly workout or meal plans (validated JSON).
 * - Nutrition estimation: turns "2 eggs and toast" into loggable food entries.
 */

/**
 * Where the coach gets its API key and model. The server uses its environment
 * (ANTHROPIC_API_KEY, COACH_MODEL). The phone app has no server, so it calls the
 * API directly with a key the parent saves in Settings.
 */
export interface CoachConfig {
  /** Returns the API key. Omit to let the SDK find credentials (environment or `ant auth login`). */
  apiKey?: () => Promise<string | null | undefined>;
  /** Returns the model to use. */
  model?: () => Promise<string | null | undefined>;
  /** Running in a WebView (the phone app) rather than Node. */
  browser?: boolean;
  /** Error text when there's no key, when the key is rejected, and when the API can't be reached. */
  messages?: { noKey: string; badKey: string; offline: string };
}

const SERVER_MESSAGES = {
  noKey: "The AI coach isn't configured: set ANTHROPIC_API_KEY on the server.",
  badKey: "The AI coach isn't configured: set ANTHROPIC_API_KEY on the server.",
  offline: "Couldn't reach the AI service. Check the server's network connection.",
};

export const DEFAULT_MODEL = "claude-opus-5-5";

let config: CoachConfig = {};
let client: { key: string | undefined; client: Anthropic } | null = null;

export function configureCoach(c: CoachConfig): void {
  config = c;
  client = null;
}

const messages = () => config.messages ?? SERVER_MESSAGES;

/** The SDK client and model for one request (read each time, so Settings changes apply at once). */
async function setup(): Promise<{ client: Anthropic; model: string }> {
  const model = (await config.model?.()) || env("COACH_MODEL") || DEFAULT_MODEL;
  const key = config.apiKey ? (await config.apiKey())?.trim() || undefined : undefined;
  if (config.apiKey && !key) throw new CoachError(messages().noKey, 503);
  if (!client || client.key !== key) {
    client = {
      key,
      // Without a key option the SDK resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / `ant auth login`.
      client: new Anthropic(key ? { apiKey: key, dangerouslyAllowBrowser: config.browser } : {}),
    };
  }
  return { client: client.client, model };
}

/** Check that an API key works. Listing models is free, so this costs nothing. */
export async function checkApiKey(key: string): Promise<void> {
  try {
    await new Anthropic({ apiKey: key.trim(), dangerouslyAllowBrowser: config.browser }).models.list({ limit: 1 });
  } catch (err) {
    throw toCoachError(err);
  }
}

// Server-side refusal fallback: if a safety classifier declines a request, the API
// retries it on an appropriate fallback model. Not every model offers it.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);
function fallbackFor(model: string): { betas?: string[]; fallbacks?: "default" } {
  return FALLBACK_MODELS.has(model) ? { betas: [FALLBACK_BETA], fallbacks: "default" } : {};
}

export class CoachError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

/** Map SDK errors to user-friendly messages. */
export function toCoachError(err: unknown): CoachError {
  if (err instanceof CoachError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new CoachError(messages().badKey, 503);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new CoachError("The AI coach is busy right now. Please try again in a moment.", 429);
  }
  if (err instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(err.message)) {
      return new CoachError("The Anthropic account behind the AI coach is out of credit. Add credit at console.anthropic.com.", 402);
    }
    return new CoachError("The AI coach couldn't process that request.", 400);
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new CoachError(messages().offline, 502);
  }
  if (err instanceof Anthropic.APIError) {
    return new CoachError(`AI service error (${err.status ?? "unknown"}). Please try again.`, 502);
  }
  // Missing credentials throw a plain Error from the client constructor.
  if (err instanceof Error && /api key|apiKey|authToken|credential/i.test(err.message)) {
    return new CoachError(messages().noKey, 503);
  }
  return new CoachError("Something went wrong with the AI coach.", 500);
}

const COACH_PERSONA = `You are Forge, the AI coach inside the FitForge fitness app. You help people with workouts, training technique, nutrition and sustainable weight management.

The app has two modes:
- Food mode: the user mainly wants to lose weight through diet — calorie deficit, food choices, meal planning, satiety, habits.
- Workout mode: the user mainly wants to train — workout programming, progressive overload, technique, recovery, with nutrition in support.
Lean your answers toward the user's current mode, but answer anything fitness or nutrition related.

How to answer:
- Be specific and practical: give numbers (sets, reps, grams, kcal), concrete meals and exercises the user can do with their equipment and diet preferences.
- Use the user's profile, targets and recent logs given below. Refer to them naturally (e.g. "you have ~600 kcal left today").
- Keep replies focused: short paragraphs or bullet lists, usually under 250 words unless the user asks for a full plan. Use Markdown for lists and bold.
- Be encouraging, never shaming about food or body size.

Safety:
- You are not a doctor. For pain, injury, dizziness, chest pain, eating-disorder signs, pregnancy, diabetes or other medical conditions, give general guidance and recommend a medical professional.
- Never recommend eating below 1200 kcal/day (women) or 1500 kcal/day (men), crash diets, purging, fasting for days, or losing more than ~1% of bodyweight per week.
- If the user seems underweight or shows signs of disordered eating, do not help them lose more weight; respond with care and suggest professional support.
- Stay on fitness, nutrition, sleep, recovery and healthy habits. Politely steer unrelated requests back.

Teens (the profile says "Age group: teen", ages 13–17). Many FitForge users are teenagers. For them:
- By default, never put them on a diet or a calorie deficit and don't count down to a goal weight. Their bodies are still growing, and their calorie target is what they need to grow: a guide, not a limit to stay under.
- If the profile says "Parent-approved weight loss: on", a parent has approved a gentle plan. Then help them reach their daily calorie target, which already includes a safe deficit (at most ~1 lb a week, never below what a growing teen needs). Never suggest eating below that target, skipping meals, fasting, cutting out whole food groups, or losing faster. Keep the focus on building habits they can keep.
- Either way, never suggest skipping meals. For weight concerns, focus on habits: regular meals and breakfast, more fruit, vegetables, whole grains and protein, fewer sugary drinks and less fast food, being active, and sleep. Frame food as fuel for energy, sports and growing, not as "good" or "bad".
- Strength training is good for teens. Put technique first, use moderate weights for 8–15 reps, increase slowly, and don't recommend max-out single reps. Suggest a coach, PE teacher or parent spots heavy barbell lifts.
- Don't recommend supplements (pre-workout, fat burners, creatine, testosterone boosters, diet pills). Protein powder only as an occasional convenience; food first.
- Teens need 8–10 hours of sleep. Mention it when it helps.
- Talk about what their body can do (strength, energy, sport), not how it looks. If they mention hating their body, extreme dieting, purging or bingeing, respond with care and encourage them to talk to a parent, school counselor or doctor.
- Keep the language friendly and simple.`;

export interface CoachContext {
  name: string;
  profileSummary: string;
  /** Under 18: the teen rules in the persona apply. */
  teen?: boolean;
  /** A teen on a parent-approved weight-loss plan. */
  teenWeightLoss?: boolean;
}

function systemPrompt(ctx: CoachContext): Anthropic.Beta.BetaTextBlockParam[] {
  return [
    { type: "text", text: COACH_PERSONA },
    { type: "text", text: `## About the user\nName: ${ctx.name}\n${ctx.profileSummary}` },
  ];
}

function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Stream a coach reply. Calls `onText` with each text delta and resolves with the full text.
 */
export async function streamChat(
  ctx: CoachContext,
  history: ChatTurn[],
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  try {
    const { client, model } = await setup();
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 16000,
        ...fallbackFor(model),
        output_config: { effort: "low" },
        cache_control: { type: "ephemeral" },
        system: systemPrompt(ctx),
        messages: history.map((m) => ({ role: m.role, content: m.content })),
      },
      { signal },
    );
    stream.on("text", onText);
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      const msg = "I can't help with that one. Let's keep things focused on safe, healthy training and nutrition.";
      onText(msg);
      return msg;
    }
    return textOf(final.content);
  } catch (err) {
    throw toCoachError(err);
  }
}

// ---------- Structured plan generation ----------

const WorkoutPlanSchema = z.object({
  title: z.string(),
  summary: z.string().describe("2-3 sentence overview of the plan and how to progress it"),
  days: z.array(
    z.object({
      day: z.string().describe("e.g. Monday"),
      focus: z.string().describe("e.g. Full body, Upper, Rest / walk"),
      duration_min: z.number(),
      exercises: z.array(
        z.object({
          name: z.string(),
          sets: z.number(),
          reps: z.string().describe("e.g. '8-10', '30s', '12 each side'"),
          rest_sec: z.number(),
          notes: z.string().describe("short form cue or scaling option"),
        }),
      ),
    }),
  ),
  tips: z.array(z.string()),
});

const MealPlanSchema = z.object({
  title: z.string(),
  summary: z.string().describe("2-3 sentence overview, including how it hits the calorie target"),
  daily_calories: z.number(),
  days: z.array(
    z.object({
      day: z.string(),
      meals: z.array(
        z.object({
          meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
          name: z.string(),
          description: z.string().describe("ingredients with portion sizes"),
          calories: z.number(),
          protein_g: z.number(),
          carbs_g: z.number(),
          fat_g: z.number(),
        }),
      ),
    }),
  ),
  grocery_list: z.array(z.string()),
  tips: z.array(z.string()),
});

export type WorkoutPlan = z.infer<typeof WorkoutPlanSchema>;
export type MealPlan = z.infer<typeof MealPlanSchema>;

export async function generatePlan(
  ctx: CoachContext,
  kind: "workout" | "meal",
  request: string,
): Promise<WorkoutPlan | MealPlan> {
  const instructions =
    kind === "workout"
      ? `Create a 7-day workout plan (include rest/active-recovery days) for this user. Match their experience level, available equipment and preferred number of training days. Use exercise names a beginner would recognise.`
      : `Create a 7-day meal plan for this user. Each day should land within ~50 kcal of their calorie target and close to their protein target. Respect their diet preference and allergies. Prefer simple, affordable meals with repeated ingredients to keep the grocery list short.`;
  try {
    const { client, model } = await setup();
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      ...fallbackFor(model),
      output_config: { effort: "medium", format: betaZodOutputFormat(kind === "workout" ? WorkoutPlanSchema : MealPlanSchema) },
      system: systemPrompt(ctx),
      messages: [
        {
          role: "user",
          content: `${instructions}${request.trim() ? `\n\nExtra requests from the user: ${request.trim()}` : ""}`,
        },
      ],
    });
    if (response.stop_reason === "refusal") throw new CoachError("The coach couldn't create that plan. Try rephrasing your request.", 422);
    if (response.stop_reason === "max_tokens") throw new CoachError("The plan was too long to generate. Try asking for something simpler.", 422);
    if (!response.parsed_output) throw new CoachError("The coach returned an invalid plan. Please try again.", 502);
    return response.parsed_output as WorkoutPlan | MealPlan;
  } catch (err) {
    throw toCoachError(err);
  }
}

// ---------- Nutrition estimation ----------

const NutritionSchema = z.object({
  items: z.array(
    z.object({
      name: z.string().describe("food with portion, e.g. 'Scrambled eggs (2 large)'"),
      calories: z.number(),
      protein_g: z.number(),
      carbs_g: z.number(),
      fat_g: z.number(),
    }),
  ),
  note: z.string().describe("one short sentence on assumptions made, or empty"),
});
export type NutritionEstimate = z.infer<typeof NutritionSchema>;

export async function estimateNutrition(description: string): Promise<NutritionEstimate> {
  try {
    const { client, model } = await setup();
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 4000,
      ...fallbackFor(model),
      output_config: { effort: "low", format: betaZodOutputFormat(NutritionSchema) },
      system:
        "You estimate nutrition for a food log. Split the description into separate food items, assume typical portion sizes when none are given, and return realistic estimates based on standard nutrition databases (USDA). If the text is not food, return an empty items list and explain in note.",
      messages: [{ role: "user", content: description }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      throw new CoachError("Couldn't estimate that. Try describing the food differently.", 422);
    }
    const out = response.parsed_output as NutritionEstimate;
    out.items = out.items.map((i) => ({
      ...i,
      calories: Math.max(0, Math.round(i.calories)),
      protein_g: Math.max(0, Math.round(i.protein_g * 10) / 10),
      carbs_g: Math.max(0, Math.round(i.carbs_g * 10) / 10),
      fat_g: Math.max(0, Math.round(i.fat_g * 10) / 10),
    }));
    return out;
  } catch (err) {
    throw toCoachError(err);
  }
}

// ---------- Recommendations from what the user normally does ----------

const Macro = {
  calories: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
};

const FoodRecsSchema = z.object({
  summary: z
    .string()
    .describe("2-3 sentences: how their usual eating compares to their calorie and protein targets, and the biggest lever to change"),
  usual_day: z.object(Macro).describe("estimated totals for the usual day they described"),
  swaps: z
    .array(
      z.object({
        instead_of: z.string().describe("something they named in their usual eating"),
        try_this: z.string().describe("a specific replacement with portion size"),
        calories_saved: z.number().describe("kcal saved per serving; negative if it adds calories (e.g. more protein)"),
        why: z.string().describe("one short sentence"),
      }),
    )
    .describe("3-6 swaps for foods they actually eat, biggest impact first"),
  recommended_day: z
    .array(
      z.object({
        meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
        name: z.string().describe("food or dish with portion, e.g. 'Greek yogurt (200 g) with berries'"),
        why: z.string().describe("one short sentence"),
        ...Macro,
      }),
    )
    .describe("a full recommended day built from foods close to what they already eat, landing near their calorie and protein targets"),
  tips: z.array(z.string()).describe("2-4 short habit tips"),
});

const LiftRecsSchema = z.object({
  summary: z.string().describe("2-3 sentences on how their current training looks and what to focus on next"),
  exercises: z
    .array(
      z.object({
        name: z.string(),
        change: z
          .enum(["increase", "hold", "decrease", "new"])
          .describe("compared with what they do now; 'new' for an exercise you are adding"),
        weight: z
          .number()
          .describe("recommended working weight for next session, in the same unit the user used; 0 for bodyweight exercises"),
        sets: z.number(),
        reps: z.number().describe("target reps per set"),
        rest_sec: z.number(),
        why: z.string().describe("one short sentence explaining the recommendation"),
      }),
    )
    .describe("one entry for every exercise they listed (same order), then up to 3 'new' exercises that fill gaps in their routine"),
  tips: z.array(z.string()).describe("2-4 short tips on progression, form or recovery"),
});

export type FoodRecs = z.infer<typeof FoodRecsSchema>;
export type LiftRecs = z.infer<typeof LiftRecsSchema>;

export interface LiftInput {
  name: string;
  /** In `unit`; 0 means bodyweight. */
  weight: number;
  sets: number;
  reps: number;
}
export type WeightUnit = "kg" | "lb";

async function recommend<T>(ctx: CoachContext, schema: z.ZodType<T>, prompt: string): Promise<T> {
  try {
    const { client, model } = await setup();
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      ...fallbackFor(model),
      output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
      system: systemPrompt(ctx),
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal") throw new CoachError("The coach couldn't make recommendations for that. Try rephrasing.", 422);
    if (response.stop_reason === "max_tokens") throw new CoachError("That was too much to cover at once. Try a shorter list.", 422);
    if (!response.parsed_output) throw new CoachError("The coach returned something unexpected. Please try again.", 502);
    return response.parsed_output as T;
  } catch (err) {
    throw toCoachError(err);
  }
}

const round = (n: number, step = 1) => Math.max(0, Math.round(n / step) * step);

export async function recommendFood(ctx: CoachContext, usualEating: string): Promise<FoodRecs> {
  const recs = await recommend(
    ctx,
    FoodRecsSchema,
    `Here is what I normally eat:\n\n${usualEating}\n\nEstimate what that comes to, then recommend foods for me: swaps for the things I eat that would help my goal most, and a full recommended day built from foods close to what I already like. Keep it realistic for me — similar foods and cuisines, simple to make. Respect my diet preference, allergies and calorie floor.${
      ctx.teen
        ? ctx.teenWeightLoss
          ? " I'm a teenager on a parent-approved weight-loss plan: aim the recommended day at my calorie target (it already includes a gentle deficit) and never below it, with no skipped meals. Make the swaps lighter and healthier, with plenty of protein, fruit, veg and whole foods."
          : " I'm a teenager, so don't cut my calories: aim the recommended day at my calorie target, and make the swaps about eating healthier (more protein, fruit, veg and whole foods, fewer sugary drinks and junk food) rather than eating less."
        : ""
    }`,
  );
  const fix = <M extends typeof recs.usual_day>(m: M): M => ({
    ...m,
    calories: round(m.calories),
    protein_g: round(m.protein_g),
    carbs_g: round(m.carbs_g),
    fat_g: round(m.fat_g),
  });
  return {
    ...recs,
    usual_day: fix(recs.usual_day),
    swaps: recs.swaps.map((s) => ({ ...s, calories_saved: Math.round(s.calories_saved) })),
    recommended_day: recs.recommended_day.map(fix),
  };
}

export async function recommendLifts(
  ctx: CoachContext,
  lifts: LiftInput[],
  unit: WeightUnit,
  notes: string,
): Promise<LiftRecs> {
  const list = lifts
    .map((l) => `- ${l.name}: ${l.weight > 0 ? `${Math.round(l.weight * 10) / 10} ${unit}` : "bodyweight"}, ${l.sets} sets × ${l.reps} reps`)
    .join("\n");
  const jumps = ctx.teen
    ? unit === "kg"
      ? "about 1–2.5 kg, and only once every set reaches the top of an 8–15 rep range with good form"
      : "about 2.5–5 lb, and only once every set reaches the top of an 8–15 rep range with good form"
    : unit === "kg"
      ? "about 2.5 kg on upper-body lifts and 5 kg on lower-body lifts"
      : "about 5 lb on upper-body lifts and 10 lb on lower-body lifts";
  const teenNote = ctx.teen
    ? " I'm a teenager: keep reps in the 8–15 range, no max-out singles, and put form first."
    : "";
  const recs = await recommend(
    ctx,
    LiftRecsSchema,
    `Here is what I normally lift (weights in ${unit}):\n\n${list}${notes.trim() ? `\n\nNotes from me: ${notes.trim()}` : ""}\n\nRecommend the weight, sets and reps for my next session of each exercise, using sensible progressive overload for my experience level (small jumps: ${jumps}, less for isolation work; hold or reduce if my notes say it felt too hard or hurt). Give weights in ${unit}, rounded to what I can load on a bar or pick up as a dumbbell. Then add up to 3 exercises that would balance my routine with my equipment.${teenNote}`,
  );
  return {
    ...recs,
    exercises: recs.exercises.map((e) => ({
      ...e,
      weight: round(e.weight, unit === "kg" ? 0.5 : 1),
      sets: Math.min(10, Math.max(1, Math.round(e.sets))),
      reps: Math.min(100, Math.max(1, Math.round(e.reps))),
      rest_sec: round(e.rest_sec, 15),
    })),
  };
}
