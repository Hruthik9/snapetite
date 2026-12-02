import { z } from "zod";
import { LIMITS, dbError, route } from "@/server/http";
import { requireCoach } from "@/server/services/coaching";

/** DELETE /api/coach/invites/:id — cancel an invite that hasn't been used. */
export const DELETE = route<{ id: string }>(
  async ({ supabase, user, params }) => {
    await requireCoach(supabase, user);
    const id = z.string().uuid().parse(params.id);
    const { error } = await supabase.from("coach_invites").delete().eq("id", id).is("accepted_by", null);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
