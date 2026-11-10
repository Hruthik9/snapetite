import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../log";
import { ApiError, dbError } from "../http";
import { defaultTermKey, matchDefault, matchLibrary, type FoodDefault, type LibraryFood } from "@/lib/nutrition/defaults";

/** Explicit defaults ("whey protein" → product). Empty when the table isn't migrated yet. */
export async function listDefaults(supabase: SupabaseClient): Promise<FoodDefault[]> {
  const { data, error } = await supabase.from("food_defaults").select("term_key, product_id");
  if (error) {
    log("warn", "food_defaults_read_failed", { code: error.code, message: error.message });
    return [];
  }
  return (data ?? []).map((r) => ({ termKey: r.term_key as string, productId: r.product_id as string }));
}

async function listLibrary(supabase: SupabaseClient): Promise<LibraryFood[]> {
  const { data, error } = await supabase.rpc("search_my_foods", { p_query: "", p_limit: 300 });
  if (error) {
    log("warn", "library_read_failed", { code: error.code, message: error.message });
    return [];
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ id: r.product_id as string, name: r.name as string, useCount: (r.use_count as number) ?? 0 }));
}

export type MyFoodMatch = { productId: string; via: "default" | "library"; term?: string };

/**
 * Build a matcher for "use my own food": explicit default first, then the best match in the
 * user's library. Loaded once per request and reused for every item.
 */
export async function myFoodMatcher(supabase: SupabaseClient): Promise<(texts: (string | null | undefined)[]) => MyFoodMatch | null> {
  const [defaults, library] = await Promise.all([listDefaults(supabase), listLibrary(supabase)]);
  const live = new Set(library.map((f) => f.id));
  const usable = defaults.filter((d) => live.has(d.productId)); // skip defaults pointing at deleted foods
  return (texts) => {
    const d = matchDefault(texts, usable);
    if (d) return { productId: d.productId, via: "default", term: d.termKey };
    const f = matchLibrary(texts, library);
    return f ? { productId: f.id, via: "library" } : null;
  };
}

export async function defaultsForProduct(supabase: SupabaseClient, productId: string): Promise<{ available: boolean; terms: string[] }> {
  const { data, error } = await supabase.from("food_defaults").select("term_key").eq("product_id", productId).order("term_key");
  if (error) return { available: false, terms: [] };
  return { available: true, terms: (data ?? []).map((r) => r.term_key as string) };
}

/** Make `productId` the default for `term`. Returns the product it replaced, if any. */
export async function setDefault(supabase: SupabaseClient, productId: string, term: string): Promise<{ termKey: string; replacedProductId: string | null }> {
  const termKey = defaultTermKey(term);
  if (termKey.length < 2) throw new ApiError(400, "invalid_term", "Enter a food name like “milk” or “whey protein”.");
  const { data: prev } = await supabase.from("food_defaults").select("product_id").eq("term_key", termKey).maybeSingle();
  const { error } = await supabase.from("food_defaults").upsert({ term_key: termKey, product_id: productId }, { onConflict: "user_id,term_key" });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") throw new ApiError(503, "defaults_unavailable", "Run the food-defaults SQL in Supabase first (supabase/migrations/20261110145423_food_defaults.sql).");
    dbError(error);
  }
  const replaced = (prev?.product_id as string | undefined) ?? null;
  return { termKey, replacedProductId: replaced && replaced !== productId ? replaced : null };
}

export async function removeDefault(supabase: SupabaseClient, productId: string, term: string) {
  const { error } = await supabase.from("food_defaults").delete().eq("product_id", productId).eq("term_key", defaultTermKey(term));
  if (error) dbError(error);
}

/** All defaults with product names (for My Foods badges). */
export async function allDefaults(supabase: SupabaseClient) {
  const defaults = await listDefaults(supabase);
  const byProduct: Record<string, string[]> = {};
  for (const d of defaults) (byProduct[d.productId] ??= []).push(d.termKey);
  return byProduct;
}
