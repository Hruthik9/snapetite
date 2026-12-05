import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../log";
import { offByBarcode, offSearch } from "../lookup/openfoodfacts";
import { philfctSearch } from "../lookup/philfct";
import { translateFilipino } from "@/lib/nutrition/filipino";
import { REGIONS } from "@/lib/nutrition/region";
import { userRegion } from "./region";
import { usdaByBarcode, usdaSearch, type UsdaDataType } from "../lookup/usda";
import { signedUrls } from "../images";
import { basisFromNutritionRow, findByBarcode, getProduct } from "./food-library";
import { listDefaults } from "./food-defaults";
import { mentionsTerm } from "@/lib/nutrition/defaults";
import { withTypicalDensity } from "@/lib/nutrition/density";
import { lookupVariants, normalizeBarcode } from "@/lib/nutrition/barcode";
import { hasCore } from "@/lib/nutrition/nutrients";
import { per100 } from "@/lib/nutrition/engine";
import { ApiError, dbError } from "../http";
import type { BarcodeLookupResult, FoodCandidate, SourceConflict, SourceCode } from "@/lib/types";

/** Source hierarchy: lower = more trusted. */
export const SOURCE_PRIORITY: Record<SourceCode, number> = {
  user_verified: 1,
  manufacturer_label: 2,
  usda: 3,
  open_food_facts: 4,
  other_db: 5,
  user_entered: 6,
  ai_estimate: 7,
};

export function rankCandidates(list: FoodCandidate[]): FoodCandidate[] {
  return [...list].sort((a, b) => {
    // personal verified always first, then completeness-weighted source priority
    const pa = a.origin === "personal" ? 0 : SOURCE_PRIORITY[a.sourceCode];
    const pb = b.origin === "personal" ? 0 : SOURCE_PRIORITY[b.sourceCode];
    if (pa !== pb) return pa - pb;
    return b.completeness - a.completeness;
  });
}

/**
 * Detect significant disagreement between two records for the same product,
 * compared per 100 g/ml so different serving sizes don't cause false alarms.
 */
export function findConflicts(cands: FoodCandidate[]): SourceConflict[] {
  const out: SourceConflict[] = [];
  for (let i = 0; i < cands.length; i++) {
    for (let j = i + 1; j < cands.length; j++) {
      const a = per100(cands[i].basis);
      const b = per100(cands[j].basis);
      if (!a || !b || a.basis !== b.basis) continue;
      const fields: SourceConflict["fields"] = [];
      for (const [k, absTol] of [["energy_kcal", 15], ["protein_g", 2], ["carbs_g", 3], ["fat_g", 2]] as const) {
        const va = a.nutrients[k];
        const vb = b.nutrients[k];
        if (va === null || vb === null) continue;
        const diff = Math.abs(va - vb);
        const rel = diff / Math.max(va, vb, 1);
        if (diff > absTol && rel > 0.1) fields.push({ key: k, a: va, b: vb, diffPct: Math.round(rel * 100) });
      }
      if (fields.length) out.push({ a: cands[i].key, b: cands[j].key, fields });
    }
  }
  return out;
}

