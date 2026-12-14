import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";

/**
 * AI Coach powered by Claude.
 *
 * - Chat: streamed answers about workouts / nutrition, grounded in the user's profile and recent logs.
 * - Plan generation: structured weekly workout or meal plans (validated JSON).
 * - Nutrition estimation: turns "2 eggs and toast" into loggable food entries.
 */

// Read lazily so a .env loaded at startup is respected.
const model = () => process.env.COACH_MODEL || "claude-opus-5-5";
// Server-side refusal fallback: if a request is declined by a safety
// classifier, the API retries it on an appropriate fallback model.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Resolves credentials from ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / `ant auth login`.
  client ??= new Anthropic();
  return client;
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
    return new CoachError("The AI coach isn't configured: set ANTHROPIC_API_KEY on the server.", 503);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new CoachError("The AI coach is busy right now. Please try again in a moment.", 429);
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new CoachError("The AI coach couldn't process that request.", 400);
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new CoachError("Couldn't reach the AI service. Check the server's network connection.", 502);
  }
  if (err instanceof Anthropic.APIError) {
    return new CoachError(`AI service error (${err.status ?? "unknown"}). Please try again.`, 502);
  }
  // Missing credentials throw a plain Error from the client constructor.
  if (err instanceof Error && /api key|apiKey|authToken|credential/i.test(err.message)) {
    return new CoachError("The AI coach isn't configured: set ANTHROPIC_API_KEY on the server.", 503);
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
- Stay on fitness, nutrition, sleep, recovery and healthy habits. Politely steer unrelated requests back.`;

export interface CoachContext {
  name: string;
  profileSummary: string;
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
    const stream = getClient().beta.messages.stream(
      {
        model: model(),
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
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
    const response = await getClient().beta.messages.parse({
      model: model(),
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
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
    const response = await getClient().beta.messages.parse({
      model: model(),
      max_tokens: 4000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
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
