export type Mode = "food" | "workout";
export type Units = "metric" | "imperial";

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface Profile {
  sex: "male" | "female";
  age: number;
  height_cm: number;
  weight_kg: number;
  goal_weight_kg: number;
  activity_level: "sedentary" | "light" | "moderate" | "active" | "very_active";
  mode: Mode;
  weekly_rate_kg: number;
  experience: "beginner" | "intermediate" | "advanced";
  equipment: "none" | "dumbbells" | "gym";
  workout_days: number;
  diet_preference: string;
  allergies: string;
  units: Units;
  water_goal_ml: number;
  /** Under 18 only: a parent or guardian approved gentle weight loss. */
  teen_weight_loss: boolean;
}

export interface Targets {
  /** Under 18: teen energy equations, never a calorie deficit, no adult BMI category. */
  teen: boolean;
  /** A teen on a parent-approved weight-loss plan (a gentle deficit is in effect). */
  teen_weight_loss: boolean;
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
  warnings: string[];
}

export interface FoodEntry {
  id: number;
  date: string;
  meal: Meal;
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}
export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner", "snack"];

export interface CatalogFood {
  name: string;
  serving: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Exercise {
  name: string;
  muscle: string;
  equipment: "none" | "dumbbells" | "gym";
  met: number;
  cue: string;
}

export interface WorkoutExercise {
  name: string;
  sets: number;
  reps: number;
  weight_kg: number;
}

export interface Workout {
  id: number;
  date: string;
  name: string;
  duration_min: number;
  intensity: "light" | "moderate" | "vigorous";
  calories_burned: number;
  notes: string;
  exercises: WorkoutExercise[];
}

export interface Template {
  id: string;
  name: string;
  description: string;
  equipment: Exercise["equipment"];
  level: string;
  duration_min: number;
  intensity: Workout["intensity"];
  exercises: { name: string; sets: number; reps: number }[];
}

export interface WorkoutPlan {
  title: string;
  summary: string;
  days: {
    day: string;
    focus: string;
    duration_min: number;
    exercises: { name: string; sets: number; reps: string; rest_sec: number; notes: string }[];
  }[];
  tips: string[];
}

export interface MealPlan {
  title: string;
  summary: string;
  daily_calories: number;
  days: {
    day: string;
    meals: { meal: Meal; name: string; description: string; calories: number; protein_g: number; carbs_g: number; fat_g: number }[];
  }[];
  grocery_list: string[];
  tips: string[];
}

export type SavedPlan =
  | { id: number; kind: "workout"; title: string; created_at: string; content: WorkoutPlan }
  | { id: number; kind: "meal"; title: string; created_at: string; content: MealPlan };

export interface ChatMessage {
  id?: number;
  role: "user" | "assistant";
  content: string;
}

// ----- AI recommendations from what the user normally eats / lifts -----

export interface FoodRecs {
  summary: string;
  usual_day: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  swaps: { instead_of: string; try_this: string; calories_saved: number; why: string }[];
  recommended_day: { meal: Meal; name: string; why: string; calories: number; protein_g: number; carbs_g: number; fat_g: number }[];
  tips: string[];
}

export type WeightUnitName = "kg" | "lb";

export interface LiftEntry {
  name: string;
  /** In the unit chosen for the request; 0 = bodyweight. */
  weight: number;
  sets: number;
  reps: number;
}

export interface LiftRecs {
  summary: string;
  unit: WeightUnitName;
  exercises: (LiftEntry & { change: "increase" | "hold" | "decrease" | "new"; rest_sec: number; why: string })[];
  tips: string[];
}

export interface SavedRecs {
  food: { input: { description: string }; result: FoodRecs; created_at: string } | null;
  lifts: { input: { lifts: LiftEntry[]; unit: WeightUnitName; notes: string }; result: LiftRecs; created_at: string } | null;
}
