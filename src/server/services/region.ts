import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { regionFromTimezone, type FoodRegion } from "@/lib/nutrition/region";

/** The signed-in user's food region (from their saved time zone). Never throws. */
export async function userRegion(supabase: SupabaseClient): Promise<FoodRegion | null> {
  try {
    const { data } = await supabase.from("user_profiles").select("timezone").maybeSingle();
    return regionFromTimezone((data?.timezone as string | null) ?? null);
  } catch {
    return null;
  }
}
