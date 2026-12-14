import type { Units } from "./types";

const KG_PER_LB = 0.45359237;

export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;
export const cmToFtIn = (cm: number) => {
  const totalIn = cm / 2.54;
  let ft = Math.floor(totalIn / 12);
  let inch = Math.round(totalIn - ft * 12);
  if (inch === 12) {
    ft += 1;
    inch = 0;
  }
  return { ft, inch };
};
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * 2.54;

/** Display a weight in the user's units. */
export function fmtWeight(kg: number, units: Units, digits = 1): string {
  return units === "imperial" ? `${kgToLb(kg).toFixed(digits)} lb` : `${kg.toFixed(digits)} kg`;
}

export function weightValue(kg: number, units: Units): number {
  return units === "imperial" ? Math.round(kgToLb(kg) * 10) / 10 : Math.round(kg * 10) / 10;
}

export function toKg(value: number, units: Units): number {
  return units === "imperial" ? lbToKg(value) : value;
}

export const weightUnit = (units: Units) => (units === "imperial" ? "lb" : "kg");
