import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { isoDate } from "@/lib/validation";
import { EXERCISES, exerciseKcal } from "@/lib/nutrition/exercise";
import { uuid as newId } from "@/lib/utils";

const input = z.object({
  date: isoDate,
  activity: z.enum(EXERCISES.map((e) => e.id) as [string, ...string[]]),
  intensity: z.enum(["light", "moderate", "vigorous"]),
  durationMin: z.number().min(1).max(600),
  /** override the estimate (e.g. from a watch) */
  caloriesBurnedKcal: z.number().min(0).max(5000).nullish(),
});

/** POST /api/activity/workout — log one workout; kcal estimated from MET × latest weight unless given. */
export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, input);
    let kcal = b.caloriesBurnedKcal ?? null;
    if (kcal === null) {
      const [w, p] = await Promise.all([
        supabase.from("weight_logs").select("weight_kg").order("log_date", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("user_profiles").select("weight_kg").maybeSingle(),
      ]);
      const weight = (w.data?.weight_kg as number | undefined) ?? (p.data?.weight_kg as number | undefined) ?? null;
      kcal = exerciseKcal(b.activity, b.intensity, b.durationMin, weight);
      if (kcal === null) throw new ApiError(422, "needs_weight", "Add your weight (Progress → Weight) so we can estimate calories burned, or enter the calories yourself.");
    }
    const id = newId();
    const { error } = await supabase.from("activity_logs").insert({
      log_date: b.date,
      source: `workout:${id}`,
      activity: b.activity,
      intensity: b.intensity,
      duration_min: b.durationMin,
      calories_burned_kcal: kcal,
    });
    if (error) dbError(error);
    return { id, caloriesBurnedKcal: kcal };
  },
  { limits: [LIMITS.write], status: 201 },
);

/** DELETE /api/activity/workout?id=<uuid> */
export const DELETE = route(
  async ({ req, supabase }) => {
    const id = z.string().uuid().parse(new URL(req.url).searchParams.get("id"));
    const { error } = await supabase.from("activity_logs").delete().eq("source", `workout:${id}`);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
