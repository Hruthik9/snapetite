import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, dbError } from "../http";
import { signedUrls } from "../images";
import { basisFromNutritionRow, importExternal } from "./food-library";
import { computeForQuantity, recipeBasis, type FoodBasis } from "@/lib/nutrition/engine";
import { withTypicalDensity } from "@/lib/nutrition/density";
import { emptyNutrients, normalizeNutrients, nutrientsFromRow, NUTRIENT_KEYS, type Nutrients } from "@/lib/nutrition/nutrients";
import type { BasisDTO, DiaryEntry, FoodRef, MealType, SourceCode, Verification } from "@/lib/types";
import type { LogInput } from "@/lib/validation";
import type { z } from "zod";
import type { logPatch } from "@/lib/validation";

/** DiaryService — every entry stores a frozen nutrition snapshot (product edits never rewrite history). */

interface Resolved {
  basis: FoodBasis;
  displayName: string;
  brand: string | null;
  productId: string | null;
  recipeId: string | null;
  mealId: string | null;
  version: number | null;
  sourceCode: SourceCode;
  verification: Verification;
}

/** Load the authoritative basis for a reference from the database (RLS-scoped). */
export async function resolveRef(supabase: SupabaseClient, ref: FoodRef): Promise<Resolved> {
  if (ref.kind === "usda" || ref.kind === "off" || ref.kind === "philfct") {
    const productId = await importExternal(supabase, ref, false);
    return resolveRef(supabase, { kind: "product", productId });
  }
  if (ref.kind === "product") {
    const { data, error } = await supabase
      .from("food_products")
      .select("id, name, brand, product_nutrition!product_nutrition_owner_fk(*)")
      .eq("id", ref.productId)
      .maybeSingle();
    if (error) dbError(error);
    const n = data && (Array.isArray(data.product_nutrition) ? data.product_nutrition[0] : data.product_nutrition);
    if (!data || !n) throw new ApiError(404, "not_found", "Food not found");
    return {
      basis: withTypicalDensity(basisFromNutritionRow(n as Record<string, unknown>), data.name as string),
      displayName: data.name as string,
      brand: (data.brand as string) ?? null,
      productId: data.id as string,
      recipeId: null,
      mealId: null,
      version: (n as { version: number }).version,
      sourceCode: (n as { source_code: SourceCode }).source_code,
      verification: (n as { verification: Verification }).verification,
    };
  }
  if (ref.kind === "recipe") {
    const { data, error } = await supabase.from("recipes").select("*").eq("id", ref.recipeId).maybeSingle();
    if (error) dbError(error);
    if (!data) throw new ApiError(404, "not_found", "Recipe not found");
    return {
      basis: recipeBasis({
        totals: nutrientsFromRow(data),
        servings: data.servings as number,
        cookedWeightG: data.cooked_weight_g as number | null,
        rawWeightG: data.raw_weight_g as number | null,
      }),
      displayName: data.name as string,
      brand: null,
      productId: null,
      recipeId: data.id as string,
      mealId: null,
      version: null,
      sourceCode: "user_entered",
      verification: "user_entered",
    };
  }
  const { data, error } = await supabase.from("meals").select("*, meal_items!meal_items_owner_fk(verification)").eq("id", ref.mealId).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "not_found", "Meal not found");
  const items = (data.meal_items as { verification: Verification }[]) ?? [];
  const allVerified = items.length > 0 && items.every((i) => i.verification !== "estimated");
  return {
    basis: {
      servingSize: 1,
      servingUnit: "serving",
      servingSizeG: (data.total_weight_g as number) ?? null,
      nutrients: nutrientsFromRow(data),
    },
    displayName: data.name as string,
    brand: null,
    productId: null,
    recipeId: null,
    mealId: data.id as string,
    version: null,
    sourceCode: allVerified ? "usda" : "ai_estimate",
    verification: allVerified ? "database" : "estimated",
  };
}

function snapshotColumns(n: Nutrients) {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, n[k]]));
}

function basisToDTO(b: FoodBasis, label?: string | null): BasisDTO {
  return { ...b, servingLabel: label ?? null };
}

export async function logFood(supabase: SupabaseClient, input: LogInput): Promise<{ id: string; duplicate: boolean }> {
  let resolved: Resolved;
  if (input.quickAdd) {
    // user-entered totals for "1 serving" of an ad-hoc item
    resolved = {
      basis: { servingSize: 1, servingUnit: "serving", nutrients: normalizeNutrients(input.quickAdd.nutrients) },
      displayName: input.quickAdd.name,
      brand: null,
      productId: null,
      recipeId: null,
      mealId: null,
      version: null,
      sourceCode: "user_entered",
      verification: "user_entered",
    };
  } else {
    resolved = await resolveRef(supabase, input.ref!);
  }
  const computed = computeForQuantity(resolved.basis, input.quantity, input.unit);
  const { data, error } = await supabase.rpc("log_food", {
    p: {
      log: {
        client_id: input.clientId,
        log_date: input.date,
        meal_type: input.mealType,
        logged_at: input.loggedAt ?? new Date().toISOString(),
        product_id: resolved.productId,
        recipe_id: resolved.recipeId,
        meal_id: resolved.mealId,
        display_name: resolved.displayName,
        brand: resolved.brand,
        quantity: input.quantity,
        unit: input.unit,
        quantity_g: computed.grams,
        note: input.note ?? null,
      },
      snapshot: {
        nutrition_version: resolved.version,
        source_code: resolved.sourceCode,
        verification: resolved.verification,
        basis: basisToDTO(resolved.basis),
        ...snapshotColumns(computed.nutrients),
      },
    },
  });
  if (error) dbError(error);
  return data as { id: string; duplicate: boolean };
}

