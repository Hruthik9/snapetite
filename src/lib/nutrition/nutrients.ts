/** Canonical nutrient model shared by DB, engine, AI schemas and UI. */

export const NUTRIENT_KEYS = [
  "energy_kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "sat_fat_g",
  "trans_fat_g",
  "cholesterol_mg",
  "sodium_mg",
  "fiber_g",
  "sugars_g",
  "added_sugars_g",
  "vitamin_d_mcg",
  "calcium_mg",
  "iron_mg",
  "potassium_mg",
  "alcohol_g",
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
/** null = unknown. Never coerce unknown to 0. */
export type Nutrients = Record<NutrientKey, number | null>;

export const CORE_KEYS: NutrientKey[] = ["energy_kcal", "protein_g", "carbs_g", "fat_g"];
export const LABEL_KEYS: NutrientKey[] = [
  "energy_kcal",
  "fat_g",
  "sat_fat_g",
  "trans_fat_g",
  "cholesterol_mg",
  "sodium_mg",
  "carbs_g",
  "fiber_g",
  "sugars_g",
  "added_sugars_g",
  "protein_g",
  "vitamin_d_mcg",
  "calcium_mg",
  "iron_mg",
  "potassium_mg",
];

export interface NutrientMeta {
  key: NutrientKey;
  label: string;
  short: string;
  unit: "kcal" | "g" | "mg" | "mcg";
  /** decimals used for display rounding */
  decimals: number;
  indent?: boolean;
}

export const NUTRIENT_META: Record<NutrientKey, NutrientMeta> = {
  energy_kcal: { key: "energy_kcal", label: "Calories", short: "kcal", unit: "kcal", decimals: 0 },
  fat_g: { key: "fat_g", label: "Total fat", short: "Fat", unit: "g", decimals: 1 },
  sat_fat_g: { key: "sat_fat_g", label: "Saturated fat", short: "Sat fat", unit: "g", decimals: 1, indent: true },
  trans_fat_g: { key: "trans_fat_g", label: "Trans fat", short: "Trans", unit: "g", decimals: 1, indent: true },
  cholesterol_mg: { key: "cholesterol_mg", label: "Cholesterol", short: "Chol", unit: "mg", decimals: 0 },
  sodium_mg: { key: "sodium_mg", label: "Sodium", short: "Sodium", unit: "mg", decimals: 0 },
  carbs_g: { key: "carbs_g", label: "Total carbohydrates", short: "Carbs", unit: "g", decimals: 1 },
  fiber_g: { key: "fiber_g", label: "Dietary fiber", short: "Fiber", unit: "g", decimals: 1, indent: true },
  sugars_g: { key: "sugars_g", label: "Total sugars", short: "Sugar", unit: "g", decimals: 1, indent: true },
  added_sugars_g: { key: "added_sugars_g", label: "Added sugars", short: "Added", unit: "g", decimals: 1, indent: true },
  protein_g: { key: "protein_g", label: "Protein", short: "Protein", unit: "g", decimals: 1 },
  vitamin_d_mcg: { key: "vitamin_d_mcg", label: "Vitamin D", short: "Vit D", unit: "mcg", decimals: 1 },
  calcium_mg: { key: "calcium_mg", label: "Calcium", short: "Ca", unit: "mg", decimals: 0 },
  iron_mg: { key: "iron_mg", label: "Iron", short: "Fe", unit: "mg", decimals: 1 },
  potassium_mg: { key: "potassium_mg", label: "Potassium", short: "K", unit: "mg", decimals: 0 },
  alcohol_g: { key: "alcohol_g", label: "Alcohol", short: "Alcohol", unit: "g", decimals: 1 },
};

export function emptyNutrients(): Nutrients {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, null])) as Nutrients;
}

/** Accepts any partial record; drops non-finite / negative values to null. */
export function normalizeNutrients(input: Partial<Record<string, unknown>> | null | undefined): Nutrients {
  const out = emptyNutrients();
  if (!input) return out;
  for (const k of NUTRIENT_KEYS) {
    const v = input[k];
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    out[k] = typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  }
  return out;
}

/** Pick nutrient columns off a DB row (snake_case). */
export function nutrientsFromRow(row: Record<string, unknown>): Nutrients {
  return normalizeNutrients(row as Partial<Record<string, unknown>>);
}

export function completeness(n: Nutrients, keys: NutrientKey[] = LABEL_KEYS): number {
  const known = keys.filter((k) => n[k] !== null).length;
  return Math.round((known / keys.length) * 100) / 100;
}

export function hasCore(n: Nutrients): boolean {
  return CORE_KEYS.every((k) => n[k] !== null);
}
