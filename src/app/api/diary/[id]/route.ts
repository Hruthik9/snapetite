import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { updateLog } from "@/server/services/diary";
import { logPatch } from "@/lib/validation";

const id = (p: { id: string }) => z.string().uuid().parse(p.id);

/** PATCH /api/diary/:id — quantity/meal/date edits rescale from the frozen snapshot; recalculate=true re-reads the food. */
export const PATCH = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    await updateLog(supabase, id(params), await parseJson(req, logPatch));
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);

export const DELETE = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { error } = await supabase.from("food_logs").delete().eq("id", id(params));
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
