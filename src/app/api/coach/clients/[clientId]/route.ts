import { z } from "zod";
import { LIMITS, dbError, parseQuery, route } from "@/server/http";
import { isoDate } from "@/lib/validation";
import { todayIn } from "@/lib/coaching";
import { clientDay, coachDataClient, myClients, requireCoach, requireLink } from "@/server/services/coaching";

const uuid = z.string().uuid();

/** GET /api/coach/clients/:clientId?date= — a client's diary for a day + 7-day trend (read-only). */
export const GET = route<{ clientId: string }>(
  async ({ req, supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = uuid.parse(params.clientId);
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
    const clientId = uuid.parse(params.clientId);
    const { error } = await supabase.from("coach_links").delete().eq("coach_id", user.id).eq("client_id", clientId);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
