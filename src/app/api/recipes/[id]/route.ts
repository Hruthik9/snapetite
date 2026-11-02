import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { getRecipe, saveRecipe } from "@/server/services/recipes";
import { recipeInput } from "@/lib/validation";

const id = (p: { id: string }) => z.string().uuid().parse(p.id);

export const GET = route<{ id: string }>(async ({ supabase, params }) => getRecipe(supabase, id(params)), { limits: [LIMITS.read] });

export const PATCH = route<{ id: string }>(
  async ({ req, supabase, params }) => saveRecipe(supabase, await parseJson(req, recipeInput), id(params)),
  { limits: [LIMITS.write] },
);

/** Archive (diary entries keep their snapshots and stay intact). */
export const DELETE = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { error } = await supabase.from("recipes").update({ archived_at: new Date().toISOString() }).eq("id", id(params));
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
