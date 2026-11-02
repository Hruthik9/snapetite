import "server-only";
import { env } from "../env";
import { TTLCache, fetchJson } from "./cache";
import { completeness, emptyNutrients, type NutrientKey, type Nutrients } from "@/lib/nutrition/nutrients";
import { scaleNutrients, type Portion } from "@/lib/nutrition/engine";
import { parseUnit } from "@/lib/nutrition/units";
import type { FoodCandidate } from "@/lib/types";

/** USDA FoodData Central client (public domain, CC0). https://fdc.nal.usda.gov/api-guide */

/** FDC nutrient ids → canonical keys. Values in FDC are per 100 g (or ml for some branded beverages). */
const NUTRIENT_IDS: Record<number, NutrientKey> = {
  1008: "energy_kcal",
  1003: "protein_g",
  1004: "fat_g",
  1005: "carbs_g",
  1079: "fiber_g",
  2000: "sugars_g",
  1063: "sugars_g",
  1235: "added_sugars_g",
  1258: "sat_fat_g",
  1257: "trans_fat_g",
  1253: "cholesterol_mg",
  1093: "sodium_mg",
  1087: "calcium_mg",
  1089: "iron_mg",
  1092: "potassium_mg",
  1114: "vitamin_d_mcg",
  1018: "alcohol_g",
};
const ATWATER_KCAL = [2047, 2048];
const VITD_IU = 1110;

interface FdcNutrient {
  nutrientId?: number;
  unitName?: string;
  value?: number;
  amount?: number;
  nutrient?: { id: number; unitName: string };
}
interface FdcPortion {
  gramWeight?: number;
  amount?: number;
  modifier?: string;
  portionDescription?: string;
  measureUnit?: { name?: string; abbreviation?: string };
  disseminationText?: string;
}
interface FdcFood {
  fdcId: number;
  description: string;
  dataType: string;
  brandOwner?: string;
  brandName?: string;
  gtinUpc?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  packageWeight?: string;
  ingredients?: string;
  foodNutrients?: FdcNutrient[];
  foodPortions?: FdcPortion[];
  foodMeasures?: FdcPortion[];
  foodCategory?: string | { description?: string };
  brandedFoodCategory?: string;
  labelNutrients?: Record<string, { value?: number }>;
}

const detailCache = new TTLCache<FoodCandidate | null>(24 * 60 * 60 * 1000);
const searchCache = new TTLCache<FoodCandidate[]>(60 * 60 * 1000);

export function fdcPer100(list: FdcNutrient[] | undefined): Nutrients {
  const n = emptyNutrients();
  let atwater: number | null = null;
  let vitDIU: number | null = null;
  for (const fn of list ?? []) {
    const id = fn.nutrientId ?? fn.nutrient?.id;
    const unit = (fn.unitName ?? fn.nutrient?.unitName ?? "").toUpperCase();
    const v = fn.value ?? fn.amount;
    if (id === undefined || typeof v !== "number" || !Number.isFinite(v) || v < 0) continue;
    if (ATWATER_KCAL.includes(id) && unit === "KCAL") atwater = atwater ?? v;
    if (id === VITD_IU) vitDIU = v;
    const key = NUTRIENT_IDS[id];
    if (!key) continue;
    if (key === "energy_kcal" && unit !== "KCAL") continue; // skip kJ rows
    if (key === "sugars_g" && n.sugars_g !== null) continue; // prefer first total-sugars row
    n[key] = v;
  }
  if (n.energy_kcal === null && atwater !== null) n.energy_kcal = atwater;
  if (n.vitamin_d_mcg === null && vitDIU !== null) n.vitamin_d_mcg = vitDIU / 40;
  return n;
}

