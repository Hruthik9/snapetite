import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { copyInput } from "@/lib/validation";

/** POST /api/diary/copy — duplicate a day or a meal (snapshots copied as-is). */
export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, copyInput);
    const { data, error } = await supabase.rpc("copy_food_logs", {
      p_from_date: b.fromDate,
      p_to_date: b.toDate,
      p_from_meal: b.fromMeal ?? null,
      p_to_meal: b.toMeal ?? null,
    });
    if (error) dbError(error);
    return { copied: data as number };
  },
  { limits: [LIMITS.write] },
);
