import { z } from "zod";
import { LIMITS, parseQuery, route } from "@/server/http";
import { searchFoods } from "@/server/services/nutrition-lookup";

const q = z.object({
  q: z.string().max(100).default(""),
  external: z.enum(["0", "1"]).default("1"),
  generic: z.enum(["0", "1"]).default("0"),
});

/** GET /api/foods/search?q=&external=1&generic=0 — personal foods (frequency-ranked), recipes, USDA, Open Food Facts. */
export const GET = route(
  async ({ req, supabase }) => {
    const p = parseQuery(req, q);
    return searchFoods(supabase, p.q, { external: p.external === "1", generic: p.generic === "1" });
  },
  { limits: [LIMITS.lookup] },
);
