import { describe, expect, it } from "vitest";
import { isValidGtin, lookupVariants, normalizeBarcode, upcEToUpcA } from "./barcode";
import { ageFromBirthDate, calculateGoals, mifflinStJeor } from "./goals";
import { fingerprintSimilarity, productFingerprint } from "./fingerprint";

describe("barcodes", () => {
  it("validates check digits", () => {
    expect(isValidGtin("4006381333931")).toBe(true); // EAN-13
    expect(isValidGtin("4006381333932")).toBe(false);
    expect(isValidGtin("036000291452")).toBe(true); // UPC-A
    expect(isValidGtin("96385074")).toBe(true); // EAN-8
  });
  it("normalizes UPC-A and its EAN-13 form to the same GTIN-14", () => {
    const a = normalizeBarcode("036000291452")!;
    const b = normalizeBarcode("0036000291452")!;
    expect(a.gtin).toBe("00036000291452");
    expect(b.gtin).toBe(a.gtin);
    expect(a.format).toBe("UPC_A");
    expect(lookupVariants(a)).toEqual(expect.arrayContaining(["0036000291452", "036000291452"]));
  });
  it("expands UPC-E", () => {
    expect(upcEToUpcA("04252614")).toBe("042100005264");
    const n = normalizeBarcode("04252614", "UPC_E")!;
    expect(n.format).toBe("UPC_E");
    expect(n.gtin).toBe("00042100005264");
  });
  it("keeps EAN-8 and rejects junk", () => {
    expect(normalizeBarcode("96385074", "EAN_8")!.format).toBe("EAN_8");
    expect(normalizeBarcode("123")).toBeNull();
    expect(normalizeBarcode("4006381333932")).toBeNull();
  });
});

describe("goals", () => {
  it("computes Mifflin-St Jeor", () => {
    expect(mifflinStJeor("male", 80, 180, 30)).toBe(1780);
    expect(mifflinStJeor("female", 60, 165, 30)).toBeCloseTo(1320.25, 2);
  });
  it("produces a deficit for fat loss and consistent macros", () => {
    const g = calculateGoals({ sex: "male", ageYears: 30, heightCm: 180, weightKg: 80, activity: "moderate", goal: "lose", weeklyRateKg: -0.5 });
    // moderate = some walking (×1.3) + 4 × 60 min moderate (net 4 METs)
    const tdee = 1780 * 1.3 + (4 * 80 * 1 * 4) / 7;
    expect(g.tdeeKcal).toBe(Math.round(tdee));
    expect(g.equation).toBe("mifflin_st_jeor");
    expect(g.calorieTargetKcal).toBe(Math.round((tdee - 550) / 10) * 10);
    const macroKcal = g.proteinG * 4 + g.carbsG * 4 + g.fatG * 9;
    expect(Math.abs(macroKcal - g.calorieTargetKcal)).toBeLessThan(20);
  });
  it("never goes below the conservative floor", () => {
    const g = calculateGoals({ sex: "female", ageYears: 60, heightCm: 150, weightKg: 45, activity: "sedentary", goal: "lose", weeklyRateKg: -1 });
    expect(g.calorieTargetKcal).toBe(1200);
    expect(g.clampedToFloor).toBe(true);
  });
  it("computes age", () => {
    expect(ageFromBirthDate("2000-11-03", new Date("2026-11-02T12:00:00"))).toBe(25);
    expect(ageFromBirthDate("2000-11-02", new Date("2026-11-02T12:00:00"))).toBe(26);
  });
});

describe("fingerprints", () => {
  it("is order-independent and ignores sizes", () => {
    const a = productFingerprint({ brand: "Acme", name: "Greek Protein Yogurt 150g", flavor: "Vanilla" });
    const b = productFingerprint({ brand: "ACME", name: "Vanilla Greek protein yogurt" });
    expect(a).toBe(b);
    expect(fingerprintSimilarity(a, b)).toBe(1);
    expect(fingerprintSimilarity(a, productFingerprint({ name: "Strawberry Greek Yogurt", brand: "Acme" }))).toBeGreaterThan(0.4);
  });
});

import { healthScore } from "./health";
import { emptyNutrients } from "./nutrients";
describe("health score", () => {
  const n = (p: Partial<ReturnType<typeof emptyNutrients>>) => ({ ...emptyNutrients(), ...p });
  it("scores lean protein high and soda low", () => {
    expect(healthScore(n({ energy_kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, sodium_mg: 74, sat_fat_g: 1 }))!.score).toBeGreaterThanOrEqual(7);
    const soda = healthScore(n({ energy_kcal: 140, protein_g: 0, carbs_g: 39, fat_g: 0, sugars_g: 39, added_sugars_g: 39, sodium_mg: 45 }))!;
    expect(soda.score).toBeLessThanOrEqual(3);
    expect(soda.reasons).toContain("High in sugar");
  });
  it("needs core data", () => {
    expect(healthScore(n({ energy_kcal: 100 }))).toBeNull();
  });
});

