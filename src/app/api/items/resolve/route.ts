import { z } from "zod";
import { LIMITS, parseJson, route } from "@/server/http";
import { resolveItems } from "@/server/services/scans";
import { sumNutrients } from "@/lib/nutrition/engine";
import { itemRefInput } from "@/lib/validation";

const body = z.object({ items: z.array(itemRefInput).max(80), estimated: z.boolean().default(false) });

/** POST /api/items/resolve — deterministic nutrition for meal/recipe items being edited (nothing saved). */
export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, body);
    const items = await resolveItems(supabase, b.items, b.estimated);
    return { items, totals: sumNutrients(items.map((i) => i.nutrients)) };
  },
  { limits: [LIMITS.lookup] },
);
