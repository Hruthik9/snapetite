import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { ApiError, dbError } from "../http";
import { resolveItems } from "./scans";
import { computeRecipe } from "@/lib/nutrition/engine";
import { nutrientsFromRow, NUTRIENT_KEYS } from "@/lib/nutrition/nutrients";
import type { recipeInput } from "@/lib/validation";
import { signedUrls } from "../images";

/** RecipeAnalysisService (persistence half): totals are always recomputed server-side from ingredients. */
export async function saveRecipe(supabase: SupabaseClient, input: z.infer<typeof recipeInput>, id?: string) {
  const items = await resolveItems(supabase, input.ingredients, false);
  const blocked = items.filter((i) => i.status === "needs_conversion");
  if (blocked.length) {
    throw new ApiError(422, "needs_conversion", `Set a weight for: ${blocked.map((b) => b.name).join(", ")}`, {
      items: blocked.map((b) => ({ name: b.name, message: b.message })),
    });
  }
  const r = computeRecipe(items.map((i) => ({ nutrients: i.nutrients, grams: i.grams })), input.servings, input.cookedWeightG);
  const row = {
    name: input.name,
    description: input.description ?? null,
    servings: input.servings,
    cooked_weight_g: input.cookedWeightG ?? null,
    raw_weight_g: r.rawWeightG,
    source_url: input.sourceUrl ?? null,
    instructions: input.instructions ?? null,
    image_id: input.imageId ?? null,
    ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, r.totals[k]])),
  };
  let recipeId = id;
  if (recipeId) {
    const { error } = await supabase.from("recipes").update(row).eq("id", recipeId);
    if (error) dbError(error);
    const { error: e2 } = await supabase.from("recipe_ingredients").delete().eq("recipe_id", recipeId);
    if (e2) dbError(e2);
  } else {
    const { data, error } = await supabase.from("recipes").insert(row).select("id").single();
    if (error) dbError(error);
    recipeId = data.id as string;
  }
  const { error } = await supabase.from("recipe_ingredients").insert(
    items.map((it, i) => ({
      recipe_id: recipeId,
      position: i,
      product_id: it.ref?.kind === "product" ? it.ref.productId : null,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      quantity_g: it.grams,
      preparation: it.preparation,
      verification: it.status === "ok" ? it.verification : "estimated",
      source_code: it.sourceCode,
      source_record_id: it.sourceRecordId,
      ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, it.nutrients[k]])),
    })),
  );
  if (error) {
    if (!id) await supabase.from("recipes").delete().eq("id", recipeId!);
    dbError(error);
  }
  return { id: recipeId!, totals: r.totals, perServing: r.perServing, partial: r.partial, unmatched: items.filter((i) => i.status === "unmatched").map((i) => i.name) };
}

export async function getRecipe(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from("recipes")
    .select("*, recipe_ingredients!recipe_ingredients_owner_fk(*), food_images!recipes_image_owner_fk(storage_path)")
    .eq("id", id)
    .maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "not_found", "Recipe not found");
  const img = Array.isArray(data.food_images) ? data.food_images[0] : data.food_images;
  const urls = await signedUrls(supabase, [img?.storage_path]);
  const totals = nutrientsFromRow(data);
  const ingredients = ((data.recipe_ingredients as Record<string, unknown>[]) ?? [])
    .sort((a, b) => (a.position as number) - (b.position as number))
    .map((i) => ({
      id: i.id as string,
      name: i.name as string,
      quantity: i.quantity as number,
      unit: i.unit as string,
      grams: (i.quantity_g as number) ?? null,
      preparation: (i.preparation as string) ?? null,
      sourceCode: (i.source_code as string) ?? null,
      sourceRecordId: (i.source_record_id as string) ?? null,
      productId: (i.product_id as string) ?? null,
      verification: i.verification as string,
      nutrients: nutrientsFromRow(i),
    }));
  return {
    id: data.id as string,
    name: data.name as string,
    description: data.description as string | null,
    servings: data.servings as number,
    cookedWeightG: data.cooked_weight_g as number | null,
    rawWeightG: data.raw_weight_g as number | null,
    sourceUrl: data.source_url as string | null,
    instructions: data.instructions as string | null,
    imageUrl: img?.storage_path ? urls.get(img.storage_path) ?? null : null,
    totals,
    ingredients,
    updatedAt: data.updated_at as string,
  };
}
