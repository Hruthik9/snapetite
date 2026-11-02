import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";

/** DELETE /api/account — permanently deletes images, then the auth user (all rows cascade). */
export const DELETE = route(
  async ({ req, supabase }) => {
    await parseJson(req, z.object({ confirm: z.literal("DELETE") }));
    const { data: imgs } = await supabase.from("food_images").select("storage_path").limit(10000);
    const paths = (imgs ?? []).map((i) => i.storage_path as string);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from("food-images").remove(paths.slice(i, i + 100));
    const { error } = await supabase.rpc("delete_my_account");
    if (error) dbError(error);
    await supabase.auth.signOut();
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
