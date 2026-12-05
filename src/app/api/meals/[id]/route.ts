import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { persistMeal, resolveItems } from "@/server/services/scans";
import { sumNutrients } from "@/lib/nutrition/engine";
import { nutrientsFromRow } from "@/lib/nutrition/nutrients";
import { mealUpdateInput } from "@/lib/validation";
import { signedUrls } from "@/server/images";
import { rememberPortions, usualPortions } from "@/server/services/portions";
import { sanitizeBox } from "@/server/ai/schemas";
import type { FoodRef } from "@/lib/types";

const id = (p: { id: string }) => z.string().uuid().parse(p.id);

export const GET = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { data, error } = await supabase.from("meals").select("*, meal_items!meal_items_owner_fk(*), food_images!meals_image_owner_fk(storage_path)").eq("id", id(params)).maybeSingle();
    if (error) dbError(error);
    if (!data) throw new ApiError(404, "not_found", "Meal not found");
    // scan_history is fetched separately: meals.scan_id has no FK in every deployed schema version
    const { data: scanRow } = data.scan_id
      ? await supabase.from("scan_history").select("result").eq("id", data.scan_id).maybeSingle()
      : { data: null };
    const img = Array.isArray(data.food_images) ? data.food_images[0] : data.food_images;
    const urls = await signedUrls(supabase, [img?.storage_path]);
    const items = ((data.meal_items as Record<string, unknown>[]) ?? [])
      .sort((a, b) => (a.position as number) - (b.position as number))
      .map((i) => {
        const ref: FoodRef | null = i.product_id
          ? { kind: "product", productId: i.product_id as string }
          : i.source_code === "usda" && i.source_record_id
            ? { kind: "usda", fdcId: i.source_record_id as string }
            : i.source_code === "other_db" && typeof i.source_record_id === "string" && i.source_record_id.startsWith("philfct:")
              ? { kind: "philfct", id: i.source_record_id.slice("philfct:".length) }
              : null;
        return {
          id: i.id, name: i.name, ref, quantity: i.quantity, unit: i.unit, grams: i.quantity_g,
          preparation: i.preparation, confidence: i.confidence, verification: i.verification,
          sourceCode: i.source_code, nutrients: nutrientsFromRow(i), status: ref ? "ok" : "unmatched",
        };
      });
    const scan = scanRow as {
      result?: {
        recognition?: { portion_confidence?: string; clarifying_question?: string | null; reference_object?: string | null; notes?: string | null; container?: { type: string; box_2d: number[] | null } | null };
        lowConfidence?: boolean;
        items?: { name?: string; range?: unknown; isInferred?: boolean; category?: string; box?: number[] | null }[];
      };
    } | null;
    const rec = scan?.result?.recognition;
    const usual = await usualPortions(supabase, items.map((i) => i.name as string));
    return {
      container: rec?.container ? { type: rec.container.type, box: sanitizeBox(rec.container.box_2d) } : null,
      usual,
      portionConfidence: rec?.portion_confidence ?? null,
      clarifyingQuestion: rec?.clarifying_question ?? null,
      referenceObject: rec?.reference_object ?? null,
      lowConfidence: scan?.result?.lowConfidence ?? false,
      scanItems: scan?.result?.items?.map((i) => ({ name: i.name ?? null, range: i.range ?? null, isInferred: i.isInferred ?? false, category: i.category ?? null, box: sanitizeBox(i.box) })) ?? [],
      id: data.id, name: data.name, notes: data.notes, isSaved: data.is_saved,
      imageUrl: img?.storage_path ? urls.get(img.storage_path) ?? null : null,
      totals: nutrientsFromRow(data), totalWeightG: data.total_weight_g, items,
    };
  },
  { limits: [LIMITS.read] },
);

/** PATCH /api/meals/:id — replace items (edited quantities, swaps, additions); recomputed server-side. */
export const PATCH = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const mealId = id(params);
    const input = await parseJson(req, mealUpdateInput);
    const { data: existing } = await supabase.from("meals").select("id, is_saved").eq("id", mealId).maybeSingle();
    if (!existing) throw new ApiError(404, "not_found", "Meal not found");
    const items = await resolveItems(supabase, input.items, true);
    const blocked = items.filter((i) => i.status === "needs_conversion");
    if (blocked.length) {
      throw new ApiError(422, "needs_conversion", `Set a weight for: ${blocked.map((b) => b.name).join(", ")}`, {
        items: blocked.map((b) => ({ name: b.name, message: b.message, portions: b.portions })),
      });
    }
    await persistMeal(supabase, { mealId, name: input.name, items, isSaved: input.save ?? (existing.is_saved as boolean), notes: input.notes });
    if (input.remember) await rememberPortions(supabase, items.map((i) => ({ name: i.name, grams: i.grams })));
    return { id: mealId, items, totals: sumNutrients(items.map((i) => i.nutrients)) };
  },
  { limits: [LIMITS.write] },
);

export const DELETE = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { error } = await supabase.from("meals").update({ is_saved: false }).eq("id", id(params));
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