import { exerciseKcal } from "./exercise";
describe("exerciseKcal", () => {
  it("uses MET × kg × hours", () => {
    expect(exerciseKcal("running", "moderate", 30, 70)).toBe(Math.round(9.8 * 70 * 0.5));
  });
  it("returns null without a weight instead of guessing", () => {
    expect(exerciseKcal("walking", "light", 30, null)).toBeNull();
  });
  it("falls back to 'other' for unknown activities", () => {
    expect(exerciseKcal("unknown", "light", 60, 100)).toBe(300);
  });
});

import { projectGoal, trendKgPerWeek } from "./projection";
describe("goal projection", () => {
  const pts = [0, 7, 14, 21].map((d, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + d)).toISOString().slice(0, 10), kg: 80 - i * 0.5 }));
  it("computes a least-squares weekly trend", () => {
    expect(trendKgPerWeek(pts)).toBeCloseTo(-0.5, 5);
  });
  it("uses the trend when it moves toward the goal", () => {
    const p = projectGoal({ currentKg: 78.5, targetKg: 75, weights: pts, plannedWeeklyRateKg: -0.25, from: new Date("2026-11-01T12:00:00Z") });
    expect(p?.method).toBe("trend");
    expect(p?.weeksLeft).toBeCloseTo(7, 5);
  });
  it("falls back to the plan when the trend goes the wrong way", () => {
    const up = pts.map((x, i) => ({ ...x, kg: 78 + i * 0.3 }));
    const p = projectGoal({ currentKg: 79, targetKg: 75, weights: up, plannedWeeklyRateKg: -0.5 });
    expect(p?.method).toBe("plan");
    expect(p?.weeksLeft).toBeCloseTo(8, 5);
  });
  it("returns null without a target or a usable pace", () => {
    expect(projectGoal({ currentKg: 80, targetKg: null, weights: pts })).toBeNull();
    expect(projectGoal({ currentKg: 80, targetKg: 75, weights: [], plannedWeeklyRateKg: 0 })).toBeNull();
  });
});

import { estimateMaintenance, katchMcArdle } from "./goals";
import { adaptiveMaintenance } from "./adaptive";
describe("maintenance model", () => {
  const base = { sex: "male" as const, ageYears: 28, heightCm: 178, weightKg: 80, goal: "maintain" as const };
  it("lands near wearable numbers for a lifter who walks a bit (not the old ~3,000)", () => {
    const old = (10 * 80 + 6.25 * 178 - 5 * 28 + 5) * 1.725; // classic "very active" multiplier
    const g = calculateGoals({ ...base, activity: "active", movement: "light", workoutsPerWeek: 4, workoutMinutes: 60, workoutIntensity: "moderate" });
    expect(old).toBeGreaterThan(3000);
    expect(g.tdeeKcal).toBeGreaterThan(2350);
    expect(g.tdeeKcal).toBeLessThan(2600);
    expect(g.breakdown.bmr + g.breakdown.movement + g.breakdown.workouts).toBeCloseTo(g.tdeeKcal, -1);
  });
  it("uses Katch-McArdle when body fat is known", () => {
    expect(katchMcArdle(80, 15)).toBeCloseTo(370 + 21.6 * 68, 6);
    expect(estimateMaintenance({ ...base, activity: "sedentary", bodyFatPct: 15 }).equation).toBe("katch_mcardle");
    expect(estimateMaintenance({ ...base, activity: "sedentary", bodyFatPct: 90 }).equation).toBe("mifflin_st_jeor");
  });
  it("a measured maintenance overrides the formula; the goal still applies", () => {
    const g = calculateGoals({ ...base, activity: "very_active", goal: "lose", weeklyRateKg: -0.5, maintenanceOverrideKcal: 2450 });
    expect(g.tdeeKcal).toBe(2450);
    expect(g.breakdown.override).toBe(2450);
    expect(g.calorieTargetKcal).toBe(1900); // 2450 − 550
  });
});

describe("adaptive maintenance", () => {
  const day = (i: number, kcal: number | null, entries = 3) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, entries, kcal });
  const w = (i: number, kg: number) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, kg });
  it("adds back the energy of the weight trend", () => {
    const days = Array.from({ length: 21 }, (_, i) => day(i, 2300));
    const weights = [0, 7, 14, 21].map((d, i) => w(d, 80 - i * 0.25)); // −0.25 kg/week
    const r = adaptiveMaintenance({ days, weights });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.kcal).toBe(Math.round((2300 + (0.25 * 7700) / 7) / 10) * 10); // 2580
      expect(r.weeklyChangeKg).toBeCloseTo(-0.25, 2);
      expect(r.confidence).toBe("medium");
    }
  });
  it("explains what's missing and ignores near-empty days", () => {
    const r = adaptiveMaintenance({ days: [...Array.from({ length: 6 }, (_, i) => day(i, 2200)), day(7, 150), day(8, null, 0)], weights: [w(0, 80)] });
    expect(r).toMatchObject({ ok: false, reason: "not_enough_logged_days", loggedDays: 6, needDays: 4, needWeighIns: 2 });
  });
});