function portionsFrom(f: FdcFood): Portion[] {
  const out: Portion[] = [];
  for (const p of [...(f.foodPortions ?? []), ...(f.foodMeasures ?? [])]) {
    if (!p.gramWeight || p.gramWeight <= 0) continue;
    const text = p.disseminationText || p.portionDescription || "";
    const m = text.match(/^([\d./]+)?\s*([a-zA-Z .]+)/);
    const unitRaw =
      (p.measureUnit?.name && p.measureUnit.name !== "undetermined" ? p.measureUnit.name : null) ??
      p.modifier?.split(/[ ,(]/)[0] ??
      m?.[2]?.trim().split(" ")[0];
    const unit = parseUnit(unitRaw ?? "");
    if (!unit || unit === "g" || unit === "serving" || unit === "package") continue;
    let amount = p.amount ?? 1;
    if (!p.amount && m?.[1]) {
      const [a, b] = m[1].split("/").map(Number);
      amount = b ? a / b : a;
    }
    if (!(amount > 0)) continue;
    if (!out.some((o) => o.unit === unit)) out.push({ unit, amount, grams: p.gramWeight });
  }
  return out;
}

function categoryOf(f: FdcFood): string | null {
  if (typeof f.foodCategory === "string") return f.foodCategory;
  return f.foodCategory?.description ?? f.brandedFoodCategory ?? null;
}

export function fdcToCandidate(f: FdcFood): FoodCandidate {
  const per = fdcPer100(f.foodNutrients);
  const isBranded = f.dataType === "Branded";
  const unitRaw = (f.servingSizeUnit ?? "g").toLowerCase();
  const basisUnit: "g" | "ml" = unitRaw === "ml" || unitRaw === "mlt" ? "ml" : "g";
  const serving = isBranded && f.servingSize && f.servingSize > 0 ? f.servingSize : 100;
  const name = f.description.replace(/\s+/g, " ").trim();
  return {
    key: `usda:${f.fdcId}`,
    origin: "external",
    sourceCode: "usda",
    sourceRecordId: String(f.fdcId),
    sourceUrl: `https://fdc.nal.usda.gov/food-details/${f.fdcId}/nutrients`,
    name: isBranded ? titleCase(name) : name,
    brand: f.brandName || f.brandOwner || null,
    imageUrl: null,
    barcode: f.gtinUpc ?? null,
    basis: {
      servingSize: serving,
      servingUnit: basisUnit,
      servingLabel: isBranded ? f.householdServingFullText ?? `${serving} ${basisUnit}` : "100 g",
      servingSizeG: basisUnit === "g" ? serving : null,
      servingSizeMl: basisUnit === "ml" ? serving : null,
      servingsPerContainer: null,
      portions: portionsFrom(f),
      nutrients: scaleNutrients(per, serving / 100),
    },
    verification: "database",
    confidence: null,
    completeness: completeness(per),
    ingredientsText: f.ingredients ?? null,
    allergens: [],
    category: categoryOf(f),
    retrievedAt: new Date().toISOString(),
    dataType: f.dataType,
  };
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

const key = () => encodeURIComponent(env().USDA_API_KEY);

export type UsdaDataType = "Foundation" | "SR Legacy" | "Survey (FNDDS)" | "Branded";

export async function usdaSearch(
  query: string,
  opts: { pageSize?: number; dataTypes?: UsdaDataType[] } = {},
): Promise<FoodCandidate[]> {
  const dataTypes = opts.dataTypes ?? ["Foundation", "SR Legacy", "Survey (FNDDS)", "Branded"];
  const ck = `${query}|${dataTypes.join(",")}|${opts.pageSize ?? 15}`;
  const hit = searchCache.get(ck);
  if (hit) return hit;
  const data = await fetchJson<{ foods?: FdcFood[] }>("usda", `${env().USDA_BASE_URL}/foods/search?api_key=${key()}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, dataType: dataTypes, pageSize: opts.pageSize ?? 15 }),
    timeoutMs: 8000,
  });
  const out = (data?.foods ?? []).map(fdcToCandidate).filter((c) => c.basis.nutrients.energy_kcal !== null);
  searchCache.set(ck, out);
  return out;
}

/** Full record incl. household portions (used whenever a USDA food is logged or matched). */
export async function usdaFood(fdcId: string): Promise<FoodCandidate | null> {
  if (!/^\d{1,10}$/.test(fdcId)) return null;
  const hit = detailCache.get(fdcId);
  if (hit !== undefined) return hit;
  const f = await fetchJson<FdcFood>("usda", `${env().USDA_BASE_URL}/food/${fdcId}?api_key=${key()}`, { timeoutMs: 8000 });
  let c = f ? fdcToCandidate(f) : null;
  // Branded label values per serving are the manufacturer's numbers; prefer them when present.
  if (c && f?.dataType === "Branded" && f.labelNutrients && f.servingSize) {
    const ln = f.labelNutrients;
    const v = (k: string) => (typeof ln[k]?.value === "number" ? (ln[k]!.value as number) : null);
    const label = { ...c.basis.nutrients };
    const map: [string, NutrientKey][] = [
      ["calories", "energy_kcal"], ["protein", "protein_g"], ["fat", "fat_g"], ["carbohydrates", "carbs_g"],
      ["fiber", "fiber_g"], ["sugars", "sugars_g"], ["addedSugar", "added_sugars_g"], ["saturatedFat", "sat_fat_g"],
      ["transFat", "trans_fat_g"], ["cholesterol", "cholesterol_mg"], ["sodium", "sodium_mg"],
      ["calcium", "calcium_mg"], ["iron", "iron_mg"], ["potassium", "potassium_mg"],
    ];
    for (const [k, nk] of map) if (v(k) !== null) label[nk] = v(k);
    c = { ...c, sourceCode: "usda", basis: { ...c.basis, nutrients: label } };
  }
  detailCache.set(fdcId, c);
  return c;
}

export async function usdaByBarcode(gtinVariants: string[]): Promise<FoodCandidate | null> {
  for (const code of gtinVariants) {
    const results = await usdaSearch(code, { dataTypes: ["Branded"], pageSize: 5 });
    const exact = results.find((r) => r.barcode && r.barcode.replace(/^0+/, "") === code.replace(/^0+/, ""));
    if (exact) return (await usdaFood(exact.sourceRecordId!)) ?? exact;
  }
  return null;
}
