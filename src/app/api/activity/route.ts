import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { isoDate } from "@/lib/validation";

/** POST /api/activity — manual calories burned / steps (kept separate from intake; never auto-added to budget). */
export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, z.object({ date: isoDate, caloriesBurnedKcal: z.number().min(0).max(10000).nullish(), steps: z.number().int().min(0).max(200000).nullish() }));
    const { error } = await supabase.from("activity_logs").upsert(
      { log_date: b.date, calories_burned_kcal: b.caloriesBurnedKcal ?? null, steps: b.steps ?? null, source: "manual" },
      { onConflict: "user_id,log_date,source" },
    );
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write], status: 201 },
);
