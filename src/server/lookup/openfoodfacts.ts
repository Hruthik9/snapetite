import "server-only";
import { env } from "../env";
import { TTLCache, fetchJson } from "./cache";
import { completeness, emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { scaleNutrients } from "@/lib/nutrition/engine";
import type { FoodCandidate } from "@/lib/types";

/** Open Food Facts client (ODbL). https://openfoodfacts.github.io/openfoodfacts-server/api/ */

const FIELDS = [
  "code", "product_name", "product_name_en", "generic_name", "brands", "quantity", "product_quantity",
  "product_quantity_unit", "serving_size", "serving_quantity", "serving_quantity_unit", "nutriments",
  "image_front_url", "image_front_small_url", "ingredients_text", "ingredients_text_en", "allergens_tags",
  "categories", "no_nutrition_data", "nutrition_data_per",
].join(",");

interface OffProduct {
  code: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutriments?: Record<string, number | string | undefined>;
  image_front_url?: string;
  image_front_small_url?: string;
  ingredients_text?: string;
  ingredients_text_en?: string;
  allergens_tags?: string[];
  categories?: string;
  no_nutrition_data?: string | boolean;
}

const cache = new TTLCache<FoodCandidate | null>(6 * 60 * 60 * 1000);

const headers = () => ({ "User-Agent": env().OFF_USER_AGENT, Accept: "application/json" });

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** OFF stores *_100g values in grams for every nutrient; convert to our units. */
export function offPer100(nm: Record<string, unknown> | undefined): Nutrients {
  const n = emptyNutrients();
  if (!nm) return n;
  const g = (k: string) => num(nm[`${k}_100g`]);
  const kcal = g("energy-kcal");
  const kj = g("energy-kj") ?? (nm["energy_unit"] === "kJ" ? g("energy") : null);
  n.energy_kcal = kcal ?? (kj !== null ? kj / 4.184 : null);
  n.protein_g = g("proteins");
  n.carbs_g = g("carbohydrates");
  n.fat_g = g("fat");
  n.sat_fat_g = g("saturated-fat");
  n.trans_fat_g = g("trans-fat");
  n.fiber_g = g("fiber");
  n.sugars_g = g("sugars");
  n.added_sugars_g = g("added-sugars");
  const mg = (k: string) => (g(k) === null ? null : (g(k) as number) * 1000);
  n.cholesterol_mg = mg("cholesterol");
  n.sodium_mg = mg("sodium") ?? (g("salt") !== null ? ((g("salt") as number) / 2.5) * 1000 : null);
  n.calcium_mg = mg("calcium");
  n.iron_mg = mg("iron");
  n.potassium_mg = mg("potassium");
  n.vitamin_d_mcg = g("vitamin-d") === null ? null : (g("vitamin-d") as number) * 1e6;
  // alcohol is reported as % vol in OFF — not convertible to grams without density; leave unknown
  return n;
}

function isLiquid(p: OffProduct): boolean {
  const u = (p.serving_quantity_unit || p.product_quantity_unit || "").toLowerCase();
  if (u === "ml" || u === "l" || u === "cl") return true;
  return /\b\d+(\.\d+)?\s?(ml|cl|l|fl\.?\s?oz)\b/i.test(p.quantity ?? "");
}

export function offToCandidate(p: OffProduct): FoodCandidate | null {
  const name = (p.product_name_en || p.product_name || p.generic_name || "").trim();
  if (!name) return null;
  const per = offPer100(p.nutriments);
  const basisUnit: "g" | "ml" = isLiquid(p) ? "ml" : "g";
  const serving = num(p.serving_quantity);
  const pkg = num(p.product_quantity);
  const size = serving && serving > 0 ? serving : 100;
  const nutrients = scaleNutrients(per, size / 100);
  const comp = p.no_nutrition_data === "on" || p.no_nutrition_data === true ? 0 : completeness(per);
  return {
    key: `off:${p.code}`,
    origin: "external",
    sourceCode: "open_food_facts",
    sourceRecordId: p.code,
    sourceUrl: `https://world.openfoodfacts.org/product/${p.code}`,
    name,
    brand: p.brands?.split(",")[0]?.trim() || null,
    imageUrl: p.image_front_small_url || p.image_front_url || null,
    barcode: p.code,
    basis: {
      servingSize: size,
      servingUnit: basisUnit,
      servingLabel: serving ? p.serving_size ?? null : `100 ${basisUnit}`,
      servingSizeG: basisUnit === "g" ? size : null,
      servingSizeMl: basisUnit === "ml" ? size : null,
      servingsPerContainer: serving && pkg ? Math.round((pkg / serving) * 10) / 10 : null,
      portions: [],
      nutrients,
    },
    verification: "database",
    confidence: null,
    completeness: comp,
    ingredientsText: p.ingredients_text_en || p.ingredients_text || null,
    allergens: (p.allergens_tags ?? []).map((t) => t.replace(/^\w+:/, "")),
    category: p.categories?.split(",").at(-1)?.trim() || null,
    packageSize: pkg,
    packageUnit: p.product_quantity_unit || basisUnit,
    retrievedAt: new Date().toISOString(),
  };
}

export async function offByBarcode(code: string): Promise<FoodCandidate | null> {
  const hit = cache.get(code);
  if (hit !== undefined) return hit;
  const data = await fetchJson<{ status: number; product?: OffProduct }>(
    "open_food_facts",
    `${env().OFF_BASE_URL}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`,
    { headers: headers() },
  );
  const c = data && data.status === 1 && data.product ? offToCandidate({ ...data.product, code: data.product.code || code }) : null;
  cache.set(code, c);
  return c;
}

/** `country` (an OFF country tag such as "philippines") limits results to products sold there. */
export function offSearchUrl(query: string, pageSize = 10, country?: string | null): string {
  const filter = country ? `&tagtype_0=countries&tag_contains_0=contains&tag_0=${encodeURIComponent(country)}` : "";
  return `${env().OFF_BASE_URL}/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=${pageSize}${filter}&fields=${FIELDS}`;
}

export async function offSearch(query: string, pageSize = 10, country?: string | null): Promise<FoodCandidate[]> {
  const url = offSearchUrl(query, pageSize, country);
  const data = await fetchJson<{ products?: OffProduct[] }>("open_food_facts", url, { headers: headers(), timeoutMs: 6000 });
  return (data?.products ?? []).map(offToCandidate).filter((c): c is FoodCandidate => c !== null && c.completeness > 0);
}
