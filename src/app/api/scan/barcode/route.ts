import { z } from "zod";
import { LIMITS, parseJson, route } from "@/server/http";
import { lookupBarcode } from "@/server/services/nutrition-lookup";

const body = z.object({ code: z.string().min(6).max(20), format: z.string().max(20).nullish() });

/** POST /api/scan/barcode — personal library first, then Open Food Facts + USDA. */
export const POST = route(
  async ({ req, supabase }) => {
    const { code, format } = await parseJson(req, body);
    const result = await lookupBarcode(supabase, code, format);
    await supabase.from("scan_history").insert({
      mode: "barcode",
      status: "completed",
      barcode: result.gtin,
      matched_product_id: result.personal?.productId ?? null,
      result: { personal: Boolean(result.personal), candidates: result.candidates.length, needsLabel: result.needsLabel },
      completed_at: new Date().toISOString(),
    });
    return result;
  },
  { limits: [LIMITS.lookup] },
);
