import { format } from "date-fns";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { goalsInput } from "@/lib/validation";
import { calculateGoals, goalInputFromProfile } from "@/lib/nutrition/goals";

export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase.from("nutrition_goals").select("*").order("effective_from", { ascending: false }).limit(30);
    if (error) dbError(error);
    return data ?? [];
  },
  { limits: [LIMITS.read] },
);

/** POST /api/goals — set targets effective from a date (default today). Past days keep their old targets. */
export const POST = route(
  async ({ req, supabase, user }) => {
    const b = await parseJson(req, goalsInput);
    let bmr: number | null = null;
    let tdee: number | null = null;
    const { data: p } = await supabase.from("user_profiles").select("*").eq("id", user.id).maybeSingle();
    const gi = goalInputFromProfile(p);
    let equation: string | null = null;
    if (gi) {
      const g = calculateGoals(gi);
      bmr = g.bmrKcal;
      tdee = g.tdeeKcal;
      equation = g.breakdown.override !== null ? `${p?.maintenance_method ?? "manual"}_maintenance` : g.equation;
    }
    const { error } = await supabase.from("nutrition_goals").upsert(
      {
        effective_from: b.effectiveFrom ?? format(new Date(), "yyyy-MM-dd"),
        method: b.method,
        equation,
        bmr_kcal: bmr,
        tdee_kcal: tdee,
        calorie_target_kcal: b.calorieTargetKcal,
        protein_g: b.proteinG,
        carbs_g: b.carbsG,
        fat_g: b.fatG,
        fiber_g: b.fiberG ?? null,
        sugars_g: b.sugarsG ?? null,
        sodium_mg: b.sodiumMg ?? 2300,
      },
      { onConflict: "user_id,effective_from" },
    );
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
