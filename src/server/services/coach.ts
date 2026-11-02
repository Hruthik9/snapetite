import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Goals } from "@/lib/types";
import type { Nutrients } from "@/lib/nutrition/nutrients";

/**
 * Macro coach: deterministic suggestions from the user's own frequent foods that fit what's left today.
 * General guidance only — not medical or dietetic advice.
 */
export async function coach(supabase: SupabaseClient, goals: Goals | null, totals: Nutrients) {
  if (!goals) return null;
  const remaining = {
    kcal: goals.calorieTargetKcal - (totals.energy_kcal ?? 0),
    protein: goals.proteinG - (totals.protein_g ?? 0),
    carbs: goals.carbsG - (totals.carbs_g ?? 0),
    fat: goals.fatG - (totals.fat_g ?? 0),
  };
  const { data } = await supabase.rpc("search_my_foods", { p_query: "", p_limit: 60 });
  const foods = ((data ?? []) as Record<string, number | string | null>[]).filter(
    (f) => typeof f.energy_kcal === "number" && (f.energy_kcal as number) > 0 && (f.energy_kcal as number) <= Math.max(remaining.kcal, 0) + 25,
  );
  const proteinFocus = remaining.protein > 20 && remaining.protein * 4 > remaining.kcal * 0.3;
  const scored = foods
    .map((f) => {
      const kcal = f.energy_kcal as number;
      const p = (f.protein_g as number) ?? 0;
      const c = (f.carbs_g as number) ?? 0;
      const fat = (f.fat_g as number) ?? 0;
      // penalize overshooting any remaining macro
      const over = Math.max(0, c - Math.max(remaining.carbs, 0)) * 4 + Math.max(0, fat - Math.max(remaining.fat, 0)) * 9;
      const score = (proteinFocus ? (p * 4) / kcal : 1 - Math.abs(kcal - remaining.kcal / 2) / Math.max(remaining.kcal, 1)) - over / Math.max(kcal, 1) + Math.log1p((f.use_count as number) ?? 0) * 0.05;
      return { productId: f.product_id as string, name: f.name as string, brand: (f.brand as string) ?? null, servingLabel: (f.serving_label as string) ?? `${f.serving_size} ${f.serving_unit}`, kcal, protein: p, carbs: c, fat, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  let message: string;
  if (remaining.kcal < -50) message = `You're about ${Math.round(-remaining.kcal)} kcal over today's target.`;
  else if (remaining.kcal < 100) message = "You're right around today's calorie target.";
  else if (proteinFocus) message = `${Math.round(remaining.kcal)} kcal left, and protein is the gap (${Math.round(remaining.protein)} g to go). Higher-protein picks below.`;
  else message = `${Math.round(remaining.kcal)} kcal left: ${Math.max(0, Math.round(remaining.protein))} g protein, ${Math.max(0, Math.round(remaining.carbs))} g carbs, ${Math.max(0, Math.round(remaining.fat))} g fat.`;
  return { remaining, message, suggestions: remaining.kcal > 50 ? scored : [] };
}
