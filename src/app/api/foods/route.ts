import { z } from "zod";
import { LIMITS, parseJson, parseQuery, route } from "@/server/http";
import { listLibrary, saveProduct } from "@/server/services/food-library";
import { productInput } from "@/lib/validation";

const q = z.object({ q: z.string().max(100).optional(), favorites: z.enum(["0", "1"]).optional() });

/** GET /api/foods — My Foods library. */
export const GET = route(
  async ({ req, supabase }) => {
    const p = parseQuery(req, q);
    return listLibrary(supabase, { q: p.q, favoritesOnly: p.favorites === "1" });
  },
  { limits: [LIMITS.read] },
);

/** POST /api/foods — save a product (e.g. after confirming a scanned label). */
export const POST = route(
  async ({ req, supabase }) => {
    const input = await parseJson(req, productInput);
    if (input.productId) input.productId = undefined; // creation only; edits use PATCH
    return saveProduct(supabase, input);
  },
  { limits: [LIMITS.write], status: 201 },
);