export async function updateLog(supabase: SupabaseClient, id: string, patch: z.infer<typeof logPatch>) {
  const { data: row, error } = await supabase
    .from("food_logs")
    .select("*, food_log_nutrition_snapshots!flns_owner_fk(*)")
    .eq("id", id)
    .maybeSingle();
  if (error) dbError(error);
  if (!row) throw new ApiError(404, "not_found", "Entry not found");
  const snap = (Array.isArray(row.food_log_nutrition_snapshots) ? row.food_log_nutrition_snapshots[0] : row.food_log_nutrition_snapshots) as Record<string, unknown>;

  const quantity = patch.quantity ?? (row.quantity as number);
  const unit = patch.unit ?? (row.unit as string);
  const qtyChanged = quantity !== row.quantity || unit !== row.unit;
  const body: Record<string, unknown> = {
    log: {
      log_date: patch.date ?? null,
      meal_type: patch.mealType ?? null,
      quantity: patch.quantity ?? null,
      unit: patch.unit ?? null,
      ...(patch.note !== undefined ? { note: patch.note } : {}),
    },
  };

  if (qtyChanged || patch.recalculate) {
    let basis: FoodBasis;
    let version = snap.nutrition_version as number | null;
    let sourceCode = snap.source_code as SourceCode;
    let verification = snap.verification as Verification;
    if (patch.recalculate) {
      const ref: FoodRef | null = row.product_id
        ? { kind: "product", productId: row.product_id as string }
        : row.recipe_id
          ? { kind: "recipe", recipeId: row.recipe_id as string }
          : row.meal_id
            ? { kind: "meal", mealId: row.meal_id as string }
            : null;
      if (!ref) throw new ApiError(400, "not_recalculable", "This entry isn't linked to a saved food");
      const r = await resolveRef(supabase, ref);
      ({ basis, version, sourceCode, verification } = r);
    } else {
      // rescale from the frozen basis so historical values stay consistent
      const b = snap.basis as BasisDTO;
      basis = withTypicalDensity({ ...b, nutrients: normalizeNutrients(b.nutrients) }, row.display_name as string);
    }
    const c = computeForQuantity(basis, quantity, unit);
    (body.log as Record<string, unknown>).quantity_g = c.grams;
    body.snapshot = {
      nutrition_version: version,
      source_code: sourceCode,
      verification,
      basis: basisToDTO(basis),
      ...snapshotColumns(c.nutrients),
    };
  }
  const { error: upErr } = await supabase.rpc("update_food_log", { p_id: id, p: body });
  if (upErr) dbError(upErr);
}

export function rowToEntry(r: Record<string, unknown>): DiaryEntry {
  const s = (Array.isArray(r.food_log_nutrition_snapshots) ? r.food_log_nutrition_snapshots[0] : r.food_log_nutrition_snapshots) as
    | Record<string, unknown>
    | undefined;
  return {
    id: r.id as string,
    clientId: r.client_id as string,
    logDate: r.log_date as string,
    mealType: r.meal_type as MealType,
    loggedAt: r.logged_at as string,
    productId: (r.product_id as string) ?? null,
    recipeId: (r.recipe_id as string) ?? null,
    mealId: (r.meal_id as string) ?? null,
    displayName: r.display_name as string,
    brand: (r.brand as string) ?? null,
    quantity: r.quantity as number,
    unit: r.unit as string,
    quantityG: (r.quantity_g as number) ?? null,
    note: (r.note as string) ?? null,
    nutrients: s ? nutrientsFromRow(s) : emptyNutrients(),
    sourceCode: (s?.source_code as SourceCode) ?? null,
    verification: (s?.verification as Verification) ?? null,
    nutritionVersion: (s?.nutrition_version as number) ?? null,
  };
}

/**
 * Adds `user_id = owner` when reading on someone else's behalf (a coach view, using the service-role
 * client). Owner reads pass no `owner` and rely on RLS as before.
 */
export function scoped<T>(q: T, owner?: string): T {
  return owner ? (q as unknown as { eq(column: string, value: string): T }).eq("user_id", owner) : q;
}

export async function getEntries(supabase: SupabaseClient, from: string, to: string, owner?: string): Promise<DiaryEntry[]> {
  const { data, error } = await scoped(supabase
    .from("food_logs")
    .select("*, food_log_nutrition_snapshots!flns_owner_fk(*), food_products!food_logs_product_owner_fk(image_path, external_image_url), meals!food_logs_meal_owner_fk(food_images!meals_image_owner_fk(storage_path))")
    .gte("log_date", from)
    .lte("log_date", to)
    .order("log_date")
    .order("logged_at")
    .limit(2000), owner);
  if (error) dbError(error);
  const rows = (data ?? []) as Record<string, unknown>[];
  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  const pathOf = (r: Record<string, unknown>) => {
    const p = one(r.food_products as { image_path: string | null } | null);
    const m = one(r.meals as { food_images: { storage_path: string } | { storage_path: string }[] | null } | null);
    return p?.image_path ?? one(m?.food_images ?? null)?.storage_path ?? null;
  };
  const urls = await signedUrls(supabase, rows.map(pathOf));
  return rows.map((r) => {
    const path = pathOf(r);
    const ext = one(r.food_products as { external_image_url: string | null } | null)?.external_image_url ?? null;
    return { ...rowToEntry(r), imageUrl: (path ? urls.get(path) : null) ?? ext };
  });
}
