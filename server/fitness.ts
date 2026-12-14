/**
 * Core fitness and nutrition math. Everything is metric internally.
 */

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Mode = "food" | "workout";

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2, // desk job, little exercise
  light: 1.375, // light exercise 1-3 days/week
  moderate: 1.55, // moderate exercise 3-5 days/week
  active: 1.725, // hard exercise 6-7 days/week
  very_active: 1.9, // physical job + training
};

export interface BodyStats {
  sex: Sex;
  age: number;
  height_cm: number;
  weight_kg: number;
  goal_weight_kg: number;
  activity_level: ActivityLevel;
  mode: Mode;
  weekly_rate_kg: number;
}

export interface Targets {
  bmr: number;
  tdee: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  bmi: number;
  bmi_category: string;
  goal: "lose" | "maintain" | "gain";
  daily_adjustment: number;
  weeks_to_goal: number | null;
  /** Safety notes surfaced to the user (e.g. calorie floor applied). */
  warnings: string[];
}

/** ~7700 kcal per kg of body fat. */
const KCAL_PER_KG = 7700;

/** Mifflin-St Jeor resting metabolic rate. */
export function bmr(s: Pick<BodyStats, "sex" | "age" | "height_cm" | "weight_kg">): number {
  const base = 10 * s.weight_kg + 6.25 * s.height_cm - 5 * s.age;
  return s.sex === "male" ? base + 5 : base - 161;
}

export function bmi(weight_kg: number, height_cm: number): number {
  const m = height_cm / 100;
  return weight_kg / (m * m);
}

export function bmiCategory(value: number): string {
  if (value < 18.5) return "Underweight";
  if (value < 25) return "Healthy";
  if (value < 30) return "Overweight";
  return "Obese";
}

/** Minimum daily intake we will ever recommend without medical supervision. */
export function calorieFloor(sex: Sex): number {
  return sex === "male" ? 1500 : 1200;
}

export function computeTargets(s: BodyStats): Targets {
  const warnings: string[] = [];
  const restingRate = bmr(s);
  const tdee = restingRate * ACTIVITY_MULTIPLIERS[s.activity_level];
  const bmiValue = bmi(s.weight_kg, s.height_cm);
  const diff = s.goal_weight_kg - s.weight_kg;
  const goal: Targets["goal"] = Math.abs(diff) < 0.5 ? "maintain" : diff < 0 ? "lose" : "gain";

  // Never recommend more than ~1% of bodyweight per week, nor more than 1 kg/week.
  const maxRate = Math.min(1, s.weight_kg * 0.01);
  let rate = Math.min(Math.max(s.weekly_rate_kg, 0.1), maxRate);
  if (s.weekly_rate_kg > maxRate + 1e-9) {
    warnings.push(`Weekly rate capped at ${maxRate.toFixed(2)} kg to keep the pace safe.`);
  }

  let adjustment = 0;
  if (goal === "lose") {
    if (bmiValue < 18.5) {
      warnings.push("Your BMI is already below the healthy range, so we won't set a calorie deficit. Please talk to a doctor or dietitian.");
      adjustment = 0;
    } else {
      // Food mode leans on diet for the whole deficit; workout mode keeps the
      // diet deficit moderate because training burns the rest.
      if (s.mode === "workout") rate = Math.min(rate, 0.5);
      adjustment = -(rate * KCAL_PER_KG) / 7;
    }
  } else if (goal === "gain") {
    // Lean bulk: ~0.25 kg/week maximum surplus.
    adjustment = (Math.min(rate, 0.25) * KCAL_PER_KG) / 7;
  }

  let calories = tdee + adjustment;
  const floor = calorieFloor(s.sex);
  if (calories < floor) {
    warnings.push(`Target raised to the ${floor} kcal minimum. Going lower needs medical supervision.`);
    calories = floor;
  }
  adjustment = calories - tdee;

  // Protein: higher while dieting or training to protect lean mass.
  const proteinPerKg = goal === "lose" || s.mode === "workout" ? 1.8 : 1.4;
  // Base protein on goal weight for people with a lot to lose (avoids huge numbers).
  const proteinBasisKg = bmiValue >= 30 ? Math.max(s.goal_weight_kg, s.weight_kg * 0.8) : s.weight_kg;
  const protein_g = proteinBasisKg * proteinPerKg;
  const fat_g = (calories * 0.27) / 9;
  const carbs_g = Math.max(0, (calories - protein_g * 4 - fat_g * 9) / 4);

  const dailyChange = Math.abs(adjustment);
  const weeks_to_goal =
    goal === "maintain" || dailyChange < 1 ? null : Math.ceil(Math.abs(diff) / ((dailyChange * 7) / KCAL_PER_KG));

  return {
    bmr: Math.round(restingRate),
    tdee: Math.round(tdee),
    calories: Math.round(calories),
    protein_g: Math.round(protein_g),
    carbs_g: Math.round(carbs_g),
    fat_g: Math.round(fat_g),
    bmi: Math.round(bmiValue * 10) / 10,
    bmi_category: bmiCategory(bmiValue),
    goal,
    daily_adjustment: Math.round(adjustment),
    weeks_to_goal,
    warnings,
  };
}

export type Intensity = "light" | "moderate" | "vigorous";

/** Rough MET values by intensity for a mixed workout. */
export const INTENSITY_MET: Record<Intensity, number> = { light: 3.5, moderate: 5, vigorous: 8 };

/** Calories burned = MET × kg × hours. */
export function caloriesBurned(met: number, weight_kg: number, duration_min: number): number {
  return Math.round(met * weight_kg * (duration_min / 60));
}
