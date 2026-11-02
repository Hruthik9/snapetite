import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { getProduct, saveProduct } from "@/server/services/food-library";
import { productInput } from "@/lib/validation";

const id = (p: { id: string }) => z.string().uuid().parse(p.id);

/** GET /api/foods/:id — product with current nutrition, barcodes and library status. */
export const GET = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { candidate, barcodes, row } = await getProduct(supabase, id(params));
    return { product: candidate, barcodes, createdAt: row.created_at, updatedAt: row.updated_at, flavor: row.flavor, archived: Boolean(row.archived_at) };
  },
  { limits: [LIMITS.read] },
);

/**
 * PATCH /api/foods/:id — edit. Verified profiles require expectedVersion (optimistic concurrency),
 * so a stale screen can't silently overwrite. Each change creates a new immutable version.
 */
export const PATCH = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const input = await parseJson(req, productInput);
    return saveProduct(supabase, { ...input, productId: id(params) });
  },
  { limits: [LIMITS.write] },
);

/** DELETE /api/foods/:id — removes the product; diary entries keep their nutrition snapshots. */
export const DELETE = route<{ id: string }>(
  async ({ supabase, params }) => {
    const pid = id(params);
    const { data: imgs } = await supabase.from("food_images").select("storage_path").eq("product_id", pid);
    const { error } = await supabase.from("food_products").delete().eq("id", pid);
    if (error) dbError(error);
    const paths = (imgs ?? []).map((i) => i.storage_path as string);
    if (paths.length) {
      await supabase.storage.from("food-images").remove(paths);
      await supabase.from("food_images").delete().in("storage_path", paths);
    }
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
