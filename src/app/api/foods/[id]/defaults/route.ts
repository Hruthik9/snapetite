import { z } from "zod";
import { ApiError, LIMITS, parseJson, route } from "@/server/http";
import { defaultsForProduct, removeDefault, setDefault } from "@/server/services/food-defaults";

const pid = (p: { id: string }) => z.string().uuid().parse(p.id);
const body = z.object({ term: z.string().trim().min(2).max(60) });

/** GET /api/foods/:id/defaults — the generic terms this food is the default for. */
export const GET = route<{ id: string }>(async ({ supabase, params }) => defaultsForProduct(supabase, pid(params)), { limits: [LIMITS.read] });

/** POST /api/foods/:id/defaults { term } — use this food whenever `term` is mentioned. */
export const POST = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const productId = pid(params);
    const { term } = await parseJson(req, body);
    const { data: p } = await supabase.from("food_products").select("id").eq("id", productId).maybeSingle();
    if (!p) throw new ApiError(404, "not_found", "Food not found");
    const r = await setDefault(supabase, productId, term);
    let replacedName: string | null = null;
    if (r.replacedProductId) {
      const { data } = await supabase.from("food_products").select("name").eq("id", r.replacedProductId).maybeSingle();
      replacedName = (data?.name as string | undefined) ?? null;
    }
    return { termKey: r.termKey, replacedName };
  },
  { limits: [LIMITS.write], status: 201 },
);

/** DELETE /api/foods/:id/defaults?term= */
export const DELETE = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const term = z.string().trim().min(1).max(60).parse(new URL(req.url).searchParams.get("term"));
    await removeDefault(supabase, pid(params), term);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
