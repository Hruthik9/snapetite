import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAIProvider } from "../ai";
import {
  LabelExtractionSchema,
  MealRecognitionSchema,
  ProductIdentificationSchema,
  RecipeExtractionSchema,
  sanitizeLabel,
  sanitizeMeal,
  type LabelExtraction,
  type MealRecognition,
  type RecipeExtraction,
} from "../ai/schemas";
import { ApiError, dbError } from "../http";
import { log } from "../log";
import { ocrImage } from "../ocr/vision";
import { offSearch } from "../lookup/openfoodfacts";
import { philfctFood, philfctSearch } from "../lookup/philfct";
import { usdaFood, usdaSearch } from "../lookup/usda";
import { findByFingerprint } from "./food-library";
import { lookupBarcode, rankCandidates } from "./nutrition-lookup";
import { resolveRef } from "./diary";
import { myFoodMatcher } from "./food-defaults";
import { LABEL_SYSTEM, MEAL_REFINE_SYSTEM, MEAL_SYSTEM, MEAL_TEXT_SYSTEM, PRODUCT_SYSTEM, RECIPE_SYSTEM, withRegion, withLabelRegion } from "./prompts";
import { userRegion } from "./region";
import { translateFilipino } from "@/lib/nutrition/filipino";
import type { FoodRegion } from "@/lib/nutrition/region";
import type { PreparedImage } from "../images";
import { checkEnergy, computeForQuantity, computeRecipe, scaleNutrients, sumNutrients, UnitConversionError, type FoodBasis } from "@/lib/nutrition/engine";
import { emptyNutrients, hasCore, normalizeNutrients, NUTRIENT_KEYS, type Nutrients } from "@/lib/nutrition/nutrients";
import { isCount, isMass, isVolume, parseUnit, type Unit } from "@/lib/nutrition/units";
import { productFingerprint } from "@/lib/nutrition/fingerprint";
import { withTypicalDensity } from "@/lib/nutrition/density";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import { refFromFoodCandidate, type FoodCandidate, type FoodRef, type Verification } from "@/lib/types";
import type { z } from "zod";
import type { itemRefInput } from "@/lib/validation";

// ------------------------------------------------------------------ job records

export type ScanMode = "barcode" | "product" | "label" | "meal" | "recipe";

export async function createScan(supabase: SupabaseClient, mode: ScanMode, fields: { imageId?: string | null; barcode?: string | null } = {}) {
  const { data, error } = await supabase
    .from("scan_history")
    .insert({ mode, status: "processing", image_id: fields.imageId ?? null, barcode: fields.barcode ?? null })
    .select("id")
    .single();
  if (error) dbError(error);
  return data.id as string;
}

