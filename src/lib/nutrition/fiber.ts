/** Fiber tracking helpers — pure and unit-tested. General guidance, not medical advice. */

/** Dietary Guidelines for Americans: 14 g per 1,000 kcal. */
export const FIBER_PER_1000_KCAL = 14;

export function autoFiberGoal(calorieTargetKcal: number | null | undefined): number | null {
  if (!calorieTargetKcal || calorieTargetKcal <= 0) return null;
  return Math.round((calorieTargetKcal / 1000) * FIBER_PER_1000_KCAL);
}

export const FIBER_PRESETS = [25, 30, 38] as const;

export interface FiberStatus {
  eaten: number;
  goal: number | null;
  left: number | null;
  pct: number; // 0..1+
  reached: boolean;
}

export function fiberStatus(eaten: number | null | undefined, goal: number | null | undefined): FiberStatus {
  const e = Math.max(0, eaten ?? 0);
  const g = goal && goal > 0 ? goal : null;
  return { eaten: e, goal: g, left: g === null ? null : Math.max(0, g - e), pct: g ? e / g : 0, reached: g !== null && e >= g };
}

export interface FiberDay {
  date: string;
  entries: number;
  fiber: number | null;
  goal: number | null;
}

export interface FiberSummary {
  daysLogged: number;
  avg: number | null;
  daysHit: number;
  /** consecutive logged days hitting the goal, ending at the latest logged day */
  streak: number;
}

export function summarizeFiber(days: FiberDay[]): FiberSummary {
  const logged = days.filter((d) => d.entries > 0);
  const vals = logged.map((d) => d.fiber ?? 0);
  const hit = (d: FiberDay) => d.goal !== null && d.goal > 0 && (d.fiber ?? 0) >= d.goal;
  let streak = 0;
  for (let i = logged.length - 1; i >= 0 && hit(logged[i]); i--) streak++;
  return {
    daysLogged: logged.length,
    avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
    daysHit: logged.filter(hit).length,
    streak,
  };
}

/** Today's biggest fiber sources, with their share of the day's fiber. */
export function topFiberSources<T extends { id: string; displayName: string; nutrients: { fiber_g: number | null } }>(entries: T[], limit = 5) {
  const total = entries.reduce((s, e) => s + (e.nutrients.fiber_g ?? 0), 0);
  return entries
    .filter((e) => (e.nutrients.fiber_g ?? 0) > 0)
    .sort((a, b) => (b.nutrients.fiber_g ?? 0) - (a.nutrients.fiber_g ?? 0))
    .slice(0, limit)
    .map((e) => ({ entry: e, fiber: e.nutrients.fiber_g as number, share: total > 0 ? (e.nutrients.fiber_g as number) / total : 0 }));
}

/** Entries logged without any fiber value (unknown ≠ 0): shown so totals aren't over-trusted. */
export function unknownFiberCount(entries: { nutrients: { fiber_g: number | null; energy_kcal: number | null } }[]): number {
  return entries.filter((e) => e.nutrients.fiber_g === null && (e.nutrients.energy_kcal ?? 0) > 0).length;
}

/**
 * Common high-fiber foods with approximate USDA FoodData Central values per typical serving.
 * Tapping one searches USDA so the logged numbers come from the database, not this list.
 */
export const HIGH_FIBER_FOODS: { name: string; query: string; serving: string; fiberG: number; kcal: number }[] = [
  { name: "Lentils, cooked", query: "lentils boiled", serving: "1 cup (198 g)", fiberG: 15.6, kcal: 230 },
  { name: "Black beans, cooked", query: "black beans boiled", serving: "1 cup (172 g)", fiberG: 15, kcal: 227 },
  { name: "Chickpeas, cooked", query: "chickpeas boiled", serving: "1 cup (164 g)", fiberG: 12.5, kcal: 269 },
  { name: "Chia seeds", query: "chia seeds", serving: "1 oz (28 g)", fiberG: 9.8, kcal: 138 },
  { name: "Green peas, cooked", query: "peas green boiled", serving: "1 cup (160 g)", fiberG: 8.8, kcal: 134 },
  { name: "Raspberries", query: "raspberries raw", serving: "1 cup (123 g)", fiberG: 8, kcal: 64 },
  { name: "Avocado", query: "avocado raw", serving: "½ fruit (100 g)", fiberG: 6.7, kcal: 160 },
  { name: "Pear", query: "pear raw", serving: "1 medium (178 g)", fiberG: 5.5, kcal: 101 },
  { name: "Broccoli, cooked", query: "broccoli boiled", serving: "1 cup (156 g)", fiberG: 5.1, kcal: 55 },
  { name: "Apple, with skin", query: "apple raw with skin", serving: "1 medium (182 g)", fiberG: 4.4, kcal: 95 },
  { name: "Rolled oats", query: "oats rolled dry", serving: "½ cup dry (40 g)", fiberG: 4, kcal: 150 },
  { name: "Almonds", query: "almonds", serving: "1 oz (28 g)", fiberG: 3.5, kcal: 164 },
];
