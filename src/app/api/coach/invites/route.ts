import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { inviteInput } from "@/lib/validation";
import { inviteUrl } from "@/lib/coaching";
import { missingTable, newInviteCode, requireCoach } from "@/server/services/coaching";

const toInvite = (r: Record<string, unknown>, origin: string) => ({
  id: r.id as string,
  code: r.code as string,
  label: (r.label as string | null) ?? null,
  url: inviteUrl(origin, r.code as string),
  createdAt: r.created_at as string,
  expiresAt: r.expires_at as string,
  acceptedAt: (r.accepted_at as string | null) ?? null,
});

/** GET /api/coach/invites — invites I've sent that haven't been accepted yet. */
export const GET = route(
  async ({ req, supabase, user }) => {
    await requireCoach(supabase, user);
    const { data, error } = await supabase
      .from("coach_invites")
      .select("*")
      .is("accepted_by", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      if (missingTable(error.code)) return { available: false, invites: [] };
      dbError(error);
    }
    return { available: true, invites: (data ?? []).map((r) => toInvite(r, req.nextUrl.origin)) };
  },
  { limits: [LIMITS.read] },
);

/** POST /api/coach/invites — create a one-time invite link (valid 14 days). */
export const POST = route(
  async ({ req, supabase, user }) => {
    await requireCoach(supabase, user);
    const b = await parseJson(req, inviteInput);
    const { count } = await supabase
      .from("coach_invites")
      .select("id", { count: "exact", head: true })
      .is("accepted_by", null)
      .gt("expires_at", new Date().toISOString());
    if ((count ?? 0) >= 25) throw new ApiError(400, "too_many_invites", "You have 25 open invites. Cancel a few first.");
    const { data, error } = await supabase
      .from("coach_invites")
      .insert({ code: newInviteCode(), label: b.label || null, expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() })
      .select("*")
      .single();
    if (error) {
      if (missingTable(error.code)) throw new ApiError(503, "coaching_unavailable", "Run the coaching SQL in Supabase first.");
      dbError(error);
    }
    return toInvite(data, req.nextUrl.origin);
  },
  { limits: [LIMITS.write], status: 201 },
);