async function settle<T>(source: string, p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    log("warn", "lookup_source_failed", { source, err: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/**
 * Barcode flow: personal library first (instant), then Open Food Facts + USDA Branded in parallel.
 * Never merges records; conflicts are returned for the user to choose.
 */
export async function lookupBarcode(supabase: SupabaseClient, raw: string, format?: string | null): Promise<BarcodeLookupResult> {
  const nb = normalizeBarcode(raw, format);
  if (!nb) throw new ApiError(400, "invalid_barcode", "That doesn't look like a valid food barcode. Try scanning again.");

  const personal = await findByBarcode(supabase, nb.gtin);
  if (personal) {
    return { gtin: nb.gtin, barcode: nb.raw, personal, candidates: [], conflicts: [], needsLabel: false };
  }

  const variants = lookupVariants(nb);
  const failures: string[] = [];
  const [off, usda] = await Promise.all([
    settle("open_food_facts", offByBarcode(nb.lookup)).then((r) => (r === null ? null : r)),
    settle("usda", usdaByBarcode(variants)),
  ]);
  if (off === null) failures.push("open_food_facts");
  const candidates = rankCandidates([off, usda].filter((c): c is FoodCandidate => Boolean(c)));
  const usable = candidates.filter((c) => hasCore(c.basis.nutrients));
  const needsLabel = usable.length === 0;
  return {
    gtin: nb.gtin,
    barcode: nb.raw,
    personal: null,
    candidates,
    conflicts: findConflicts(usable),
    needsLabel,
    message: needsLabel
      ? "We couldn't find verified nutrition information for this product. Scan the nutrition facts label once to save it."
      : undefined,
  };
}

/** Concatenate candidate lists, keeping the first occurrence of each key. */
export function mergeUnique(...lists: FoodCandidate[][]): FoodCandidate[] {
  const seen = new Set<string>();
  const out: FoodCandidate[] = [];
  for (const l of lists) {
    for (const c of l) {
      if (seen.has(c.key)) continue;
      seen.add(c.key);
      out.push(c);
    }
  }
  return out;
}

export interface SearchResult {
  personal: FoodCandidate[];
  recipes: { id: string; name: string; servings: number; energyKcalPerServing: number | null; proteinG: number | null }[];
  meals: { id: string; name: string; energyKcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null }[];
  external: FoodCandidate[];
  failedSources: string[];
}

/** Unified search: personal (frequency-ranked) + recipes + USDA + Open Food Facts. */
export async function searchFoods(
  supabase: SupabaseClient,
  q: string,
  opts: { external?: boolean; generic?: boolean; limit?: number } = {},
): Promise<SearchResult> {
  const query = q.trim().slice(0, 100);
  const personalP = supabase.rpc("search_my_foods", { p_query: query, p_limit: opts.limit ?? 25 });
  const recipesP = query
    ? supabase.from("recipes").select("id, name, servings, energy_kcal, protein_g").is("archived_at", null).ilike("name", `%${query.replace(/[%_]/g, "")}%`).limit(10)
    : supabase.from("recipes").select("id, name, servings, energy_kcal, protein_g").is("archived_at", null).order("updated_at", { ascending: false }).limit(5);
  const safeQ = query.replace(/[%_,()]/g, "");
  const mealsP = safeQ
    ? supabase.from("meals").select("id, name, energy_kcal, protein_g, carbs_g, fat_g").eq("is_saved", true).ilike("name", `%${safeQ}%`).limit(10)
    : supabase.from("meals").select("id, name, energy_kcal, protein_g, carbs_g, fat_g").eq("is_saved", true).order("updated_at", { ascending: false }).limit(5);
  const wantExternal = opts.external !== false && query.length >= 2;
  const dataTypes: UsdaDataType[] = opts.generic ? ["Foundation", "SR Legacy", "Survey (FNDDS)"] : ["Foundation", "SR Legacy", "Survey (FNDDS)", "Branded"];
  const failed: string[] = [];
  const usdaP = wantExternal ? settle("usda", usdaSearch(query, { pageSize: 15, dataTypes })) : Promise.resolve([]);
  // Filipino food words ("kangkong", "bangus") → also search the English name so USDA records show up
  const english = wantExternal ? translateFilipino(query) : null;
  const englishP = english && english.toLowerCase() !== query.toLowerCase()
    ? settle("usda", usdaSearch(english, { pageSize: 6, dataTypes: ["Foundation", "SR Legacy", "Survey (FNDDS)"] }))
    : Promise.resolve([]);
  // users in the Philippines (etc.) see products sold there first
  const region = wantExternal && !opts.generic ? await userRegion(supabase) : null;
  const localP = region ? settle("open_food_facts", offSearch(query, 10, REGIONS[region].offCountry)) : Promise.resolve([]);
  const offP = wantExternal && !opts.generic ? settle("open_food_facts", offSearch(query, 10)) : Promise.resolve([]);

  const [personalR, recipesR, mealsR, usdaMain, offMain, defaults, translated, local] = await Promise.all([personalP, recipesP, mealsP, usdaP, offP, listDefaults(supabase), englishP, localP]);
  const philfctHits = wantExternal ? philfctSearch(query, 8) : [];
  const usda = usdaMain === null ? null : mergeUnique(translated ?? [], usdaMain);
  const off = offMain === null && local === null ? null : mergeUnique(local ?? [], offMain ?? []);
  if (personalR.error) dbError(personalR.error);
  if (usda === null) failed.push("usda");
  if (off === null) failed.push("open_food_facts");

  const rows = (personalR.data ?? []) as Record<string, unknown>[];
  const urls = await signedUrls(supabase, rows.map((r) => r.image_path as string));
  // The search RPC returns only headline macros; load full nutrition rows so the quantity sheet
  // knows serving volume, density, portions (e.g. "1 scoop") and every nutrient incl. fiber.
  const fullBasis = new Map<string, ReturnType<typeof basisFromNutritionRow>>();
  if (rows.length) {
    const { data: nrows } = await supabase.from("product_nutrition").select("*").in("product_id", rows.map((r) => r.product_id as string));
    for (const n of nrows ?? []) fullBasis.set(n.product_id as string, basisFromNutritionRow(n as Record<string, unknown>));
  }
  const personal: FoodCandidate[] = rows.map((r) => ({
    key: `p:${r.product_id}`,
    origin: "personal",
    productId: r.product_id as string,
    version: r.version as number,
    sourceCode: r.source_code as SourceCode,
    name: r.name as string,
    brand: (r.brand as string) ?? null,
    imageUrl: urls.get(r.image_path as string) ?? (r.external_image_url as string) ?? null,
    basis: withTypicalDensity(fullBasis.get(r.product_id as string) ?? {
      servingSize: r.serving_size as number,
      servingUnit: r.serving_unit as string,
      servingLabel: (r.serving_label as string) ?? null,
      servingSizeG: (r.serving_size_g as number) ?? null,
      nutrients: {
        energy_kcal: r.energy_kcal as number | null, protein_g: r.protein_g as number | null,
        carbs_g: r.carbs_g as number | null, fat_g: r.fat_g as number | null,
        sat_fat_g: null, trans_fat_g: null, cholesterol_mg: null, sodium_mg: null, fiber_g: null, sugars_g: null,
        added_sugars_g: null, vitamin_d_mcg: null, calcium_mg: null, iron_mg: null, potassium_mg: null, alcohol_g: null,
      },
    }, r.name as string),
    verification: r.verification as FoodCandidate["verification"],
    completeness: 1,
    isSaved: r.is_saved as boolean,
    isFavorite: r.is_favorite as boolean,
    useCount: r.use_count as number,
  }));

  // defaults: badge them, and when the query names a default's term, put that food first
  const termsByProduct = new Map<string, string[]>();
  for (const d of defaults) termsByProduct.set(d.productId, [...(termsByProduct.get(d.productId) ?? []), d.termKey]);
  for (const c of personal) if (c.productId && termsByProduct.has(c.productId)) c.defaultFor = termsByProduct.get(c.productId);
  if (query) {
    const hit = defaults.find((d) => mentionsTerm(query, d.termKey));
    if (hit) {
      const idx = personal.findIndex((c) => c.productId === hit.productId);
      if (idx > 0) personal.unshift(...personal.splice(idx, 1));
      if (idx === -1) {
        // e.g. "protein powder" → your "Gold Standard 100% Whey", even though the name doesn't contain the words
        const d = await getProduct(supabase, hit.productId).catch(() => null);
        if (d?.candidate) personal.unshift({ ...d.candidate, defaultFor: termsByProduct.get(hit.productId) });
      }
    }
  }

  // hide external records the user already imported
  const importedIds = new Set<string>();
  if (wantExternal) {
    const { data } = await supabase.from("product_nutrition").select("source_code, source_record_id").in("source_code", ["usda", "open_food_facts", "other_db"]).limit(500);
    for (const d of data ?? []) {
      const id = d.source_record_id as string;
      importedIds.add(d.source_code === "usda" ? `usda:${id}` : d.source_code === "open_food_facts" ? `off:${id}` : id);
    }
  }
  // In the Philippines, local OFF + DOST-FNRI PhilFCT rank right alongside translated matches; elsewhere translated USDA leads
  const merged = region === "PH"
    ? mergeUnique(local ?? [], philfctHits, translated ?? [], usda ?? [], off ?? [])
    : mergeUnique(translated ?? [], local ?? [], philfctHits, usda ?? [], off ?? []);
  const external = merged.filter((c) => !importedIds.has(c.key)).map((c) => ({ ...c, basis: withTypicalDensity(c.basis, c.name) }));

  return {
    personal,
    recipes: (recipesR.data ?? []).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      servings: r.servings as number,
      energyKcalPerServing: r.energy_kcal !== null ? (r.energy_kcal as number) / (r.servings as number) : null,
      proteinG: r.protein_g !== null ? (r.protein_g as number) / (r.servings as number) : null,
    })),
    meals: (mealsR.data ?? []).map((m) => ({
      id: m.id as string,
      name: m.name as string,
      energyKcal: m.energy_kcal as number | null,
      proteinG: m.protein_g as number | null,
      carbsG: m.carbs_g as number | null,
      fatG: m.fat_g as number | null,
    })),
    external,
    failedSources: failed,
  };
}
