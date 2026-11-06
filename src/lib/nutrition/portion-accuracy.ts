/** Scoreboard maths for the portion accuracy test. Pure and unit-tested. */

export interface PortionSample {
  mealId: string;
  itemName: string;
  category: string | null;
  aiG: number | null;
  depthG: number | null;
  actualG: number | null;
  createdAt?: string;
}

export interface MethodStats {
  n: number;
  /** mean absolute percentage error, 0.25 = 25 % */
  mape: number | null;
  /** median of estimate ÷ actual; 1.2 = overestimates by 20 % */
  bias: number | null;
  /** share of estimates within ±20 % of the real weight */
  within20: number | null;
}

export type Verdict = "need_more" | "depth_better" | "ai_better" | "similar";

export interface Scoreboard {
  items: { ai: MethodStats; depth: MethodStats; blend: MethodStats; paired: number };
  totals: { ai: MethodStats; depth: MethodStats; paired: number };
  byCategory: { category: string; ai: MethodStats; depth: MethodStats }[];
  verdict: Verdict;
  mealsWeighed: number;
  minSamples: number;
}

export const MIN_SAMPLES = 8;
export const TOTAL_KEY = "__total__";

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function stats(pairs: { est: number; actual: number }[]): MethodStats {
  const ok = pairs.filter((p) => p.actual > 0 && p.est >= 0 && Number.isFinite(p.est));
  if (!ok.length) return { n: 0, mape: null, bias: null, within20: null };
  const ape = ok.map((p) => Math.abs(p.est - p.actual) / p.actual);
  return {
    n: ok.length,
    mape: ape.reduce((a, b) => a + b, 0) / ok.length,
    bias: median(ok.map((p) => p.est / p.actual)),
    within20: ok.filter((_, i) => ape[i] <= 0.2).length / ok.length,
  };
}

const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function scoreboard(samples: PortionSample[], minSamples = MIN_SAMPLES): Scoreboard {
  const measured = samples.filter((s) => num(s.actualG) && s.actualG! > 0);
  const items = measured.filter((s) => s.itemName !== TOTAL_KEY);
  const totals = measured.filter((s) => s.itemName === TOTAL_KEY);
  // Compare methods on the SAME items so one method can't look better by skipping hard foods.
  const paired = items.filter((s) => num(s.aiG) && num(s.depthG));
  const pairedTotals = totals.filter((s) => num(s.aiG) && num(s.depthG));

  const pick = (rows: PortionSample[], k: "aiG" | "depthG") => rows.map((s) => ({ est: s[k] as number, actual: s.actualG as number }));
  const ai = stats(pick(paired, "aiG"));
  const depth = stats(pick(paired, "depthG"));
  const blend = stats(paired.map((s) => ({ est: ((s.aiG as number) + (s.depthG as number)) / 2, actual: s.actualG as number })));

  const cats = Array.from(new Set(paired.map((s) => s.category ?? "other"))).sort();
  const byCategory = cats.map((category) => {
    const rows = paired.filter((s) => (s.category ?? "other") === category);
    return { category, ai: stats(pick(rows, "aiG")), depth: stats(pick(rows, "depthG")) };
  });

  let verdict: Verdict = "need_more";
  if (paired.length >= minSamples && ai.mape !== null && depth.mape !== null) {
    if (depth.mape < ai.mape * 0.85) verdict = "depth_better";
    else if (depth.mape > ai.mape * 1.15) verdict = "ai_better";
    else verdict = "similar";
  }

  return {
    items: { ai, depth, blend, paired: paired.length },
    totals: { ai: stats(pick(pairedTotals, "aiG")), depth: stats(pick(pairedTotals, "depthG")), paired: pairedTotals.length },
    byCategory,
    verdict,
    mealsWeighed: new Set(measured.map((s) => s.mealId)).size,
    minSamples,
  };
}

/** "My usual portions": exponential moving average so recent habits count more. */
export function blendUsual(prev: number | null | undefined, next: number): number {
  if (!num(prev) || prev <= 0) return Math.round(next);
  return Math.round(prev * 0.6 + next * 0.4);
}

export function portionKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/** Show a "you usually have X g" hint only when it is meaningfully different and well-established. */
export function usualHint(usual: { grams: number; samples: number } | undefined, currentG: number | null): number | null {
  if (!usual || usual.samples < 2 || !num(currentG) || currentG <= 0) return null;
  return Math.abs(usual.grams - currentG) / currentG >= 0.15 ? usual.grams : null;
}
