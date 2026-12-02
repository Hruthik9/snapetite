import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { sharingPatch } from "@/lib/validation";
import { missingTable } from "@/server/services/coaching";

/** GET /api/sharing — coaches who can see my logs. */
export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase.rpc("my_coaches");
    if (error) {
      if (missingTable(error.code)) return { available: false, coaches: [] };
      dbError(error);
    }
    return {
      available: true,
      coaches: ((data ?? []) as Record<string, unknown>[]).map((r) => ({ coachId: r.coach_id as string, name: r.name as string, canEditGoals: r.can_edit_goals as boolean, since: r.since as string })),
    };
  },
  { limits: [LIMITS.read] },
);

/** PATCH /api/sharing — allow or block a coach from changing my targets. */
export const PATCH = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, sharingPatch);
    const { error } = await supabase.rpc("set_coach_can_edit_goals", { p_coach: b.coachId, p_allowed: b.canEditGoals });
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);

/** DELETE /api/sharing?coachId= — stop sharing with this coach immediately. */
export const DELETE = route(
  async ({ req, supabase, user }) => {
    const coachId = z.string().uuid().parse(req.nextUrl.searchParams.get("coachId"));
    const { error } = await supabase.from("coach_links").delete().eq("client_id", user.id).eq("coach_id", coachId);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