export async function completeScan(
  supabase: SupabaseClient,
  id: string,
  r: { result?: unknown; error?: string; provider?: string; model?: string; latencyMs?: number; matchedProductId?: string | null },
) {
  const { error } = await supabase
    .from("scan_history")
    .update({
      status: r.error ? "failed" : "completed",
      result: r.result ?? null,
      error: r.error ?? null,
      provider: r.provider ?? null,
      model: r.model ?? null,
      latency_ms: r.latencyMs ?? null,
      matched_product_id: r.matchedProductId ?? null,
      completed_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) log("error", "scan_update_failed", { id, err: error.message });
}

const b64 = (img: PreparedImage) => ({ mime: img.mime, base64: img.model.toString("base64") });

// ------------------------------------------------------------------ product recognition

export async function recognizeProduct(supabase: SupabaseClient, img: PreparedImage) {
  const ai = getAIProvider();
  const res = await ai.generateStructured({
    system: PRODUCT_SYSTEM,
    prompt: "Identify this packaged food product.",
    images: [b64(img)],
    schema: ProductIdentificationSchema,
    schemaName: "product_identification",
  });
  const id = res.data;
  const meta = { provider: res.provider, model: res.model, latencyMs: res.latencyMs };
  if (!id.is_food_product) {
    return { meta, result: { identification: id, personal: [], candidates: [], barcode: null, needsLabel: false, notFood: true } };
  }

  // 1) barcode digits read from the photo → exact match
  if (id.barcode_digits) {
    const nb = normalizeBarcode(id.barcode_digits);
    if (nb) {
      try {
        const bl = await lookupBarcode(supabase, nb.raw);
        if (bl.personal) {
          return { meta, matchedProductId: bl.personal.productId, result: { identification: id, personal: [bl.personal], candidates: [], barcode: bl, needsLabel: false } };
        }
        if (bl.candidates.length) {
          return { meta, result: { identification: id, personal: [], candidates: bl.candidates, barcode: bl, needsLabel: bl.needsLabel } };
        }
      } catch (e) {
        log("warn", "product_barcode_lookup_failed", { err: e instanceof Error ? e.message : e });
      }
    }
  }

  // 2) personal library by fingerprint
  const fp = productFingerprint({ brand: id.brand, name: id.product_name ?? id.search_query, flavor: id.flavor });
  const personal = await findByFingerprint(supabase, fp, 0.55);

  // 3) external databases by name/brand
  let candidates: FoodCandidate[] = [];
  if (!personal.length || personal[0].score < 0.8) {
    const q = [id.brand, id.product_name, id.flavor].filter(Boolean).join(" ") || id.search_query;
    const [off, usda] = await Promise.all([
      offSearch(q, 6).catch(() => [] as FoodCandidate[]),
      usdaSearch(q, { dataTypes: ["Branded"], pageSize: 6 }).catch(() => [] as FoodCandidate[]),
    ]);
    // keep only records that plausibly match the identified product
    const target = fp.split(" ");
    candidates = rankCandidates(
      [...off, ...usda].filter((c) => {
        const f = productFingerprint({ brand: c.brand, name: c.name });
        return target.filter((t) => f.includes(t)).length >= Math.min(2, target.length);
      }),
    ).slice(0, 6);
  }
  const needsLabel = personal.length === 0 && !candidates.some((c) => hasCore(c.basis.nutrients));
  return {
    meta,
    matchedProductId: personal[0]?.score >= 0.8 ? personal[0].productId : null,
    result: {
      identification: id,
      personal,
      candidates,
      barcode: null,
      needsLabel,
      message: needsLabel ? "We couldn't find verified nutrition information for this product. Scan the nutrition facts label once to save it." : undefined,
    },
  };
}

// ------------------------------------------------------------------ nutrition label

export interface LabelDraft {
  extraction: LabelExtraction;
  ocrUsed: boolean;
  ocrText: string | null;
  draft: {
    name: string | null;
    brand: string | null;
    servingSize: number | null;
    servingUnit: Unit | null;
    servingLabel: string | null;
    servingSizeG: number | null;
    servingSizeMl: number | null;
    servingsPerContainer: number | null;
    portions: { unit: string; amount: number; grams?: number; ml?: number }[];
    nutrients: Nutrients;
    derivedFromPer100: string[];
    ingredientsText: string | null;
    allergens: string[];
  };
  energyCheck: ReturnType<typeof checkEnergy>;
  warnings: string[];
}

export function labelToDraft(ex: LabelExtraction): Omit<LabelDraft, "extraction" | "ocrUsed" | "ocrText"> {
  const warnings: string[] = [];
  let unit = parseUnit(ex.serving_unit);
  let size = ex.serving_size;
  const portions: LabelDraft["draft"]["portions"] = [];

  // household unit with gram weight → keep the household serving and define the portion
  if (unit && !isMass(unit) && unit !== "serving" && unit !== "package" && size && ex.serving_size_g) {
    portions.push({ unit, amount: size, grams: ex.serving_size_g });
  }
  if (!unit || !size) {
    if (ex.serving_size_g) [size, unit] = [ex.serving_size_g, "g"];
    else if (ex.serving_size_ml) [size, unit] = [ex.serving_size_ml, "ml"];
  }
  if (!unit || !size) warnings.push("Serving size couldn't be read. Please enter it.");
  if (unit && isVolume(unit) && !ex.serving_size_g && !ex.serving_size_ml) {
    warnings.push("Serving is a volume without a gram weight; logging by grams will need a density.");
  }
  if (unit && isCount(unit) && !ex.serving_size_g) {
    warnings.push(`Add the gram weight of one ${unit} to log this food by weight.`);
  }

  const nutrients = normalizeNutrients(ex.nutrients_per_serving as Record<string, unknown>);
  const derived: string[] = [];
  // fill per-serving gaps deterministically from a printed per-100 column
  if (ex.nutrients_per_100 && ex.per_100_basis) {
    const basisAmount = ex.per_100_basis === "g" ? ex.serving_size_g ?? (unit === "g" ? size : null) : ex.serving_size_ml ?? (unit === "ml" ? size : null);
    if (basisAmount) {
      const scaled = scaleNutrients(normalizeNutrients(ex.nutrients_per_100 as Record<string, unknown>), basisAmount / 100);
      for (const k of NUTRIENT_KEYS) {
        if (nutrients[k] === null && scaled[k] !== null) {
          nutrients[k] = scaled[k];
          derived.push(k);
        }
      }
    }
  }
  if (ex.unreadable_fields.length) warnings.push(`Couldn't read: ${ex.unreadable_fields.join(", ")}. Please check these.`);
  if (ex.percent_dv_only.length) warnings.push(`Only %DV printed for: ${ex.percent_dv_only.join(", ")} — left blank.`);
  if (ex.confidence < 0.7) warnings.push("The photo was hard to read. Double-check every value.");
  const energyCheck = checkEnergy(nutrients);
  if (energyCheck.status === "warn" && energyCheck.message) warnings.push(energyCheck.message);

  return {
    draft: {
      name: ex.product_name,
      brand: ex.brand,
      servingSize: size,
      servingUnit: unit,
      servingLabel: ex.serving_label,
      servingSizeG: ex.serving_size_g ?? (unit === "g" ? size : null),
      servingSizeMl: ex.serving_size_ml ?? (unit === "ml" ? size : null),
      servingsPerContainer: ex.servings_per_container,
      portions,
      nutrients,
      derivedFromPer100: derived,
      ingredientsText: ex.ingredients_text,
      allergens: ex.allergens,
    },
    energyCheck,
    warnings,
  };
}

export async function extractLabel(img: PreparedImage, region: FoodRegion | null = null) {
  const ocr = await ocrImage(img.model);
  const ai = getAIProvider();
  const prompt = ocr
    ? `Extract the nutrition facts. OCR text from the same image (may contain errors; the image is authoritative):\n---\n${ocr.text}\n---`
    : "Extract the nutrition facts from this label.";
  const res = await ai.generateStructured({
    system: withLabelRegion(LABEL_SYSTEM, region),
    prompt,
    images: [b64(img)],
    schema: LabelExtractionSchema,
    schemaName: "nutrition_label",
  });
  const ex = sanitizeLabel(res.data);
  if (!ex.is_nutrition_label) {
    return {
      meta: { provider: res.provider, model: res.model, latencyMs: res.latencyMs },
      result: { notLabel: true, extraction: ex, ocrUsed: Boolean(ocr), ocrText: ocr?.text ?? null, warnings: ["No nutrition facts panel found in this photo."] },
    };
  }
  const d = labelToDraft(ex);
  const result: LabelDraft = { extraction: ex, ocrUsed: Boolean(ocr), ocrText: ocr?.text ?? null, ...d };
  return { meta: { provider: res.provider, model: res.model, latencyMs: res.latencyMs }, result };
}

// ------------------------------------------------------------------ ingredient/item resolution

type ItemInput = z.infer<typeof itemRefInput>;

export interface ResolvedItem {
  id?: string;
  name: string;
  ref: FoodRef | null;
  matchName: string | null;
  quantity: number;
  unit: string;
  grams: number | null;
  preparation: string | null;
  confidence: number | null;
  nutrients: Nutrients;
  sourceCode: string | null;
  sourceRecordId: string | null;
  verification: Verification;
  status: "ok" | "unmatched" | "needs_conversion";
  message?: string;
  portions?: { unit: string; amount: number; grams?: number }[];
  /** set when the item was matched to one of the user's own foods */
  myFood?: "default" | "library";
}

async function basisForRef(supabase: SupabaseClient, ref: FoodRef): Promise<{ basis: FoodBasis; name: string; sourceCode: string; recordId: string | null; verification: Verification }> {
  if (ref.kind === "usda") {
    const c = await usdaFood(ref.fdcId);
    if (!c) throw new ApiError(404, "not_found", "USDA food not found");
    return { basis: withTypicalDensity(c.basis, c.name), name: c.name, sourceCode: "usda", recordId: ref.fdcId, verification: "database" };
  }
  if (ref.kind === "philfct") {
    const c = philfctFood(ref.id);
    if (!c) throw new ApiError(404, "not_found", "PhilFCT food not found");
    return { basis: withTypicalDensity(c.basis, c.name), name: c.name, sourceCode: "other_db", recordId: c.sourceRecordId!, verification: "database" };
  }
  const r = await resolveRef(supabase, ref);
  return { basis: r.basis, name: r.displayName, sourceCode: r.sourceCode, recordId: r.productId ?? r.recipeId, verification: r.verification };
}

/** Compute each item's nutrition from its matched record (unmatched → unknown, never invented). */
export async function resolveItems(supabase: SupabaseClient, items: ItemInput[], estimated: boolean): Promise<ResolvedItem[]> {
  return Promise.all(
    items.map(async (it): Promise<ResolvedItem> => {
      const base: ResolvedItem = {
        id: it.id,
        name: it.name,
        ref: it.ref ?? null,
        matchName: null,
        quantity: it.quantity,
        unit: it.unit,
        grams: null,
        preparation: it.preparation ?? null,
        confidence: it.confidence ?? null,
        nutrients: emptyNutrients(),
        sourceCode: null,
        sourceRecordId: null,
        verification: "estimated",
        status: "unmatched",
        message: "No nutrition match — pick a food for this item.",
      };
      if (!it.ref) return base;
      const b = await basisForRef(supabase, it.ref);
      try {
        const c = computeForQuantity(b.basis, it.quantity, it.unit);
        return {
          ...base,
          matchName: b.name,
          grams: c.grams,
          nutrients: c.nutrients,
          sourceCode: b.sourceCode,
          sourceRecordId: b.recordId,
          verification: estimated ? "estimated" : b.verification,
          status: "ok",
          message: undefined,
          portions: b.basis.portions?.map((p) => ({ unit: p.unit, amount: p.amount, grams: p.grams })),
        };
      } catch (e) {
        if (e instanceof UnitConversionError) {
          return { ...base, matchName: b.name, sourceCode: b.sourceCode, sourceRecordId: b.recordId, status: "needs_conversion", message: e.message, portions: b.basis.portions?.map((p) => ({ unit: p.unit, amount: p.amount, grams: p.grams })) };
        }
        throw e;
      }
    }),
  );
}

/** Best generic match for a composition query: USDA Foundation/SR Legacy/FNDDS, with PhilFCT & Filipino translation fallbacks. */
export async function matchGeneric(query: string): Promise<FoodCandidate | null> {
  let usdaFailed = false;
  try {
    const res = await usdaSearch(query, { dataTypes: ["Foundation", "SR Legacy", "Survey (FNDDS)"], pageSize: 5 });
    const best = res.find((c) => hasCore(c.basis.nutrients)) ?? null;
    if (best) return best;
  } catch (e) {
    usdaFailed = true;
    log("warn", "match_generic_failed", { query, err: e instanceof Error ? e.message : e });
  }

  // Local DOST-FNRI PhilFCT match (zero network latency; covers Filipino dishes & local foods cleanly)
  const localBest = philfctSearch(query, 3).find((c) => hasCore(c.basis.nutrients)) ?? null;
  if (localBest) return localBest;

  // Filipino ingredient word the model left untranslated ("kangkong") → its English name
  const english = translateFilipino(query);
  if (!english || english.toLowerCase() === query.toLowerCase()) return null;
  if (!usdaFailed) {
    try {
      const alt = await usdaSearch(english, { dataTypes: ["Foundation", "SR Legacy", "Survey (FNDDS)"], pageSize: 5 });
      const bestAlt = alt.find((c) => hasCore(c.basis.nutrients)) ?? null;
      if (bestAlt) return bestAlt;
    } catch (e) {
      log("warn", "match_generic_failed", { query: english, err: e instanceof Error ? e.message : e });
    }
  }
  return philfctSearch(english, 3).find((c) => hasCore(c.basis.nutrients)) ?? null;
}

// ------------------------------------------------------------------ meals

export async function analyzeMeal(supabase: SupabaseClient, img: PreparedImage, imageId: string, scanId: string, hint?: string | null) {
  const ai = getAIProvider();
  const res = await ai.generateStructured({
    system: withRegion(MEAL_SYSTEM, await userRegion(supabase)),
    prompt: hint ? `Analyze this meal. User note: ${hint.slice(0, 300)}` : "Analyze this meal.",
    images: [b64(img)],
    schema: MealRecognitionSchema,
    schemaName: "meal_recognition",
  });
  const meal = sanitizeMeal(res.data);
  const meta = { provider: res.provider, model: res.model, latencyMs: res.latencyMs };
  if (!meal.is_food || meal.items.length === 0) {
    return { meta, result: { notFood: true, recognition: meal } };
  }
  return buildMealResult(supabase, meal, meta, { imageId, scanId });
}

/**
 * Match each item: an existing ref (user's earlier choice) → the user's own food (explicit
 * default, else best library match — no brand needed) → USDA generic. If the user's food can't
 * express the amount (e.g. per-scoop with no gram weight), fall back to USDA for that item.
 */
async function resolveWithMyFoods(supabase: SupabaseClient, inputs: ItemInput[], queries: (string | null)[], estimated: boolean): Promise<ResolvedItem[]> {
  const mine = await myFoodMatcher(supabase);
  const picks = inputs.map((it, i) => (it.ref ? null : mine([it.name, queries[i]])));
  const withMine = inputs.map((it, i) => (picks[i] ? { ...it, ref: { kind: "product" as const, productId: picks[i]!.productId } } : it));
  const lookup = (i: number) => (queries[i] ? matchGeneric(queries[i]!) : Promise.resolve(null));
  // USDA lookups for items without an own-food match start now, in parallel with resolving
  const early = inputs.map((it, i) => (!it.ref && !picks[i] ? lookup(i) : null));
  const first = await resolveItems(supabase, withMine, estimated);
  const needGeneric = first.map((r, i) => !inputs[i].ref && (!picks[i] || r.status !== "ok"));
  const generic = await Promise.all(needGeneric.map((need, i) => (need ? early[i] ?? lookup(i) : Promise.resolve(null))));
  // re-resolve items that had no own-food match (→ USDA) or whose own food couldn't express the amount
  const retry: (ItemInput | null)[] = inputs.map((it, i) =>
    needGeneric[i] && (generic[i] || picks[i]) ? { ...it, ref: generic[i] ? refFromFoodCandidate(generic[i]!) : null } : null,
  );
  const todo = retry.filter((x): x is ItemInput => x !== null);
  const second = todo.length ? await resolveItems(supabase, todo, estimated) : [];
  let k = 0;
  return first.map((r, i) => {
    if (retry[i]) return second[k++];
    return picks[i] && r.status === "ok" ? { ...r, myFood: picks[i]!.via } : r;
  });
}

/** Match recognized components to USDA, compute with the engine, persist the meal. */
async function buildMealResult(
  supabase: SupabaseClient,
  meal: MealRecognition,
  meta: { provider: string; model: string; latencyMs: number },
  at: { imageId?: string | null; scanId?: string | null; mealId?: string; keepRefs?: Map<string, FoodRef> },
) {
  const inputs: ItemInput[] = meal.items.map((i) => ({
    name: i.name,
    ref: at.keepRefs?.get(i.name.trim().toLowerCase()) ?? null,
    quantity: Math.round(i.estimated_quantity_g),
    unit: "g",
    preparation: i.preparation,
    confidence: i.confidence,
  }));
  const resolved = await resolveWithMyFoods(supabase, inputs, meal.items.map((i) => i.search_query), true);
  const mealId = await persistMeal(supabase, { mealId: at.mealId, name: meal.meal_name, imageId: at.imageId, scanId: at.scanId, items: resolved, isSaved: false });
  if (at.imageId && !at.mealId) await recordAiSamples(supabase, mealId, meal);
  return {
    meta,
    result: {
      mealId,
      recognition: meal,
      items: resolved.map((r, i) => ({ ...r, range: meal.items[i].quantity_range_g, isInferred: meal.items[i].is_inferred, category: meal.items[i].category, box: meal.items[i].box_2d ?? null })),
      totals: sumNutrients(resolved.map((r) => r.nutrients)),
      lowConfidence: meal.portion_confidence === "low" || meal.items.some((i) => i.confidence < 0.5),
    },
  };
}

/**
 * Portion accuracy test: remember the AI's *first* gram estimate per item (later edits change
 * meal_items, not this). Best-effort — a missing table (migration not applied) never breaks a scan.
 */
async function recordAiSamples(supabase: SupabaseClient, mealId: string, meal: MealRecognition) {
  const rows: { meal_id: string; item_name: string; category: string; ai_g: number }[] = meal.items.map((i) => ({ meal_id: mealId, item_name: i.name.trim().slice(0, 200), category: i.category, ai_g: Math.round(i.estimated_quantity_g) }));
  const seen = new Set<string>();
  const unique = rows.filter((r) => (seen.has(r.item_name) ? false : (seen.add(r.item_name), true)));
  unique.push({ meal_id: mealId, item_name: "__total__", category: "total", ai_g: unique.reduce((s, r) => s + r.ai_g, 0) });
  const { error } = await supabase.from("portion_samples").upsert(unique, { onConflict: "user_id,meal_id,item_name", ignoreDuplicates: true });
  if (error) log("warn", "portion_samples_insert_failed", { mealId, code: error.code, message: error.message });
}

/** "Describe your meal" — typed or dictated text instead of a photo. Same pipeline after recognition. */
export async function analyzeMealText(supabase: SupabaseClient, description: string, scanId: string) {
  const ai = getAIProvider();
  const res = await ai.generateStructured({
    system: withRegion(MEAL_TEXT_SYSTEM, await userRegion(supabase)),
    prompt: `Meal description: ${description.slice(0, 1000)}`,
    schema: MealRecognitionSchema,
    schemaName: "meal_recognition",
  });
  const meal = sanitizeMeal(res.data);
  const meta = { provider: res.provider, model: res.model, latencyMs: res.latencyMs };
  if (!meal.is_food || meal.items.length === 0) return { meta, result: { notFood: true, recognition: meal } };
  return buildMealResult(supabase, meal, meta, { scanId });
}

/**
 * "Fix with AI" — apply a natural-language correction to an existing meal's items.
 * Items the correction leaves alone keep their (possibly user-chosen) food match.
 */
export async function refineMeal(
  supabase: SupabaseClient,
  mealId: string,
  current: { name: string; quantity: number; unit: string; preparation?: string | null; ref?: FoodRef | null }[],
  correction: string,
  mealName: string,
) {
  const ai = getAIProvider();
  const listing = current.map((i) => `- ${i.name}: ${i.quantity} ${i.unit}${i.preparation ? ` (${i.preparation})` : ""}`).join("\n");
  const res = await ai.generateStructured({
    system: withRegion(MEAL_REFINE_SYSTEM, await userRegion(supabase)),
    prompt: `Meal: ${mealName}\nCurrent items:\n${listing}\n\nUser correction: ${correction.slice(0, 500)}`,
    schema: MealRecognitionSchema,
    schemaName: "meal_recognition",
  });
  const meal = sanitizeMeal(res.data);
  if (!meal.is_food || meal.items.length === 0) throw new ApiError(422, "empty_meal", "That correction left no food items — try rephrasing.");
  const keepRefs = new Map<string, FoodRef>();
  for (const i of current) if (i.ref) keepRefs.set(i.name.trim().toLowerCase(), i.ref);
  const meta = { provider: res.provider, model: res.model, latencyMs: res.latencyMs };
  return buildMealResult(supabase, meal, meta, { mealId, keepRefs });
}

export async function persistMeal(
  supabase: SupabaseClient,
  m: { mealId?: string; name: string; imageId?: string | null; scanId?: string | null; items: ResolvedItem[]; isSaved: boolean; notes?: string | null },
): Promise<string> {
  const { totals } = sumNutrients(m.items.map((i) => i.nutrients));
  const allWeighed = m.items.every((i) => i.grams !== null);
  const row = {
    name: m.name,
    notes: m.notes ?? null,
    is_saved: m.isSaved,
    total_weight_g: allWeighed ? m.items.reduce((s, i) => s + (i.grams ?? 0), 0) : null,
    ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, totals[k]])),
  };
  let mealId = m.mealId;
  if (mealId) {
    const { error } = await supabase.from("meals").update(row).eq("id", mealId);
    if (error) dbError(error);
    const { error: delErr } = await supabase.from("meal_items").delete().eq("meal_id", mealId);
    if (delErr) dbError(delErr);
  } else {
    const { data, error } = await supabase
      .from("meals")
      .insert({ ...row, image_id: m.imageId ?? null, scan_id: m.scanId ?? null })
      .select("id")
      .single();
    if (error) dbError(error);
    mealId = data.id as string;
  }
  if (m.items.length) {
    const { error } = await supabase.from("meal_items").insert(
      m.items.map((it, i) => ({
        meal_id: mealId,
        position: i,
        product_id: it.ref?.kind === "product" ? it.ref.productId : null,
        name: it.name,
        quantity: it.quantity,
        unit: it.unit,
        quantity_g: it.grams,
        preparation: it.preparation,
        confidence: it.confidence,
        verification: it.verification,
        source_code: it.sourceCode,
        source_record_id: it.sourceRecordId,
        ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, it.nutrients[k]])),
      })),
    );
    if (error) dbError(error);
  }
  return mealId!;
}

