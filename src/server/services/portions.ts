import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../log";
import { blendUsual, portionKey, type PortionSample } from "@/lib/nutrition/portion-accuracy";

/**
 * Portion accuracy test + "my usual portions". Everything here is best-effort: if the
 * portion migration hasn't been applied, these tables are missing and callers carry on.
 */

export async function usualPortions(supabase: SupabaseClient, names: string[]): Promise<Record<string, { grams: number; samples: number }>> {
  const keys = Array.from(new Set(names.map(portionKey).filter(Boolean)));
  if (!keys.length) return {};
  const { data, error } = await supabase.from("portion_memory").select("name_key, grams, samples").in("name_key", keys);
  if (error) {
    log("warn", "portion_memory_read_failed", { code: error.code, message: error.message });
    return {};
  }
  return Object.fromEntries((data ?? []).map((r) => [r.name_key as string, { grams: r.grams as number, samples: r.samples as number }]));
}

/** Called when a meal is logged: fold each weighed item into the user's usual portion. */
export async function rememberPortions(supabase: SupabaseClient, items: { name: string; grams: number | null }[]) {
  const weighed = items.filter((i): i is { name: string; grams: number } => typeof i.grams === "number" && i.grams > 0 && i.grams < 5000);
  if (!weighed.length) return;
  const current = await usualPortions(supabase, weighed.map((i) => i.name));
  const byKey = new Map<string, { name_key: string; grams: number; samples: number }>();
  for (const i of weighed) {
    const key = portionKey(i.name);
    if (!key) continue;
    const prev = byKey.get(key) ?? (current[key] ? { name_key: key, ...current[key] } : null);
    byKey.set(key, { name_key: key, grams: blendUsual(prev?.grams, i.grams), samples: (prev?.samples ?? 0) + 1 });
  }
  const { error } = await supabase.from("portion_memory").upsert([...byKey.values()], { onConflict: "user_id,name_key" });
  if (error) log("warn", "portion_memory_write_failed", { code: error.code, message: error.message });
}

export async function mealSamples(supabase: SupabaseClient, mealId: string) {
  const { data, error } = await supabase.from("portion_samples").select("item_name, category, ai_g, depth_g, depth_meta, actual_g").eq("meal_id", mealId);
  if (error) return { available: false as const, samples: [] };
  return {
    available: true as const,
    samples: (data ?? []).map((r) => ({
      itemName: r.item_name as string,
      category: (r.category as string | null) ?? null,
      aiG: (r.ai_g as number | null) ?? null,
      depthG: (r.depth_g as number | null) ?? null,
      depthMeta: (r.depth_meta as Record<string, unknown> | null) ?? null,
      actualG: (r.actual_g as number | null) ?? null,
    })),
  };
}

export async function allSamples(supabase: SupabaseClient): Promise<{ available: boolean; samples: (PortionSample & { mealName: string | null; imageId: string | null })[] }> {
  const { data, error } = await supabase
    .from("portion_samples")
    .select("meal_id, item_name, category, ai_g, depth_g, actual_g, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return { available: false, samples: [] };
  const mealIds = Array.from(new Set((data ?? []).map((r) => r.meal_id as string)));
  const meals = new Map<string, { name: string; image_id: string | null }>();
  for (let i = 0; i < mealIds.length; i += 200) {
    const { data: m } = await supabase.from("meals").select("id, name, image_id").in("id", mealIds.slice(i, i + 200));
    for (const row of m ?? []) meals.set(row.id as string, { name: row.name as string, image_id: (row.image_id as string | null) ?? null });
  }
  return {
    available: true,
    samples: (data ?? []).map((r) => ({
      mealId: r.meal_id as string,
      itemName: r.item_name as string,
      category: (r.category as string | null) ?? null,
      aiG: (r.ai_g as number | null) ?? null,
      depthG: (r.depth_g as number | null) ?? null,
      actualG: (r.actual_g as number | null) ?? null,
      createdAt: r.created_at as string,
      mealName: meals.get(r.meal_id as string)?.name ?? null,
      imageId: meals.get(r.meal_id as string)?.image_id ?? null,
    })),
  };
}
