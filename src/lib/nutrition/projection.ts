/**
 * Goal-weight projection. Prefers the user's actual trend (least-squares slope over logged
 * weights) and falls back to their planned weekly rate. Never projects when moving away
 * from the goal or when the pace is negligible.
 */
export interface WeightPoint {
  date: string; // YYYY-MM-DD
  kg: number;
}

export interface Projection {
  method: "trend" | "plan";
  weeklyRateKg: number; // signed: negative = losing
  weeksLeft: number;
  etaDate: string; // YYYY-MM-DD
}

const DAY = 86_400_000;
const MIN_RATE = 0.05; // kg/week

export function trendKgPerWeek(points: WeightPoint[]): number | null {
  if (points.length < 3) return null;
  const xs = points.map((p) => Date.parse(p.date) / DAY);
  const span = Math.max(...xs) - Math.min(...xs);
  if (span < 10) return null; // need ~2 weeks of data for a meaningful slope
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = points.reduce((a, p) => a + p.kg, 0) / points.length;
  let num = 0;
  let den = 0;
  points.forEach((p, i) => {
    num += (xs[i] - mx) * (p.kg - my);
    den += (xs[i] - mx) ** 2;
  });
  return den === 0 ? null : (num / den) * 7;
}

export function projectGoal(opts: {
  currentKg: number | null | undefined;
  targetKg: number | null | undefined;
  weights: WeightPoint[];
  plannedWeeklyRateKg?: number | null;
  from?: Date;
}): Projection | null {
  const { currentKg, targetKg } = opts;
  if (!currentKg || !targetKg) return null;
  const diff = targetKg - currentKg;
  if (Math.abs(diff) < 0.2) return null; // already there
  const dir = Math.sign(diff);
  const ok = (r: number | null | undefined): r is number => typeof r === "number" && Math.sign(r) === dir && Math.abs(r) >= MIN_RATE;

  const trend = trendKgPerWeek(opts.weights);
  let method: Projection["method"];
  let rate: number;
  if (ok(trend)) {
    method = "trend";
    rate = trend;
  } else {
    const planned = opts.plannedWeeklyRateKg ? dir * Math.abs(opts.plannedWeeklyRateKg) : null;
    if (!ok(planned)) return null;
    method = "plan";
    rate = planned;
  }
  const weeksLeft = Math.abs(diff / rate);
  if (weeksLeft > 260) return null; // > 5 years: not a useful projection
  const eta = new Date((opts.from ?? new Date()).getTime() + weeksLeft * 7 * DAY);
  return { method, weeklyRateKg: rate, weeksLeft, etaDate: eta.toLocaleDateString("en-CA") };
}
