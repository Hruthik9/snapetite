import "server-only";
import { withTypicalDensity } from "@/lib/nutrition/density";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, dbError } from "../http";
import { signedUrls } from "../images";
import { offByBarcode } from "../lookup/openfoodfacts";
import { philfctFood } from "../lookup/philfct";
import { usdaFood } from "../lookup/usda";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import { per100, type FoodBasis } from "@/lib/nutrition/engine";
import { completeness, normalizeNutrients, nutrientsFromRow, NUTRIENT_KEYS } from "@/lib/nutrition/nutrients";
import { productFingerprint, fingerprintSimilarity } from "@/lib/nutrition/fingerprint";
import type { BasisDTO, FoodCandidate, FoodRef, SourceCode, Verification } from "@/lib/types";
import type { ProductInput } from "@/lib/validation";

/** FoodLibraryService — the user's persistent personal food memory. */

const PRODUCT_SELECT = `id, name, brand, category, flavor, kind, package_size, package_unit, ingredients_text, allergens,
  image_path, external_image_url, fingerprint, archived_at, created_at, updated_at,
  product_nutrition!product_nutrition_owner_fk(*), product_barcodes!product_barcodes_owner_fk(gtin, raw_value, format), saved_foods!saved_foods_owner_fk(is_favorite, use_count, last_used_at, default_quantity, default_unit)`;

type Row = Record<string, unknown>;
const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export function basisFromNutritionRow(n: Row): BasisDTO {
  return {
    servingSize: n.serving_size as number,
    servingUnit: n.serving_unit as string,
    servingLabel: (n.serving_label as string) ?? null,
    servingSizeG: (n.serving_size_g as number) ?? null,
    servingSizeMl: (n.serving_size_ml as number) ?? null,
    servingsPerContainer: (n.servings_per_container as number) ?? null,
    densityGPerMl: (n.density_g_per_ml as number) ?? null,
    portions: (n.portions as BasisDTO["portions"]) ?? [],
    nutrients: nutrientsFromRow(n),
  };
}

export function productRowToCandidate(p: Row, imageUrl?: string | null): FoodCandidate | null {
  const n = one(p.product_nutrition as Row | Row[]);
  if (!n) return null;
  const saved = one(p.saved_foods as Row | Row[]);
  const bcs = (p.product_barcodes as Row[] | null) ?? [];
  return {
    key: `p:${p.id}`,
    origin: "personal",
    productId: p.id as string,
    version: n.version as number,
    sourceCode: n.source_code as SourceCode,
    sourceRecordId: (n.source_record_id as string) ?? null,
    sourceUrl: (n.source_url as string) ?? null,
    name: p.name as string,
    brand: (p.brand as string) ?? null,
    imageUrl: imageUrl ?? (p.external_image_url as string) ?? null,
    barcode: (bcs[0]?.raw_value as string) ?? null,
    basis: withTypicalDensity(basisFromNutritionRow(n), p.name as string),
    verification: n.verification as Verification,
    confidence: (n.confidence as number) ?? null,
    completeness: (n.completeness as number) ?? 0,
    ingredientsText: (p.ingredients_text as string) ?? null,
    allergens: (p.allergens as string[]) ?? [],
    category: (p.category as string) ?? null,
    packageSize: (p.package_size as number) ?? null,
    packageUnit: (p.package_unit as string) ?? null,
    retrievedAt: (n.retrieved_at as string) ?? undefined,
    isSaved: Boolean(saved),
    isFavorite: Boolean(saved?.is_favorite),
    useCount: (saved?.use_count as number) ?? 0,
  };
}

export async function getProduct(supabase: SupabaseClient, productId: string) {
  const { data, error } = await supabase.from("food_products").select(PRODUCT_SELECT).eq("id", productId).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "not_found", "Product not found");
  const urls = await signedUrls(supabase, [data.image_path as string]);
  const candidate = productRowToCandidate(data, urls.get(data.image_path as string));
  return { row: data as Row, candidate, barcodes: (data.product_barcodes as Row[]) ?? [] };
}

export async function findByBarcode(supabase: SupabaseClient, gtin: string): Promise<FoodCandidate | null> {
  const { data, error } = await supabase.from("product_barcodes").select("product_id").eq("gtin", gtin).maybeSingle();
  if (error) dbError(error);
  if (!data) return null;
  const { candidate } = await getProduct(supabase, data.product_id as string);
  return candidate;
}

