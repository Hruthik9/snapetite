import { LIMITS, dbError, route } from "@/server/http";

/** GET /api/meals — meals the user saved for reuse. */
export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase
      .from("meals")
      .select("id, name, energy_kcal, protein_g, carbs_g, fat_g, total_weight_g, updated_at, meal_items!meal_items_owner_fk(count)")
      .eq("is_saved", true)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) dbError(error);
    return data ?? [];
  },
  { limits: [LIMITS.read] },
);