// ------------------------------------------------------------------ recipes

export async function extractRecipe(input: { images?: PreparedImage[]; text?: string | null; region?: FoodRegion | null }): Promise<{ data: RecipeExtraction; provider: string; model: string; latencyMs: number }> {
  const ai = getAIProvider();
  const res = await ai.generateStructured({
    system: withRegion(RECIPE_SYSTEM, input.region ?? null),
    prompt: input.text ? `Extract the recipe from this content:\n---\n${input.text.slice(0, 15000)}\n---` : "Extract the recipe from the image(s).",
    images: input.images?.map(b64),
    schema: RecipeExtractionSchema,
    schemaName: "recipe_extraction",
  });
  return res;
}

/** Turn an extracted recipe into resolved, editable ingredients with deterministic totals. */
export async function draftRecipe(supabase: SupabaseClient, ex: RecipeExtraction) {
  const inputs: ItemInput[] = ex.ingredients.map((i) => {
    const unit = parseUnit(i.unit) ?? (i.quantity ? "piece" : "g");
    return {
      name: i.name,
      ref: null,
      quantity: i.quantity && i.quantity > 0 ? i.quantity : 1,
      unit,
      preparation: i.preparation,
      confidence: null,
    };
  });
  const items = await resolveWithMyFoods(supabase, inputs, ex.ingredients.map((i) => i.search_query), false);
  const servings = ex.servings && ex.servings > 0 ? ex.servings : 1;
  const totals = computeRecipe(items.map((i) => ({ nutrients: i.nutrients, grams: i.grams })), servings);
  return {
    name: ex.name,
    servings,
    servingsStated: Boolean(ex.servings),
    instructions: ex.instructions,
    cookingMethods: ex.cooking_methods,
    ingredients: items.map((it, i) => ({ ...it, originalText: ex.ingredients[i].original_text, isCookingFat: ex.ingredients[i].is_cooking_fat })),
    totals: totals.totals,
    perServing: totals.perServing,
    partial: totals.partial,
  };
}

