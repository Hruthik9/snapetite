import { LIMITS, dbError, route } from "@/server/http";

/**
 * GET /api/fiber/suggestions — the user's own foods with the most fiber per serving
 * (current nutrition version, at least 2 g), for one-tap logging on the Fiber page.
 */
export const GET = route(
  async ({ supabase }) => {
    const { data: rows, error } = await supabase
      .from("product_nutrition")
      .select("product_id, fiber_g, energy_kcal, serving_label, serving_size, serving_unit")
      .gte("fiber_g", 2)
      .order("fiber_g", { ascending: false })
      .limit(40);
    if (error) dbError(error);
    const ids = Array.from(new Set((rows ?? []).map((r) => r.product_id as string)));
    if (!ids.length) return [];
    const { data: products, error: pErr } = await supabase.from("food_products").select("id, name, brand").in("id", ids).is("archived_at", null);
    if (pErr) dbError(pErr);
    const names = new Map((products ?? []).map((p) => [p.id as string, { name: p.name as string, brand: (p.brand as string | null) ?? null }]));
    const seen = new Set<string>();
    return (rows ?? [])
      .filter((r) => names.has(r.product_id as string) && !seen.has(r.product_id as string) && seen.add(r.product_id as string))
      .slice(0, 8)
      .map((r) => ({
        productId: r.product_id as string,
        ...names.get(r.product_id as string)!,
        fiberG: r.fiber_g as number,
        kcal: (r.energy_kcal as number | null) ?? null,
        servingLabel: (r.serving_label as string | null) ?? `${r.serving_size} ${r.serving_unit}`,
      }));
  },
  { limits: [LIMITS.read] },
);
