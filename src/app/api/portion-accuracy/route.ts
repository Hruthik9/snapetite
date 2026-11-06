import { z } from "zod";
import { LIMITS, dbError, route } from "@/server/http";
import { allSamples } from "@/server/services/portions";
import { scoreboard } from "@/lib/nutrition/portion-accuracy";

/** GET /api/portion-accuracy — every weighed sample plus the AI-vs-depth scoreboard. */
export const GET = route(
  async ({ supabase }) => {
    const { available, samples } = await allSamples(supabase);
    return { available, samples, scoreboard: scoreboard(samples) };
  },
  { limits: [LIMITS.read] },
);

/** DELETE /api/portion-accuracy?mealId= — drop one meal from the test (e.g. a bad weigh-in). */
export const DELETE = route(
  async ({ req, supabase }) => {
    const mealId = z.string().uuid().parse(new URL(req.url).searchParams.get("mealId"));
    const { error } = await supabase.from("portion_samples").delete().eq("meal_id", mealId);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
