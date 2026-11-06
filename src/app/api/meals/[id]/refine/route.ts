import { z } from "zod";
import { ApiError, LIMITS, parseJson, route } from "@/server/http";
import { refineMeal } from "@/server/services/scans";
import { itemRefInput } from "@/lib/validation";

export const maxDuration = 60;

const input = z.object({
  correction: z.string().trim().min(2, "Say what to change").max(500),
  name: z.string().trim().max(120).default("Meal"),
  items: z.array(itemRefInput).max(40),
});

/** POST /api/meals/:id/refine — apply a natural-language correction ("no rice, 2 eggs not 1"). */
export const POST = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const mealId = z.string().uuid().parse(params.id);
    const body = await parseJson(req, input);
    const { data: existing } = await supabase.from("meals").select("id").eq("id", mealId).maybeSingle();
    if (!existing) throw new ApiError(404, "not_found", "Meal not found");
    const r = await refineMeal(supabase, mealId, body.items, body.correction, body.name);
    if (!("mealId" in r.result)) throw new ApiError(422, "empty_meal", "Couldn't apply that correction");
    return { items: r.result.items, clarifyingQuestion: r.result.recognition.clarifying_question, name: r.result.recognition.meal_name };
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily] },
);
