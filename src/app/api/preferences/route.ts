import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { preferencesInput } from "@/lib/validation";

export const PATCH = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, preferencesInput);
    const row: Record<string, unknown> = {};
    if (b.theme) row.theme = b.theme;
    if (b.unitSystem) row.unit_system = b.unitSystem;
    if (b.showMicros !== undefined) row.show_micros = b.showMicros;
    if (b.insightsEnabled !== undefined) row.insights_enabled = b.insightsEnabled;
    if (b.waterGoalMl !== undefined) row.water_goal_ml = b.waterGoalMl;
    if (b.addExerciseToBudget !== undefined) row.add_exercise_to_budget = b.addExerciseToBudget;
    if (b.plateDiameterCm !== undefined) row.plate_diameter_cm = b.plateDiameterCm;
    if (b.bowlDiameterCm !== undefined) row.bowl_diameter_cm = b.bowlDiameterCm;
    if (b.portionTestMode !== undefined) row.portion_test_mode = b.portionTestMode;
    const { error } = await supabase.from("user_preferences").upsert(row, { onConflict: "user_id" });
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
