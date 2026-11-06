import { z } from "zod";
import { parseQuery, route } from "@/server/http";
import { NUTRIENT_KEYS } from "@/lib/nutrition/nutrients";

const TABLES = [
  "user_profiles", "user_preferences", "nutrition_goals", "food_products", "product_barcodes", "product_nutrition",
  "product_nutrition_versions", "saved_foods", "food_logs", "food_log_nutrition_snapshots", "meals", "meal_items",
  "recipes", "recipe_ingredients", "water_logs", "weight_logs", "body_measurements", "activity_logs", "scan_history", "food_images",
] as const;

function csvCell(v: unknown) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
}

/** GET /api/account/export?format=json|csv — full data export (JSON) or diary export (CSV). */
export const GET = route(
  async ({ req, supabase, user }) => {
    const { format } = parseQuery(req, z.object({ format: z.enum(["json", "csv"]).default("json") }));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      const { data } = await supabase
        .from("food_logs")
        .select("log_date, meal_type, display_name, brand, quantity, unit, quantity_g, food_log_nutrition_snapshots!flns_owner_fk(*)")
        .order("log_date")
        .limit(50000);
      const header = ["date", "meal", "food", "brand", "quantity", "unit", "grams", "source", "verification", ...NUTRIENT_KEYS];
      const lines = [header.join(",")];
      for (const r of data ?? []) {
        const s = (Array.isArray(r.food_log_nutrition_snapshots) ? r.food_log_nutrition_snapshots[0] : r.food_log_nutrition_snapshots) as Record<string, unknown> | null;
        lines.push([r.log_date, r.meal_type, r.display_name, r.brand, r.quantity, r.unit, r.quantity_g, s?.source_code, s?.verification, ...NUTRIENT_KEYS.map((k) => s?.[k])].map(csvCell).join(","));
      }
      return new Response(lines.join("\n"), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nutrition-diary-${stamp}.csv"`, "Cache-Control": "private, no-store" },
      });
    }
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), user: { id: user.id, email: user.email } };
    for (const t of TABLES) {
      const { data } = await supabase.from(t).select("*").limit(100000);
      out[t] = data ?? [];
    }
    return new Response(JSON.stringify(out, null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="nutrition-export-${stamp}.json"`, "Cache-Control": "private, no-store" },
    });
  },
  { limits: [{ bucket: "export", limit: 10, windowSeconds: 3600 }] },
);
