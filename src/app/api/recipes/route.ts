import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { saveRecipe } from "@/server/services/recipes";
import { recipeInput } from "@/lib/validation";

/** GET /api/recipes — saved recipes with per-serving nutrition. */
export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase
      .from("recipes")
      .select("id, name, servings, energy_kcal, protein_g, carbs_g, fat_g, cooked_weight_g, updated_at")
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(200);
    if (error) dbError(error);
    return (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      servings: r.servings,
      perServing: {
        energy_kcal: r.energy_kcal !== null ? r.energy_kcal / r.servings : null,
        protein_g: r.protein_g !== null ? r.protein_g / r.servings : null,
        carbs_g: r.carbs_g !== null ? r.carbs_g / r.servings : null,
        fat_g: r.fat_g !== null ? r.fat_g / r.servings : null,
      },
      updatedAt: r.updated_at,
    }));
  },
  { limits: [LIMITS.read] },
);

/** POST /api/recipes — save a recipe; totals recomputed from ingredient references. */
export const POST = route(
  async ({ req, supabase }) => saveRecipe(supabase, await parseJson(req, recipeInput)),
  { limits: [LIMITS.write], status: 201 },
);
