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
  /** Under 18: targets come from the teen equations and never include a calorie deficit. */
  teen: boolean;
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

/** FitForge is for ages 13+; anyone under 18 gets the teen rules. */
export const ADULT_AGE = 18;
export const isTeen = (age: number) => age < ADULT_AGE;

/**
 * Physical-activity coefficients for the IOM (2005) teen equations, ages 9–18.
 * IOM categories: sedentary 1.00, low active 1.13/1.16, active 1.26/1.31, very active 1.42/1.56 (boys/girls).
 * "Light" (exercise 1–3 days/week) sits halfway between sedentary and low active; the rest step up one category each.
 */
const TEEN_PA: Record<Sex, Record<ActivityLevel, number>> = {
  male: { sedentary: 1.0, light: 1.065, moderate: 1.13, active: 1.26, very_active: 1.42 },
  female: { sedentary: 1.0, light: 1.08, moderate: 1.16, active: 1.31, very_active: 1.56 },
};

/**
 * Estimated Energy Requirement for ages 9–18 (Institute of Medicine, Dietary Reference Intakes, 2005).
 * Includes +25 kcal/day for growth. Adult formulas like Mifflin-St Jeor aren't meant for teens.
 */
export function teenEnergyNeeds(s: Pick<BodyStats, "sex" | "age" | "height_cm" | "weight_kg" | "activity_level">): number {
  const pa = TEEN_PA[s.sex][s.activity_level];
  const m = s.height_cm / 100;
  return s.sex === "male"
    ? 88.5 - 61.9 * s.age + pa * (26.7 * s.weight_kg + 903 * m) + 25
    : 135.3 - 30.8 * s.age + pa * (10 * s.weight_kg + 934 * m) + 25;
}

export const TEEN_NO_DEFICIT_NOTE =
  "You're under 18, so FitForge won't put you on a calorie deficit: your body is still growing and needs the energy. " +
  "Your plan focuses on eating well and staying active instead, which helps your weight settle in a healthy way as you grow. " +
  "If you're worried about your weight, talk to a parent or your doctor.";

/** Teens: eat to grow. Only a small surplus for building muscle; never a deficit. */
function computeTeenTargets(s: BodyStats): Targets {
  const warnings: string[] = [];
  const needs = teenEnergyNeeds(s);
  const bmiValue = bmi(s.weight_kg, s.height_cm);
  const diff = s.goal_weight_kg - s.weight_kg;
  let goal: Targets["goal"] = Math.abs(diff) < 0.5 ? "maintain" : diff < 0 ? "lose" : "gain";
  let adjustment = 0;
  if (goal === "lose") {
    warnings.push(TEEN_NO_DEFICIT_NOTE);
    goal = "maintain";
  } else if (goal === "gain") {
    adjustment = 250; // a modest surplus, paired with strength training, builds muscle rather than fat
  }
  const calories = needs + adjustment;
  // Protein: above the teen RDA (0.85 g/kg) to support growth and training, without going overboard.
  const protein_g = s.weight_kg * (s.mode === "workout" || goal === "gain" ? 1.3 : 1.0);
  const fat_g = (calories * 0.3) / 9; // AMDR for ages 4–18: 25–35% of calories
  const carbs_g = Math.max(0, (calories - protein_g * 4 - fat_g * 9) / 4);
  return {
    teen: true,
    bmr: Math.round(bmr(s)),
    tdee: Math.round(needs),
    calories: Math.round(calories),
    protein_g: Math.round(protein_g),
    carbs_g: Math.round(carbs_g),
    fat_g: Math.round(fat_g),
    bmi: Math.round(bmiValue * 10) / 10,
    // Adult BMI categories don't apply to teens (they need age-and-sex percentiles), so none is given.
    bmi_category: "",
    goal,
    daily_adjustment: adjustment,
    weeks_to_goal: null,
    warnings,
  };
}

/** Minimum daily intake we will ever recommend without medical supervision. */
export function calorieFloor(sex: Sex): number {
  return sex === "male" ? 1500 : 1200;
}

export function computeTargets(s: BodyStats): Targets {
  if (isTeen(s.age)) return computeTeenTargets(s);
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
    teen: false,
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
