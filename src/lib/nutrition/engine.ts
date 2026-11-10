/**
 * NutritionCalculationService — deterministic nutrition math.
 * The AI never does arithmetic; every number the user sees is produced here.
 */
import { NUTRIENT_KEYS, NUTRIENT_META, emptyNutrients, type NutrientKey, type Nutrients } from "./nutrients";
import { isCount, isMass, isVolume, toGrams, toMl, type Unit } from "./units";

export interface Portion {
  unit: string; // e.g. "scoop", "slice", "cup"
  amount: number; // e.g. 1
  grams?: number; // weight of `amount` units
  ml?: number; // volume of `amount` units
}

/** Reference basis for a food: nutrients are given for one serving. */
export interface FoodBasis {
  servingSize: number;
  servingUnit: string;
  servingSizeG?: number | null;
  servingSizeMl?: number | null;
  servingsPerContainer?: number | null;
  densityGPerMl?: number | null;
  portions?: Portion[];
  nutrients: Nutrients; // per one serving
}

export class UnitConversionError extends Error {
  constructor(
    message: string,
    public readonly code: "needs_density" | "needs_serving_weight" | "needs_portion" | "needs_package" | "invalid_quantity",
  ) {
    super(message);
    this.name = "UnitConversionError";
  }
}

/** Grams in one serving, if derivable without guessing. */
export function servingGrams(b: FoodBasis): number | null {
  if (b.servingSizeG && b.servingSizeG > 0) return b.servingSizeG;
  if (isMass(b.servingUnit)) return toGrams(b.servingSize, b.servingUnit);
  const ml = servingMl(b, false);
  if (ml !== null && b.densityGPerMl) return ml * b.densityGPerMl;
  return null;
}

/** Millilitres in one serving, if derivable without guessing. */
export function servingMl(b: FoodBasis, allowDensity = true): number | null {
  if (b.servingSizeMl && b.servingSizeMl > 0) return b.servingSizeMl;
  if (isVolume(b.servingUnit)) return toMl(b.servingSize, b.servingUnit);
  if (allowDensity && b.densityGPerMl) {
    const g = b.servingSizeG ?? (isMass(b.servingUnit) ? toGrams(b.servingSize, b.servingUnit) : null);
    if (g) return g / b.densityGPerMl;
  }
  return null;
}

export interface ResolvedQuantity {
  /** multiplier relative to one reference serving */
  servings: number;
  grams: number | null;
  ml: number | null;
}

/**
 * Convert a consumed quantity to a number of reference servings.
 * Throws UnitConversionError rather than guessing (e.g. volume → mass without density).
 */
export function resolveQuantity(b: FoodBasis, qty: number, unit: Unit | string): ResolvedQuantity {
  if (!Number.isFinite(qty) || qty <= 0) throw new UnitConversionError("Quantity must be positive", "invalid_quantity");
  if (!(b.servingSize > 0)) throw new UnitConversionError("Reference serving must be positive", "invalid_quantity");
  const sg = servingGrams(b);
  const sml = servingMl(b);
  const withAmounts = (servings: number): ResolvedQuantity => ({
    servings,
    grams: sg !== null ? servings * sg : null,
    ml: sml !== null ? servings * sml : null,
  });

  if (unit === "serving") return withAmounts(qty);

  if (unit === "package") {
    if (!b.servingsPerContainer) throw new UnitConversionError("Servings per package unknown", "needs_package");
    return withAmounts(qty * b.servingsPerContainer);
  }

  // Same unit as the reference serving (covers count units like "bar" with servingUnit "bar").
  if (unit === b.servingUnit) return withAmounts(qty / b.servingSize);

  if (isMass(unit)) {
    const g = toGrams(qty, unit);
    if (sg === null) {
      throw new UnitConversionError(
        isVolume(b.servingUnit)
          ? "This food is measured by volume. Add a density or serving weight to log it by weight."
          : "Serving weight unknown for this food.",
        isVolume(b.servingUnit) ? "needs_density" : "needs_serving_weight",
      );
    }
    return { servings: g / sg, grams: g, ml: sml !== null ? (g / sg) * sml : null };
  }

  if (isVolume(unit)) {
    const ml = toMl(qty, unit);
    if (sml !== null) return { servings: ml / sml, grams: sg !== null ? (ml / sml) * sg : null, ml };
    // a portion may define this volume unit by weight (e.g. 1 cup = 30 g cereal)
    const p = findPortion(b, unit);
    if (p) return fromPortion(b, p, qty);
    throw new UnitConversionError(
      "This food is measured by weight. A food-specific density is needed to log it by volume.",
      "needs_density",
    );
  }

  const portion = findPortion(b, unit);
  if (portion) return fromPortion(b, portion, qty);

  if (isCount(unit)) throw new UnitConversionError(`No "${unit}" size defined for this food.`, "needs_portion");
  throw new UnitConversionError(`Unsupported unit "${unit}".`, "needs_portion");
}

