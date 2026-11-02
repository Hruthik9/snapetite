/**
 * Health score (1–10) for a food or meal — a transparent, deterministic heuristic,
 * not a medical rating. Rewards protein and fiber density; penalises added/total sugar,
 * saturated fat and sodium per 100 kcal. Returns null when data is too sparse.
 */
import type { Nutrients } from "./nutrients";

export interface HealthScore {
  score: number; // 1..10
  label: "Excellent" | "Good" | "Fair" | "Poor";
  reasons: string[];
}

export function healthScore(n: Nutrients): HealthScore | null {
  const kcal = n.energy_kcal;
  if (kcal === null || kcal <= 0 || n.protein_g === null || n.carbs_g === null || n.fat_g === null) return null;
  const per100 = (v: number | null) => (v === null ? null : (v / kcal) * 100);
  const reasons: string[] = [];
  let s = 5;

  const p = per100(n.protein_g)!; // g protein per 100 kcal
  if (p >= 8) { s += 2; reasons.push("High in protein"); } else if (p >= 4) s += 1; else if (p < 1.5) s -= 0.5;

  const fib = per100(n.fiber_g);
  if (fib !== null) { if (fib >= 2.5) { s += 1.5; reasons.push("Good source of fiber"); } else if (fib >= 1) s += 0.5; }

  const sugar = per100(n.added_sugars_g ?? n.sugars_g);
  if (sugar !== null) { if (sugar >= 10) { s -= 2; reasons.push("High in sugar"); } else if (sugar >= 5) s -= 1; }

  const sat = per100(n.sat_fat_g);
  if (sat !== null) { if (sat >= 3) { s -= 1.5; reasons.push("High in saturated fat"); } else if (sat >= 1.5) s -= 0.5; }

  const na = per100(n.sodium_mg);
  if (na !== null) { if (na >= 300) { s -= 1.5; reasons.push("High in sodium"); } else if (na >= 150) s -= 0.5; }

  if (n.trans_fat_g !== null && n.trans_fat_g >= 0.5) { s -= 1; reasons.push("Contains trans fat"); }

  const score = Math.max(1, Math.min(10, Math.round(s)));
  const label = score >= 8 ? "Excellent" : score >= 6 ? "Good" : score >= 4 ? "Fair" : "Poor";
  return { score, label, reasons };
}
