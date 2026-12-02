import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { profileInput } from "@/lib/validation";
import { isPrimaryCoachEmail } from "@/lib/coaching";

export const GET = route(
  async ({ supabase, user }) => {
    const [p, prefs, goal] = await Promise.all([
      supabase.from("user_profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("user_preferences").select("*").maybeSingle(),
      supabase.from("nutrition_goals").select("*").order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (p.error) dbError(p.error);
    return {
      email: user.email,
      emailVerified: Boolean(user.email_confirmed_at),
      isCoach: Boolean(p.data?.is_coach) || isPrimaryCoachEmail(user.email),
      profile: p.data,
      preferences: prefs.data,
      goals: goal.data,
    };
  },
  { limits: [LIMITS.read] },
);

export const PATCH = route(
  async ({ req, supabase, user }) => {
    const b = await parseJson(req, profileInput);
    const row: Record<string, unknown> = {};
    const map: [keyof typeof b, string][] = [
      ["displayName", "display_name"], ["birthDate", "birth_date"], ["sex", "sex"], ["heightCm", "height_cm"],
      ["weightKg", "weight_kg"], ["activityLevel", "activity_level"], ["goalType", "goal_type"],
      ["targetWeightKg", "target_weight_kg"], ["weeklyRateKg", "weekly_rate_kg"], ["timezone", "timezone"],
      ["bodyFatPct", "body_fat_pct"], ["dailyMovement", "daily_movement"], ["workoutsPerWeek", "workouts_per_week"],
      ["workoutMinutes", "workout_minutes"], ["workoutIntensity", "workout_intensity"],
      ["maintenanceMethod", "maintenance_method"], ["maintenanceKcal", "maintenance_kcal"],
    ];
    for (const [k, col] of map) if (b[k] !== undefined) row[col] = b[k];
    if (b.isCoach !== undefined) row.is_coach = isPrimaryCoachEmail(user.email) ? true : b.isCoach;
    if (b.completeOnboarding) row.onboarded_at = new Date().toISOString();
    const { error } = await supabase.from("user_profiles").upsert({ id: user.id, ...row });
    if (error) {
      if (error.code === "PGRST204" || error.code === "42703") {
        // Retry without is_coach if the coach-role migration hasn't been applied yet and user chose false
        if ("is_coach" in row && row.is_coach === false) {
          const rest = { ...row };
          delete rest.is_coach;
          const retry = await supabase.from("user_profiles").upsert({ id: user.id, ...rest });
          if (!retry.error) return { ok: true };
        }
        if ("is_coach" in row && /is_coach/.test(error.message ?? "")) {
          throw new ApiError(503, "coach_role_unavailable", "Run the coach-role SQL in Supabase first (supabase/migrations/20261202181500_coach_role.sql).");
        }
        throw new ApiError(503, "energy_model_unavailable", "Run the energy-model SQL in Supabase first (supabase/migrations/20261108073508_energy_model.sql).");
      }
      dbError(error);
    }
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