// ------------------------------------------------------------------ URL import (SSRF-safe)


function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = ip.toLowerCase();
  return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:");
}

export async function fetchRecipePage(raw: string): Promise<{ text: string; jsonLd: boolean; title: string | null }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "invalid_url", "That URL isn't valid");
  }
  for (let hop = 0; hop < 4; hop++) {
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new ApiError(400, "invalid_url", "Only public http(s) URLs are supported");
    if (url.port && !["80", "443"].includes(url.port)) throw new ApiError(400, "invalid_url", "Only standard ports are supported");
    const addrs = await lookup(url.hostname, { all: true }).catch(() => []);
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new ApiError(400, "invalid_url", "That address can't be fetched");
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SnapetiteRecipeBot/1.0)", Accept: "text/html" },
    }).catch(() => null);
    if (!res) throw new ApiError(502, "fetch_failed", "Couldn't load that page");
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new ApiError(502, "fetch_failed", `The page returned HTTP ${res.status}`);
    const reader = res.body?.getReader();
    let html = "";
    let bytes = 0;
    const dec = new TextDecoder();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      html += dec.decode(value, { stream: true });
      if (bytes > 2_000_000) {
        await reader.cancel();
        break;
      }
    }
    return extractRecipeText(html);
  }
  throw new ApiError(400, "too_many_redirects", "Too many redirects");
}

