/**
 * Energy and macro target estimation.
 *
 * Maintenance = BMR × daily-movement factor + workout energy.
 *  - BMR: Mifflin-St Jeor (1990) — the most accurate predictive equation for most adults —
 *    or Katch-McArdle when body-fat % is known (better for lean / athletic people).
 *  - Daily movement (steps, job) is a PAL-style factor that also covers digestion (TEF).
 *  - Workouts are added separately from frequency × duration × intensity (net METs),
 *    instead of the classic 1.2–1.9 activity multipliers, which overestimate for people who
 *    train but are otherwise fairly seated.
 * A measured number (e.g. from a wearable) or the app's adaptive estimate always beats a formula.
 * These are estimates for general wellness tracking, not medical prescriptions.
 */

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type GoalType = "lose" | "maintain" | "gain" | "custom";
export type Movement = "sedentary" | "light" | "active" | "very_active";
export type Intensity = "light" | "moderate" | "hard";
export type MaintenanceMethod = "calculated" | "manual" | "adaptive";

/** Daily movement outside workouts (includes the thermic effect of food). */
export const MOVEMENT_FACTORS: Record<Movement, number> = { sedentary: 1.2, light: 1.3, active: 1.4, very_active: 1.5 };
export const MOVEMENT_LABELS: Record<Movement, { label: string; hint: string }> = {
  sedentary: { label: "Mostly sitting", hint: "Under ~5k steps a day" },
  light: { label: "Some walking", hint: "~5–8k steps a day" },
  active: { label: "On my feet a lot", hint: "~8–11k steps a day" },
  very_active: { label: "Physical job", hint: "11k+ steps / manual work" },
};
/** Gross METs for a typical session; net (MET − 1) is added because BMR is already counted. */
export const INTENSITY_METS: Record<Intensity, number> = { light: 3.5, moderate: 5, hard: 7 };
export const INTENSITY_LABELS: Record<Intensity, { label: string; hint: string }> = {
  light: { label: "Light", hint: "Yoga, easy walks" },
  moderate: { label: "Moderate", hint: "Weights, steady cardio" },
  hard: { label: "Hard", hint: "HIIT, running, sport" },
};

/** Legacy single activity question (onboarding) → the movement + workouts model. */
export const ACTIVITY_DEFAULTS: Record<ActivityLevel, { movement: Movement; workoutsPerWeek: number; workoutMinutes: number; intensity: Intensity }> = {
  sedentary: { movement: "sedentary", workoutsPerWeek: 0, workoutMinutes: 45, intensity: "moderate" },
  light: { movement: "light", workoutsPerWeek: 2, workoutMinutes: 45, intensity: "moderate" },
  moderate: { movement: "light", workoutsPerWeek: 4, workoutMinutes: 60, intensity: "moderate" },
  active: { movement: "active", workoutsPerWeek: 5, workoutMinutes: 60, intensity: "moderate" },
  very_active: { movement: "very_active", workoutsPerWeek: 6, workoutMinutes: 60, intensity: "hard" },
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
  /** optional — switches BMR to Katch-McArdle */
  bodyFatPct?: number | null;
  /** optional detail; defaults come from `activity` */
  movement?: Movement | null;
  workoutsPerWeek?: number | null;
  workoutMinutes?: number | null;
  workoutIntensity?: Intensity | null;
  /** maintenance from a wearable or the adaptive estimate; replaces the formula when set */
  maintenanceOverrideKcal?: number | null;
}

export interface GoalResult {
  bmrKcal: number;
  tdeeKcal: number;
  equation: "mifflin_st_jeor" | "katch_mcardle";
  /** maintenance pieces (formula path); with an override, `override` holds the number used */
  breakdown: { bmr: number; movement: number; workouts: number; override: number | null };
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

export function katchMcArdle(weightKg: number, bodyFatPct: number): number {
  return 370 + 21.6 * weightKg * (1 - bodyFatPct / 100);
}

export function estimateMaintenance(i: GoalInput) {
  const useKatch = typeof i.bodyFatPct === "number" && i.bodyFatPct >= 3 && i.bodyFatPct <= 60;
  const bmr = useKatch ? katchMcArdle(i.weightKg, i.bodyFatPct!) : mifflinStJeor(i.sex, i.weightKg, i.heightCm, i.ageYears);
  const d = ACTIVITY_DEFAULTS[i.activity] ?? ACTIVITY_DEFAULTS.moderate;
  const movement = i.movement ?? d.movement;
  const perWeek = Math.max(0, Math.min(14, i.workoutsPerWeek ?? d.workoutsPerWeek));
  const minutes = Math.max(0, Math.min(240, i.workoutMinutes ?? d.workoutMinutes));
  const met = INTENSITY_METS[i.workoutIntensity ?? d.intensity];
  const base = bmr * MOVEMENT_FACTORS[movement];
  const workouts = ((met - 1) * i.weightKg * (minutes / 60) * perWeek) / 7;
  return {
    bmr,
    equation: (useKatch ? "katch_mcardle" : "mifflin_st_jeor") as GoalResult["equation"],
    movementKcal: base - bmr,
    workoutKcal: workouts,
    tdee: base + workouts,
  };
}

export function calculateGoals(i: GoalInput): GoalResult {
  const notes: string[] = [];
  const est = estimateMaintenance(i);
  const bmr = est.bmr;
  const override = typeof i.maintenanceOverrideKcal === "number" && i.maintenanceOverrideKcal >= 1000 && i.maintenanceOverrideKcal <= 6000 ? i.maintenanceOverrideKcal : null;
  const tdee = override ?? est.tdee;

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
    equation: est.equation,
    breakdown: { bmr: Math.round(bmr), movement: Math.round(est.movementKcal), workouts: Math.round(est.workoutKcal), override: override === null ? null : Math.round(override) },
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

/** Build the estimator input from a user_profiles row (null when the basics are missing). */
export function goalInputFromProfile(p: Record<string, unknown> | null | undefined): GoalInput | null {
  if (!p?.sex || !p.birth_date || !p.height_cm || !p.weight_kg) return null;
  const method = (p.maintenance_method as MaintenanceMethod | null) ?? "calculated";
  return {
    sex: p.sex as Sex,
    ageYears: ageFromBirthDate(p.birth_date as string),
    heightCm: p.height_cm as number,
    weightKg: p.weight_kg as number,
    activity: ((p.activity_level as ActivityLevel | null) ?? "moderate"),
    goal: (p.goal_type as GoalType) ?? "maintain",
    weeklyRateKg: (p.weekly_rate_kg as number) ?? undefined,
    targetWeightKg: (p.target_weight_kg as number) ?? null,
    bodyFatPct: (p.body_fat_pct as number | null) ?? null,
    movement: (p.daily_movement as Movement | null) ?? null,
    workoutsPerWeek: (p.workouts_per_week as number | null) ?? null,
    workoutMinutes: (p.workout_minutes as number | null) ?? null,
    workoutIntensity: (p.workout_intensity as Intensity | null) ?? null,
    maintenanceOverrideKcal: method !== "calculated" ? ((p.maintenance_kcal as number | null) ?? null) : null,
  };
}
