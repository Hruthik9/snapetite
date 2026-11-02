import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";

const body = z.object({ favorite: z.boolean().optional(), saved: z.boolean().optional() });

/** POST /api/foods/:id/favorite — toggle favorite / library membership. */
export const POST = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const pid = z.string().uuid().parse(params.id);
    const b = await parseJson(req, body);
    if (b.saved === false) {
      const { error } = await supabase.from("saved_foods").delete().eq("product_id", pid);
      if (error) dbError(error);
      return { ok: true };
    }
    const { error } = await supabase
      .from("saved_foods")
      .upsert({ product_id: pid, ...(b.favorite !== undefined ? { is_favorite: b.favorite } : {}) }, { onConflict: "user_id,product_id" });
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