/** Non-barcode matching via order-independent name/brand fingerprint. */
export async function findByFingerprint(supabase: SupabaseClient, fp: string, min = 0.6): Promise<(FoodCandidate & { score: number })[]> {
  if (!fp) return [];
  const terms = fp.split(" ").slice(0, 4);
  let q = supabase.from("food_products").select(PRODUCT_SELECT).is("archived_at", null).limit(50);
  q = q.or(terms.map((t) => `fingerprint.ilike.%${t.replace(/[%,()]/g, "")}%`).join(","));
  const { data, error } = await q;
  if (error) dbError(error);
  const urls = await signedUrls(supabase, (data ?? []).map((d) => d.image_path as string));
  return (data ?? [])
    .map((d) => ({ d, score: fingerprintSimilarity(fp, (d.fingerprint as string) ?? "") }))
    .filter((x) => x.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ d, score }) => ({ ...productRowToCandidate(d, urls.get(d.image_path as string))!, score }))
    .filter((c) => c.productId);
}

function toBasis(n: ProductInput["nutrition"]): FoodBasis {
  return {
    servingSize: n.servingSize,
    servingUnit: n.servingUnit,
    servingSizeG: n.servingSizeG ?? null,
    servingSizeMl: n.servingSizeMl ?? null,
    servingsPerContainer: n.servingsPerContainer ?? null,
    densityGPerMl: n.densityGPerMl ?? null,
    portions: n.portions,
    nutrients: normalizeNutrients(n.nutrients),
  };
}

/** Create or update a product atomically (RPC). Returns product id + nutrition version. */
export async function saveProduct(supabase: SupabaseClient, input: ProductInput): Promise<{ productId: string; version: number }> {
  const basis = toBasis(input.nutrition);
  const p100 = per100(basis);
  const nutrients = basis.nutrients;
  const barcodes = input.barcodes.map((b) => {
    const nb = normalizeBarcode(b.code, b.format);
    if (!nb) throw new ApiError(400, "invalid_barcode", `"${b.code}" is not a valid EAN/UPC barcode`);
    return { gtin: nb.gtin, raw_value: nb.raw, format: nb.format };
  });

  let imagePath: string | null = null;
  if (input.imageId) {
    const { data } = await supabase.from("food_images").select("storage_path").eq("id", input.imageId).maybeSingle();
    if (!data) throw new ApiError(400, "invalid_image", "Image not found");
    imagePath = data.storage_path as string;
  }

  const payload = {
    product_id: input.productId ?? null,
    expected_version: input.expectedVersion ?? null,
    replace_barcodes: input.replaceBarcodes,
    reassign_barcodes: input.reassignBarcodes,
    save_to_library: input.saveToLibrary,
    product: {
      name: input.name,
      brand: input.brand ?? null,
      category: input.category ?? null,
      flavor: input.flavor ?? null,
      package_size: input.packageSize ?? null,
      package_unit: input.packageUnit ?? null,
      ingredients_text: input.ingredientsText ?? null,
      allergens: input.allergens ?? null,
      image_path: imagePath,
      external_image_url: input.externalImageUrl ?? null,
      fingerprint: productFingerprint({ brand: input.brand, name: input.name, flavor: input.flavor }),
      ocr_text: input.ocrText ?? null,
    },
    nutrition: {
      serving_size: basis.servingSize,
      serving_unit: basis.servingUnit,
      serving_label: input.nutrition.servingLabel ?? null,
      serving_size_g: basis.servingSizeG,
      serving_size_ml: basis.servingSizeMl,
      servings_per_container: basis.servingsPerContainer,
      density_g_per_ml: basis.densityGPerMl,
      portions: basis.portions,
      ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, nutrients[k]])),
      per_100: p100 ? p100.nutrients : null,
      per_100_basis: p100?.basis ?? null,
      source_code: input.nutrition.sourceCode,
      source_record_id: input.nutrition.sourceRecordId ?? null,
      source_url: input.nutrition.sourceUrl ?? null,
      retrieved_at: new Date().toISOString(),
      verification: input.nutrition.verification,
      confidence: input.nutrition.confidence ?? null,
      completeness: completeness(nutrients),
      change_note: input.nutrition.changeNote ?? null,
    },
    barcodes,
  };
  const { data, error } = await supabase.rpc("save_product", { p: payload });
  if (error) dbError(error);
  const productId = (data as { product_id: string; version: number }).product_id;
  if (input.imageId) await supabase.from("food_images").update({ product_id: productId }).eq("id", input.imageId);
  return { productId, version: (data as { version: number }).version };
}

