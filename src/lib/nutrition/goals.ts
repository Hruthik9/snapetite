/**
 * Energy and macro target estimation (Mifflin-St Jeor, 1990).
 * These are estimates for general wellness tracking, not medical prescriptions.
 */

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type GoalType = "lose" | "maintain" | "gain" | "custom";

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, { label: string; hint: string }> = {
  sedentary: { label: "Sedentary", hint: "Desk job, little exercise" },
  light: { label: "Lightly active", hint: "Exercise 1–3 days/week" },
  moderate: { label: "Moderately active", hint: "Exercise 3–5 days/week" },
  active: { label: "Very active", hint: "Hard exercise 6–7 days/week" },
  very_active: { label: "Extremely active", hint: "Physical job plus training" },
};

/** Approximate energy content of body-mass change. */
export const KCAL_PER_KG = 7700;
/** Conservative floors below which the app will not suggest a target. */
export const MIN_CALORIES: Record<Sex, number> = { female: 1200, male: 1500 };

export interface GoalInput {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: GoalType;
  /** kg per week; negative for loss, positive for gain */
  weeklyRateKg?: number;
  targetWeightKg?: number | null;
}

export interface GoalResult {
  bmrKcal: number;
  tdeeKcal: number;
  calorieTargetKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
  clampedToFloor: boolean;
  notes: string[];
}

export function ageFromBirthDate(birth: string | Date, today: Date = new Date()): number {
  const b = typeof birth === "string" ? new Date(birth + "T00:00:00") : birth;
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
  return age;
}

export function mifflinStJeor(sex: Sex, weightKg: number, heightCm: number, ageYears: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + (sex === "male" ? 5 : -161);
}

export function calculateGoals(i: GoalInput): GoalResult {
  const notes: string[] = [];
  const bmr = mifflinStJeor(i.sex, i.weightKg, i.heightCm, i.ageYears);
  const tdee = bmr * ACTIVITY_MULTIPLIERS[i.activity];

  let rate = i.weeklyRateKg ?? 0;
  if (i.goal === "maintain") rate = 0;
  if (i.goal === "lose") rate = -Math.min(Math.abs(rate || 0.5), 1.0); // cap 1 kg/week
  if (i.goal === "gain") rate = Math.min(Math.abs(rate || 0.25), 0.5); // cap 0.5 kg/week
  const delta = (rate * KCAL_PER_KG) / 7;
  let target = tdee + delta;

  let clamped = false;
  if (target < MIN_CALORIES[i.sex]) {
    target = MIN_CALORIES[i.sex];
    clamped = true;
    notes.push("Target raised to a conservative minimum. Consider a slower rate of change.");
  }
  target = Math.round(target / 10) * 10;

  // Protein: g per kg of reference weight (target weight when losing, to avoid overshooting in higher body mass)
  const refWeight = i.goal === "lose" && i.targetWeightKg ? Math.max(i.targetWeightKg, i.weightKg * 0.8) : i.weightKg;
  const proteinPerKg = i.goal === "lose" ? 1.8 : i.goal === "gain" ? 1.8 : 1.6;
  let protein = refWeight * proteinPerKg;
  // Fat: 27% of energy, at least 0.6 g/kg
  let fat = Math.max((target * 0.27) / 9, i.weightKg * 0.6);
  let carbs = (target - protein * 4 - fat * 9) / 4;
  if (carbs < 50) {
    // keep a minimum carbohydrate allowance by trimming fat then protein
    const deficit = (50 - carbs) * 4;
    const fatTrim = Math.min(deficit / 9, fat - i.weightKg * 0.5);
    fat -= Math.max(fatTrim, 0);
    carbs = (target - protein * 4 - fat * 9) / 4;
    if (carbs < 50) {
      protein = Math.max((target - fat * 9 - 50 * 4) / 4, 0);
      carbs = 50;
    }
    notes.push("Macros adjusted to keep a minimum carbohydrate allowance.");
  }
  const fiber = Math.round((target / 1000) * 14); // 14 g / 1000 kcal (Dietary Guidelines)

  return {
    bmrKcal: Math.round(bmr),
    tdeeKcal: Math.round(tdee),
    calorieTargetKcal: target,
    proteinG: Math.round(protein),
    fatG: Math.round(fat),
    carbsG: Math.round(carbs),
    fiberG: fiber,
    clampedToFloor: clamped,
    notes,
  };
}

/** Macro grams → kcal split, used for charts. */
export function macroEnergySplit(proteinG: number, carbsG: number, fatG: number) {
  const p = proteinG * 4;
  const c = carbsG * 4;
  const f = fatG * 9;
  const t = p + c + f || 1;
  return { proteinPct: p / t, carbsPct: c / t, fatPct: f / t };
}
