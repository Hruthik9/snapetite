import { z } from "zod";
import { ApiError, LIMITS, dbError, route } from "@/server/http";
import { INVITE_CODE_RE } from "@/lib/coaching";
import { displayName, missingTable, notifyUser } from "@/server/services/coaching";
import { adminClient } from "@/server/push";
import { env } from "@/server/env";

const code = z.string().regex(INVITE_CODE_RE);

/** GET /api/invites/:code — who is inviting me, and can I accept? */
export const GET = route<{ code: string }>(
  async ({ supabase, params }) => {
    const parsed = code.safeParse(params.code);
    if (!parsed.success) return { status: "invalid", coachName: null };
    const { data, error } = await supabase.rpc("preview_coach_invite", { p_code: parsed.data });
    if (error) {
      if (missingTable(error.code)) throw new ApiError(503, "coaching_unavailable", "Coaching isn't set up on this server yet.");
      dbError(error);
    }
    const row = (Array.isArray(data) ? data[0] : data) as { status: string; coach_name: string | null } | undefined;
    return { status: row?.status ?? "invalid", coachName: row?.coach_name ?? null };
  },
  { limits: [LIMITS.read] },
);

const ACCEPT_ERRORS: Record<string, [number, string]> = {
  invite_invalid: [404, "This invite link isn't valid."],
  invite_self: [400, "You can't accept your own invite."],
  invite_used: [409, "This invite was already used. Ask your coach for a new link."],
  invite_expired: [410, "This invite has expired. Ask your coach for a new link."],
  coach_full: [409, "This coach can't take more clients right now."],
};

/** POST /api/invites/:code — accept: the coach can now see my logs and set my targets. */
export const POST = route<{ code: string }>(
  async ({ supabase, user, params }) => {
    const c = code.safeParse(params.code);
    if (!c.success) throw new ApiError(404, "invite_invalid", ACCEPT_ERRORS.invite_invalid[1]);
    const { data, error } = await supabase.rpc("accept_coach_invite", { p_code: c.data });
    if (error) {
      const known = ACCEPT_ERRORS[error.message];
      if (known) throw new ApiError(known[0], error.message, known[1]);
      dbError(error);
    }
    const coachId = data as string;
    if (env().SUPABASE_SERVICE_ROLE_KEY) {
      const admin = adminClient();
      const name = await displayName(admin, user.id, user.email?.split("@")[0] ?? "A client");
      await notifyUser(admin, coachId, { title: "New client", body: `${name} accepted your invite. You can now see their logs.`, url: `/coach/${user.id}`, tag: `coach-accept-${user.id}` });
    }
    return { ok: true, coachId };
  },
  { limits: [LIMITS.write] },
);
