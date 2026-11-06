import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { mealSamples } from "@/server/services/portions";
import { TOTAL_KEY } from "@/lib/nutrition/portion-accuracy";

const mealIdOf = (p: { id: string }) => z.string().uuid().parse(p.id);
const grams = z.number().min(0).max(9999);

/** GET /api/meals/:id/portions — this meal's accuracy-test rows (AI / depth / measured grams). */
export const GET = route<{ id: string }>(
  async ({ supabase, params }) => mealSamples(supabase, mealIdOf(params)),
  { limits: [LIMITS.read] },
);

const putInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("depth"),
    items: z.array(z.object({ itemName: z.string().trim().min(1).max(200), category: z.string().max(40).nullish(), depthG: grams.nullable(), meta: z.record(z.string(), z.unknown()).nullish() })).max(41),
  }),
  z.object({
    kind: z.literal("actual"),
    items: z.array(z.object({ itemName: z.string().trim().min(1).max(200), category: z.string().max(40).nullish(), actualG: grams.nullable() })).max(41),
  }),
]);

/**
 * PUT /api/meals/:id/portions — save shadow depth estimates or measured weights.
 * Each kind writes only its own column, so depth and weights never overwrite each other.
 */
export const PUT = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const mealId = mealIdOf(params);
    const b = await parseJson(req, putInput);
    const { data: meal } = await supabase.from("meals").select("id").eq("id", mealId).maybeSingle();
    if (!meal) throw new ApiError(404, "not_found", "Meal not found");
    const rows =
      b.kind === "depth"
        ? b.items.map((i) => ({ meal_id: mealId, item_name: i.itemName, ...(i.category ? { category: i.category } : {}), depth_g: i.depthG === null ? null : Math.round(i.depthG), depth_meta: i.meta ?? null }))
        : b.items.map((i) => ({ meal_id: mealId, item_name: i.itemName, ...(i.category ? { category: i.category } : {}), actual_g: i.actualG === null ? null : Math.round(i.actualG) }));
    if (!rows.length) return { ok: true, saved: 0 };
    // rows in one request must share a shape; split those with/without category
    const groups = [rows.filter((r) => "category" in r), rows.filter((r) => !("category" in r))].filter((g) => g.length);
    for (const g of groups) {
      const { error } = await supabase.from("portion_samples").upsert(g, { onConflict: "user_id,meal_id,item_name" });
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205") throw new ApiError(503, "portions_unavailable", "Run the portion-accuracy SQL in Supabase first (see the setup note).");
        dbError(error);
      }
    }
    return { ok: true, saved: rows.length, total: rows.some((r) => r.item_name === TOTAL_KEY) };
  },
  { limits: [LIMITS.write] },
);
