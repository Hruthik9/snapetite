import { z } from "zod";
import { LIMITS, parseJson, route } from "@/server/http";
import { importExternal } from "@/server/services/food-library";
import { foodRefSchema } from "@/lib/validation";

const body = z.object({ ref: foodRefSchema, saveToLibrary: z.boolean().default(true) });

/** POST /api/foods/import — copy a USDA/Open Food Facts record into My Foods (re-fetched server-side). */
export const POST = route(
  async ({ req, supabase }) => {
    const { ref, saveToLibrary } = await parseJson(req, body);
    if (ref.kind !== "usda" && ref.kind !== "off") throw new z.ZodError([{ code: "custom", path: ["ref"], message: "Only external refs", input: ref }]);
    return { productId: await importExternal(supabase, ref, saveToLibrary) };
  },
  { limits: [LIMITS.write], status: 201 },
);
