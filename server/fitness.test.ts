import { describe, expect, it } from "vitest";
import { bmr, computeTargets, caloriesBurned, teenEnergyNeeds, TEEN_NO_DEFICIT_NOTE, type BodyStats } from "./fitness.js";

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

describe("teens (13–17)", () => {
  const teen: BodyStats = {
    sex: "male", age: 15, height_cm: 170, weight_kg: 70, goal_weight_kg: 60,
    activity_level: "light", mode: "food", weekly_rate_kg: 1,
  };

  it("uses the IOM teen equations, which include energy for growth", () => {
    // Boys 9–18: 88.5 − 61.9·age + PA·(26.7·kg + 903·m) + 25
    expect(teenEnergyNeeds(teen)).toBeCloseTo(88.5 - 61.9 * 15 + 1.065 * (26.7 * 70 + 903 * 1.7) + 25, 6);
    // Girls 9–18: 135.3 − 30.8·age + PA·(10·kg + 934·m) + 25
    const girl = { ...teen, sex: "female" as const, age: 14, height_cm: 160, weight_kg: 55, activity_level: "moderate" as const };
    expect(teenEnergyNeeds(girl)).toBeCloseTo(135.3 - 30.8 * 14 + 1.16 * (10 * 55 + 934 * 1.6) + 25, 6);
  });

  it("never sets a calorie deficit, even when the goal weight is lower", () => {
    const t = computeTargets(teen);
    expect(t.teen).toBe(true);
    expect(t.daily_adjustment).toBe(0);
    expect(t.calories).toBe(Math.round(teenEnergyNeeds(teen)));
    expect(t.goal).toBe("maintain");
    expect(t.weeks_to_goal).toBeNull();
    expect(t.warnings).toContain(TEEN_NO_DEFICIT_NOTE);
    expect(computeTargets({ ...teen, mode: "workout" }).daily_adjustment).toBe(0);
  });

  it("allows only a small surplus for gaining and skips adult BMI categories", () => {
    const t = computeTargets({ ...teen, goal_weight_kg: 75, mode: "workout" });
    expect(t.goal).toBe("gain");
    expect(t.daily_adjustment).toBe(250);
    expect(t.protein_g).toBe(Math.round(70 * 1.3));
    expect(t.bmi_category).toBe("");
  });

  it("switches to the adult rules at 18", () => {
    const t = computeTargets({ ...teen, age: 18 });
    expect(t.teen).toBe(false);
    expect(t.daily_adjustment).toBeLessThan(0);
  });
});
