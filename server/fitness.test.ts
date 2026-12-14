import { describe, expect, it } from "vitest";
import { bmr, computeTargets, caloriesBurned, type BodyStats } from "./fitness.js";

const base: BodyStats = {
  sex: "male", age: 30, height_cm: 180, weight_kg: 90, goal_weight_kg: 80,
  activity_level: "moderate", mode: "food", weekly_rate_kg: 0.5,
};

describe("fitness math", () => {
  it("computes Mifflin-St Jeor BMR", () => {
    expect(bmr(base)).toBe(10 * 90 + 6.25 * 180 - 5 * 30 + 5);
    expect(bmr({ ...base, sex: "female" })).toBe(10 * 90 + 6.25 * 180 - 5 * 30 - 161);
  });

  it("sets a ~550 kcal deficit for 0.5 kg/week in food mode", () => {
    const t = computeTargets(base);
    expect(t.goal).toBe("lose");
    expect(t.daily_adjustment).toBe(-550);
    expect(t.calories).toBe(t.tdee - 550);
    expect(t.weeks_to_goal).toBe(20);
  });

  it("caps workout-mode deficits at 0.5 kg/week", () => {
    const t = computeTargets({ ...base, mode: "workout", weekly_rate_kg: 0.9 });
    expect(t.daily_adjustment).toBe(-550);
  });

  it("caps the pace at 1% of bodyweight per week", () => {
    const t = computeTargets({ ...base, weight_kg: 60, goal_weight_kg: 55, weekly_rate_kg: 1 });
    expect(t.daily_adjustment).toBe(Math.round(-(0.6 * 7700) / 7));
    expect(t.warnings.join(" ")).toMatch(/capped/);
  });

  it("never goes below the calorie floor", () => {
    const t = computeTargets({ ...base, sex: "female", age: 60, height_cm: 150, weight_kg: 55, goal_weight_kg: 50, activity_level: "sedentary", weekly_rate_kg: 0.5 });
    expect(t.calories).toBe(1200);
    expect(t.warnings.some((w) => w.includes("minimum"))).toBe(true);
  });

  it("refuses a deficit when underweight", () => {
    const t = computeTargets({ ...base, weight_kg: 55, goal_weight_kg: 50 });
    expect(t.bmi).toBeLessThan(18.5);
    expect(t.daily_adjustment).toBe(0);
  });

  it("macros add up to the calorie target", () => {
    const t = computeTargets(base);
    const kcal = t.protein_g * 4 + t.carbs_g * 4 + t.fat_g * 9;
    expect(Math.abs(kcal - t.calories)).toBeLessThan(15);
  });

  it("estimates calories burned from MET", () => {
    expect(caloriesBurned(8, 75, 30)).toBe(300);
  });
});