export function extractRecipeText(html: string): { text: string; jsonLd: boolean; title: string | null } {
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? null;
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const b of blocks) {
    try {
      const json = JSON.parse(b.trim());
      const nodes: Record<string, unknown>[] = [];
      const visit = (n: unknown) => {
        if (Array.isArray(n)) n.forEach(visit);
        else if (n && typeof n === "object") {
          nodes.push(n as Record<string, unknown>);
          if ((n as Record<string, unknown>)["@graph"]) visit((n as Record<string, unknown>)["@graph"]);
        }
      };
      visit(json);
      const recipe = nodes.find((n) => {
        const t = n["@type"];
        return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
      });
      if (recipe && Array.isArray(recipe.recipeIngredient)) {
        const yieldV = Array.isArray(recipe.recipeYield) ? recipe.recipeYield[0] : recipe.recipeYield;
        const steps = Array.isArray(recipe.recipeInstructions)
          ? (recipe.recipeInstructions as unknown[]).map((s) => (typeof s === "string" ? s : (s as { text?: string }).text ?? "")).join("\n")
          : String(recipe.recipeInstructions ?? "");
        const text = `Recipe: ${recipe.name}\nServings/yield: ${yieldV ?? "unknown"}\nIngredients:\n${(recipe.recipeIngredient as string[]).map((i) => `- ${i}`).join("\n")}\nInstructions:\n${steps}`;
        return { text: decodeEntities(text), jsonLd: true, title };
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const text = decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n"),
  ).trim();
  return { text: text.slice(0, 15000), jsonLd: false, title };
}

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}
