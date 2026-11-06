import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { isoDate } from "@/lib/validation";
import { MEAL_TYPES } from "@/lib/types";
import { NUTRIENT_KEYS } from "@/lib/nutrition/nutrients";
import { uuid as newId } from "@/lib/utils";

const input = z.object({ date: isoDate, mealType: z.enum(MEAL_TYPES).optional(), clientId: z.string().uuid().optional() });

/**
 * POST /api/diary/:id/again — log the same food & amount again (e.g. today's coffee).
 * Copies the frozen snapshot so the numbers match what you logged before. Idempotent by clientId.
 */
export const POST = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const id = z.string().uuid().parse(params.id);
    const b = await parseJson(req, input);
    const { data: src, error } = await supabase.from("food_logs").select("*, food_log_nutrition_snapshots!flns_owner_fk(*)").eq("id", id).maybeSingle();
    if (error) dbError(error);
    if (!src) throw new ApiError(404, "not_found", "Entry not found");
    const snap = (Array.isArray(src.food_log_nutrition_snapshots) ? src.food_log_nutrition_snapshots[0] : src.food_log_nutrition_snapshots) as Record<string, unknown> | null;
    if (!snap) throw new ApiError(409, "no_snapshot", "This entry has no nutrition snapshot to copy");
    const clientId = b.clientId ?? newId();
    const { data: row, error: insErr } = await supabase
      .from("food_logs")
      .insert({
        client_id: clientId,
        log_date: b.date,
        meal_type: b.mealType ?? src.meal_type,
        product_id: src.product_id,
        recipe_id: src.recipe_id,
        meal_id: src.meal_id,
        display_name: src.display_name,
        brand: src.brand,
        quantity: src.quantity,
        unit: src.unit,
        quantity_g: src.quantity_g,
        note: src.note,
      })
      .select("id")
      .single();
    if (insErr) {
      if (insErr.code === "23505") return { id: null, duplicate: true };
      dbError(insErr);
    }
    const { error: snapErr } = await supabase.from("food_log_nutrition_snapshots").insert({
      food_log_id: row.id,
      nutrition_version: snap.nutrition_version,
      source_code: snap.source_code,
      verification: snap.verification,
      basis: snap.basis,
      ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, snap[k] ?? null])),
    });
    if (snapErr) {
      await supabase.from("food_logs").delete().eq("id", row.id);
      dbError(snapErr);
    }
    return { id: row.id as string, duplicate: false };
  },
  { limits: [LIMITS.write], status: 201 },
);