function findPortion(b: FoodBasis, unit: string): Portion | undefined {
  return b.portions?.find((p) => p.unit === unit && p.amount > 0 && ((p.grams ?? 0) > 0 || (p.ml ?? 0) > 0));
}

function fromPortion(b: FoodBasis, p: Portion, qty: number): ResolvedQuantity {
  const units = qty / p.amount;
  if (p.grams) {
    const g = units * p.grams;
    const sg = servingGrams(b);
    if (sg === null) throw new UnitConversionError("Serving weight unknown for this food.", "needs_serving_weight");
    return { servings: g / sg, grams: g, ml: null };
  }
  const ml = units * (p.ml as number);
  const sml = servingMl(b);
  if (sml === null) throw new UnitConversionError("Serving volume unknown for this food.", "needs_density");
  return { servings: ml / sml, grams: null, ml };
}

/** Null-preserving proportional scaling. */
export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) out[k] = n[k] === null ? null : (n[k] as number) * factor;
  return out;
}

export interface SumResult {
  totals: Nutrients;
  /** keys for which at least one item was unknown — totals are a lower bound */
  partial: NutrientKey[];
}

/** Sum nutrient sets. Unknown values are not treated as zero; affected keys are reported. */
export function sumNutrients(list: Nutrients[]): SumResult {
  const totals = emptyNutrients();
  const partial: NutrientKey[] = [];
  for (const k of NUTRIENT_KEYS) {
    let sum = 0;
    let known = 0;
    for (const n of list) {
      if (n[k] !== null) {
        sum += n[k] as number;
        known++;
      }
    }
    totals[k] = known === 0 ? null : sum;
    if (known > 0 && known < list.length) partial.push(k);
  }
  return { totals, partial };
}

export interface ComputedPortion extends ResolvedQuantity {
  nutrients: Nutrients;
}

/** consumed quantity / reference serving × nutrient value, for every nutrient. */
export function computeForQuantity(b: FoodBasis, qty: number, unit: Unit | string): ComputedPortion {
  const r = resolveQuantity(b, qty, unit);
  return { ...r, nutrients: scaleNutrients(b.nutrients, r.servings) };
}

/** Per 100 g (preferred) or per 100 ml representation, when derivable. */
export function per100(b: FoodBasis): { basis: "g" | "ml"; nutrients: Nutrients } | null {
  const g = servingGrams(b);
  if (g) return { basis: "g", nutrients: scaleNutrients(b.nutrients, 100 / g) };
  const ml = servingMl(b);
  if (ml) return { basis: "ml", nutrients: scaleNutrients(b.nutrients, 100 / ml) };
  return null;
}

/** Build a basis from a per-100 g record (USDA / Open Food Facts style). */
export function basisFromPer100(per: Nutrients, basis: "g" | "ml", servingSize = 100): FoodBasis {
  return {
    servingSize,
    servingUnit: basis,
    servingSizeG: basis === "g" ? servingSize : null,
    servingSizeMl: basis === "ml" ? servingSize : null,
    nutrients: scaleNutrients(per, servingSize / 100),
  };
}

// ---------------------------------------------------------------- rounding

export function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  // add epsilon in the direction of the sign to avoid 1.005 → 1.00 binary artefacts
  return Math.round((v + Math.sign(v) * Number.EPSILON) * f) / f;
}

/** Display rounding. Storage keeps full precision so totals are summed before rounding (no drift). */
export function roundNutrient(key: NutrientKey, v: number | null): number | null {
  if (v === null) return null;
  return roundTo(v, NUTRIENT_META[key].decimals);
}

export function roundNutrients(n: Nutrients): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) out[k] = roundNutrient(k, n[k]);
  return out;
}

// ---------------------------------------------------------------- QC

export interface EnergyCheck {
  status: "ok" | "warn" | "insufficient";
  statedKcal: number | null;
  derivedKcal: number | null;
  /** (stated - derived) / derived */
  deltaPct: number | null;
  message?: string;
}

