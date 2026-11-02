import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";

const body = z.object({ version: z.number().int().positive() });

/** POST /api/foods/:id/revert — restore an earlier version as a new version (history preserved). */
export const POST = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const { version } = await parseJson(req, body);
    const { data, error } = await supabase.rpc("revert_product_nutrition", { p_product_id: z.string().uuid().parse(params.id), p_version: version });
    if (error) dbError(error);
    return { version: data as number };
  },
  { limits: [LIMITS.write] },
);
