import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { coachNoteInput } from "@/lib/validation";
import { pushPreview } from "@/lib/coaching";
import { coachDataClient, displayName, notifyUser, requireCoach, requireLink } from "@/server/services/coaching";

const uuid = z.string().uuid();

/** GET /api/coach/clients/:clientId/messages — notes I've sent this client (newest first). */
export const GET = route<{ clientId: string }>(
  async ({ supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = uuid.parse(params.clientId);
    const { data, error } = await supabase
      .from("coach_messages")
      .select("id, kind, body, created_at, read_at")
      .eq("coach_id", user.id)
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) dbError(error);
    return (data ?? []).map((m) => ({ id: m.id, kind: m.kind, body: m.body, createdAt: m.created_at, readAt: m.read_at }));
  },
  { limits: [LIMITS.read] },
);

/** POST /api/coach/clients/:clientId/messages — send a note; the client gets a push notification. */
export const POST = route<{ clientId: string }>(
  async ({ req, supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = uuid.parse(params.clientId);
    await requireLink(supabase, user.id, clientId);
    const { body } = await parseJson(req, coachNoteInput);
    const { data, error } = await supabase.from("coach_messages").insert({ client_id: clientId, kind: "note", body }).select("id, created_at").single();
    if (error) dbError(error);
    const admin = coachDataClient();
    const name = await displayName(admin, user.id, "Your coach");
    const pushed = await notifyUser(admin, clientId, { title: `${name} sent you a note`, body: pushPreview(body), url: "/inbox", tag: `coach-note-${data.id}` });
    return { id: data.id, createdAt: data.created_at, pushed: pushed > 0 };
  },
  { limits: [LIMITS.write], status: 201 },
);