/**
 * Compare stated calories to Atwater-derived energy (4/4/9/7). Fiber may be counted
 * at ~2 kcal/g on US labels, so the acceptable band spans both conventions plus label
 * rounding tolerance (calories are rounded to 5/10 kcal, macros to 0.5–1 g).
 */
export function checkEnergy(n: Nutrients): EnergyCheck {
  const { energy_kcal: stated, protein_g: p, carbs_g: c, fat_g: f } = n;
  if (stated === null || p === null || c === null || f === null) {
    return { status: "insufficient", statedKcal: stated, derivedKcal: null, deltaPct: null };
  }
  const alcohol = n.alcohol_g ?? 0;
  const fiber = n.fiber_g ?? 0;
  const high = 4 * p + 4 * c + 9 * f + 7 * alcohol; // fiber counted as 4
  const low = 4 * p + 4 * Math.max(c - fiber, 0) + 2 * fiber + 9 * f + 7 * alcohol;
  const derived = (high + low) / 2;
  // tolerance: 20% (regulatory label tolerance) + absolute rounding allowance
  const rounding = 10 + 0.5 * 4 + 0.5 * 4 + 0.5 * 9;
  const lo = low * 0.8 - rounding;
  const hi = high * 1.2 + rounding;
  const deltaPct = derived > 0 ? (stated - derived) / derived : null;
  if (stated >= lo && stated <= hi) return { status: "ok", statedKcal: stated, derivedKcal: derived, deltaPct };
  return {
    status: "warn",
    statedKcal: stated,
    derivedKcal: derived,
    deltaPct,
    message: `Calories (${Math.round(stated)} kcal) don't match the macros (~${Math.round(derived)} kcal). Check for an OCR or entry error.`,
  };
}

// ---------------------------------------------------------------- recipes

export interface RecipeIngredientInput {
  nutrients: Nutrients; // for the quantity used
  grams: number | null;
}

export interface RecipeTotals {
  totals: Nutrients;
  perServing: Nutrients;
  partial: NutrientKey[];
  rawWeightG: number | null;
  /** grams of cooked food per serving when cooked weight is known, else raw */
  servingWeightG: number | null;
}

export function computeRecipe(
  ingredients: RecipeIngredientInput[],
  servings: number,
  cookedWeightG?: number | null,
): RecipeTotals {
  if (!(servings > 0)) throw new UnitConversionError("Servings must be positive", "invalid_quantity");
  const { totals, partial } = sumNutrients(ingredients.map((i) => i.nutrients));
  const allWeighed = ingredients.length > 0 && ingredients.every((i) => i.grams !== null);
  const rawWeightG = allWeighed ? ingredients.reduce((s, i) => s + (i.grams as number), 0) : null;
  const totalWeight = cookedWeightG && cookedWeightG > 0 ? cookedWeightG : rawWeightG;
  return {
    totals,
    perServing: scaleNutrients(totals, 1 / servings),
    partial,
    rawWeightG,
    servingWeightG: totalWeight !== null ? totalWeight / servings : null,
  };
}

/** Basis for logging a saved recipe: 1 serving, optionally weighable by cooked weight. */
export function recipeBasis(r: { totals: Nutrients; servings: number; cookedWeightG?: number | null; rawWeightG?: number | null }): FoodBasis {
  const w = r.cookedWeightG && r.cookedWeightG > 0 ? r.cookedWeightG : (r.rawWeightG ?? null);
  return {
    servingSize: 1,
    servingUnit: "serving",
    servingSizeG: w ? w / r.servings : null,
    servingsPerContainer: r.servings, // "package" = whole recipe
    nutrients: scaleNutrients(r.totals, 1 / r.servings),
  };
}

/**
 * Same amount of food expressed in another unit (e.g. 103 g milk → 100 ml), rounded for display:
 * whole numbers for g/ml, one decimal for oz / fl oz, two for cups and other units.
 * Throws UnitConversionError when either unit can't be resolved for this food.
 */
export function convertQuantity(b: FoodBasis, qty: number, from: Unit | string, to: Unit | string): number {
  const servings = resolveQuantity(b, qty, from).servings;
  const perOne = resolveQuantity(b, 1, to).servings;
  const v = servings / perOne;
  const digits = to === "g" || to === "ml" ? 0 : to === "oz" || to === "fl_oz" ? 1 : 2;
  const f = 10 ** digits;
  return Math.max(1 / f, Math.round(v * f) / f);
}
