import { isMass, isVolume } from "./units";

/**
 * Typical densities (g/ml) for common liquids and semi-liquids, used ONLY when a food record
 * has no density of its own — so milk logged in ml can be converted to grams (and back).
 * Values are typical, within ~1–3 % for these foods. Anything not listed still requires a
 * food-specific density (we don't guess for solids).
 */
const TYPICAL: { re: RegExp; density: number; label: string }[] = [
  { re: /\bice cream\b|\bfrozen yogh?urt\b/i, density: 0, label: "" }, // solids-ish: never assume
  { re: /\b(olive|vegetable|canola|coconut|sesame|sunflower|avocado|mustard|peanut|cooking)?\s*oil\b/i, density: 0.92, label: "oil" },
  { re: /\bhoney\b/i, density: 1.42, label: "honey" },
  { re: /\b(maple |agave |golden )?syrup\b/i, density: 1.33, label: "syrup" },
  { re: /\b(protein )?shake\b|\bsmoothie\b/i, density: 1.05, label: "shake" },
  { re: /\bmilk\b|\bkefir\b|\bbuttermilk\b|\blassi\b/i, density: 1.03, label: "milk" },
  { re: /\bhalf[- ]and[- ]half\b|\b(heavy|whipping|single|double|light|sour) cream\b|\bcreamer\b/i, density: 1.01, label: "cream" },
  { re: /\byogh?urt\b|\bcurd\b|\bskyr\b/i, density: 1.05, label: "yogurt" },
  { re: /\bjuice\b|\blemonade\b|\bnectar\b/i, density: 1.04, label: "juice" },
  { re: /\bsoda\b|\bcola\b|\bsoft drink\b|\bsports drink\b|\benergy drink\b/i, density: 1.04, label: "soft drink" },
  { re: /\bbeer\b|\bcider\b/i, density: 1.01, label: "beer" },
  { re: /\bwine\b/i, density: 0.99, label: "wine" },
  { re: /\b(vodka|whisk(e)?y|rum|gin|tequila|brandy|liquor|spirit)s?\b/i, density: 0.95, label: "spirits" },
  { re: /\b(water|coffee|espresso|americano|tea|broth|stock|soup|latte|cappuccino|kombucha)\b/i, density: 1.0, label: "water-based drink" },
];

export function typicalDensity(name: string | null | undefined): { density: number; label: string } | null {
  if (!name) return null;
  for (const t of TYPICAL) if (t.re.test(name)) return t.density > 0 ? { density: t.density, label: t.label } : null;
  return null;
}

interface DensityBasis {
  servingUnit: string;
  servingSizeG?: number | null;
  servingSizeMl?: number | null;
  densityGPerMl?: number | null;
}

/**
 * If the food is a known liquid and the record can express only weight or only volume,
 * fill in a typical density. Returns the same object when nothing changes.
 */
export function withTypicalDensity<T extends DensityBasis>(basis: T, name: string | null | undefined): T & { assumedDensity?: { density: number; label: string } } {
  if (basis.densityGPerMl && basis.densityGPerMl > 0) return basis;
  const hasMass = Boolean(basis.servingSizeG && basis.servingSizeG > 0) || isMass(basis.servingUnit);
  const hasVolume = Boolean(basis.servingSizeMl && basis.servingSizeMl > 0) || isVolume(basis.servingUnit);
  if (hasMass && hasVolume) return basis; // already convertible
  if (!hasMass && !hasVolume) return basis;
  const t = typicalDensity(name);
  if (!t) return basis;
  return { ...basis, densityGPerMl: t.density, assumedDensity: t };
}