/** Convert an external candidate into a product input (database-sourced, unverified). */
export function candidateToProductInput(c: FoodCandidate, saveToLibrary: boolean): ProductInput {
  const nb = c.barcode ? normalizeBarcode(c.barcode) : null;
  return {
    name: c.name.slice(0, 200),
    brand: c.brand?.slice(0, 120) ?? null,
    category: c.category?.slice(0, 120) ?? null,
    packageSize: c.packageSize ?? null,
    packageUnit: c.packageUnit ?? null,
    ingredientsText: c.ingredientsText?.slice(0, 5000) ?? null,
    allergens: c.allergens?.slice(0, 30) ?? null,
    externalImageUrl: c.imageUrl ?? null,
    barcodes: nb ? [{ code: nb.raw, format: nb.format }] : [],
    replaceBarcodes: false,
    reassignBarcodes: false,
    saveToLibrary,
    nutrition: {
      servingSize: c.basis.servingSize,
      servingUnit: c.basis.servingUnit,
      servingLabel: c.basis.servingLabel ?? null,
      servingSizeG: c.basis.servingSizeG ?? null,
      servingSizeMl: c.basis.servingSizeMl ?? null,
      servingsPerContainer: c.basis.servingsPerContainer ?? null,
      densityGPerMl: c.basis.densityGPerMl ?? null,
      portions: c.basis.portions ?? [],
      nutrients: c.basis.nutrients,
      sourceCode: c.sourceCode,
      sourceRecordId: c.sourceRecordId ?? null,
      sourceUrl: c.sourceUrl ?? null,
      verification: c.verification,
      confidence: c.confidence ?? null,
    },
  };
}

/** Fetch an external record fresh from its source (never trust client-sent numbers). */
export async function fetchExternal(ref: FoodRef): Promise<FoodCandidate> {
  let c: FoodCandidate | null = null;
  if (ref.kind === "usda") c = await usdaFood(ref.fdcId);
  else if (ref.kind === "off") c = await offByBarcode(ref.code);
  else if (ref.kind === "philfct") c = philfctFood(ref.id);
  if (!c) throw new ApiError(404, "not_found", "That food could not be found in the source database");
  return c;
}

/**
 * Import an external record into the user's products (reusing a previous import),
 * so logs reference a concrete, versioned nutrition profile.
 */
export async function importExternal(supabase: SupabaseClient, ref: FoodRef, saveToLibrary = false): Promise<string> {
  const sourceCode = ref.kind === "usda" ? "usda" : ref.kind === "philfct" ? "other_db" : "open_food_facts";
  const recordId = ref.kind === "usda" ? ref.fdcId : ref.kind === "off" ? ref.code : ref.kind === "philfct" ? `philfct:${ref.id}` : "";
  const { data: existing } = await supabase
    .from("product_nutrition")
    .select("product_id")
    .eq("source_code", sourceCode)
    .eq("source_record_id", recordId)
    .limit(1)
    .maybeSingle();
  if (existing) {
    if (saveToLibrary) {
      await supabase.from("saved_foods").upsert({ product_id: existing.product_id }, { onConflict: "user_id,product_id", ignoreDuplicates: true });
    }
    return existing.product_id as string;
  }
  const c = await fetchExternal(ref);
  const input = candidateToProductInput(c, saveToLibrary);
  // a barcode may already be linked to the user's own product — never steal it
  if (input.barcodes.length) {
    const nb = normalizeBarcode(input.barcodes[0].code)!;
    const { data: taken } = await supabase.from("product_barcodes").select("product_id").eq("gtin", nb.gtin).maybeSingle();
    if (taken) input.barcodes = [];
  }
  const { productId } = await saveProduct(supabase, input);
  return productId;
}

export async function listLibrary(supabase: SupabaseClient, opts: { q?: string; limit?: number; favoritesOnly?: boolean }) {
  let q = supabase
    .from("food_products")
    .select(PRODUCT_SELECT.replace("saved_foods!saved_foods_owner_fk(", "saved_foods!saved_foods_owner_fk!inner("))
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(opts.limit ?? 100);
  if (opts.q) {
    const s = opts.q.replace(/[%,()]/g, " ").trim();
    q = q.or(`name.ilike.%${s}%,brand.ilike.%${s}%`);
  }
  if (opts.favoritesOnly) q = q.eq("saved_foods.is_favorite", true);
  const { data, error } = await q;
  if (error) dbError(error);
  const rows = (data ?? []) as unknown as Row[];
  const urls = await signedUrls(supabase, rows.map((d) => d.image_path as string));
  return rows
    .map((d) => productRowToCandidate(d, urls.get(d.image_path as string)))
    .filter((c): c is FoodCandidate => c !== null);
}

export async function listVersions(supabase: SupabaseClient, productId: string) {
  const { data, error } = await supabase
    .from("product_nutrition_versions")
    .select("version, data, change_note, created_at")
    .eq("product_id", productId)
    .order("version", { ascending: false });
  if (error) dbError(error);
  return (data ?? []).map((v) => ({
    version: v.version as number,
    changeNote: (v.change_note as string) ?? null,
    createdAt: v.created_at as string,
    basis: basisFromNutritionRow(v.data as Row),
    sourceCode: (v.data as Row).source_code as SourceCode,
    verification: (v.data as Row).verification as Verification,
  }));
}
