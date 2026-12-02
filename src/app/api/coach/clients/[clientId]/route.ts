import { z } from "zod";
import { ApiError, LIMITS, dbError, parseQuery, route } from "@/server/http";
import { isoDate } from "@/lib/validation";
import { todayIn } from "@/lib/coaching";
import { clientDay, coachDataClient, myClients, requireCoach, requireLink } from "@/server/services/coaching";

const uuid = z.string().uuid();
const CLIENT_NOT_FOUND_MSG = "Client not found — no client added, or they stopped sharing.";

function parseClientId(raw: string): string {
  const parsed = uuid.safeParse(raw);
  if (!parsed.success) throw new ApiError(404, "not_found", CLIENT_NOT_FOUND_MSG);
  return parsed.data;
}

/** GET /api/coach/clients/:clientId?date= — a client's diary for a day + 7-day trend (read-only). */
export const GET = route<{ clientId: string }>(
  async ({ req, supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = parseClientId(params.clientId);
    const link = await requireLink(supabase, user.id, clientId);
    const info = (await myClients(supabase)).find((c) => c.clientId === clientId);
    const { date } = parseQuery(req, z.object({ date: isoDate.optional() }));
    const day = date ?? todayIn(info?.timezone);
    const data = await clientDay(coachDataClient(), clientId, day);
    return { client: { ...info, canEditGoals: link.canEditGoals }, date: day, ...data };
  },
  { limits: [LIMITS.read] },
);

/** DELETE /api/coach/clients/:clientId — stop coaching this person (removes your access). */
export const DELETE = route<{ clientId: string }>(
  async ({ supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = parseClientId(params.clientId);
    const { data, error } = await supabase.from("coach_links").delete().eq("coach_id", user.id).eq("client_id", clientId).select("client_id");
    if (error) dbError(error);
    if (!data?.length) throw new ApiError(404, "not_found", "Client not found — no client added, or already removed.");
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
