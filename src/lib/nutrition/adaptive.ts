import { KCAL_PER_KG } from "./goals";
import { trendKgPerWeek, type WeightPoint } from "./projection";

/**
 * Adaptive maintenance ("what you actually burn"): average logged intake minus the energy
 * equivalent of your weight trend. If you eat 2,300 kcal/day and lose 0.25 kg/week, you burn
 * ~2,300 + 0.25 × 7,700 / 7 ≈ 2,575 kcal/day. Only as good as your logging.
 */
export interface AdaptiveInput {
  days: { date: string; entries: number; kcal: number | null }[];
  weights: WeightPoint[];
}

export type AdaptiveResult =
  | { ok: true; kcal: number; avgIntake: number; weeklyChangeKg: number; loggedDays: number; weighIns: number; confidence: "low" | "medium" | "high" }
  | { ok: false; reason: string; loggedDays: number; weighIns: number; needDays: number; needWeighIns: number };

export const ADAPTIVE_MIN_DAYS = 10;
export const ADAPTIVE_MIN_WEIGHINS = 3;

export function adaptiveMaintenance({ days, weights }: AdaptiveInput): AdaptiveResult {
  // ignore near-empty days (likely forgot to log) so they don't drag the average down
  const logged = days.filter((d) => d.entries > 0 && (d.kcal ?? 0) >= 600);
  const loggedDays = logged.length;
  const weighIns = weights.length;
  const base = { loggedDays, weighIns, needDays: Math.max(0, ADAPTIVE_MIN_DAYS - loggedDays), needWeighIns: Math.max(0, ADAPTIVE_MIN_WEIGHINS - weighIns) };
  if (loggedDays < ADAPTIVE_MIN_DAYS) return { ok: false, reason: "not_enough_logged_days", ...base };
  if (weighIns < ADAPTIVE_MIN_WEIGHINS) return { ok: false, reason: "not_enough_weigh_ins", ...base };
  const slope = trendKgPerWeek(weights);
  if (slope === null) return { ok: false, reason: "weigh_ins_too_close_together", ...base };
  const avgIntake = logged.reduce((s, d) => s + (d.kcal ?? 0), 0) / loggedDays;
  const kcal = avgIntake - (slope * KCAL_PER_KG) / 7;
  if (!(kcal >= 1200 && kcal <= 6000)) return { ok: false, reason: "implausible_result", ...base };
  const confidence = loggedDays >= 21 && weighIns >= 6 ? "high" : loggedDays >= 14 && weighIns >= 4 ? "medium" : "low";
  return { ok: true, kcal: Math.round(kcal / 10) * 10, avgIntake: Math.round(avgIntake), weeklyChangeKg: Math.round(slope * 100) / 100, loggedDays, weighIns, confidence };
}
