import { LIMITS, dbError, route } from "@/server/http";
import { missingTable } from "@/server/services/coaching";

/** GET /api/inbox — notes and target changes from my coaches (newest first). */
export const GET = route(
  async ({ supabase, user }) => {
    const [msgs, coaches] = await Promise.all([
      supabase.from("coach_messages").select("id, coach_id, kind, body, created_at, read_at").eq("client_id", user.id).order("created_at", { ascending: false }).limit(100),
      supabase.rpc("my_coaches"),
    ]);
    if (msgs.error) {
      if (missingTable(msgs.error.code)) return { available: false, unread: 0, messages: [] };
      dbError(msgs.error);
    }
    const names = new Map(((coaches.data ?? []) as { coach_id: string; name: string }[]).map((c) => [c.coach_id, c.name]));
    const messages = (msgs.data ?? []).map((m) => ({
      id: m.id as string,
      kind: m.kind as "note" | "goals",
      body: m.body as string,
      createdAt: m.created_at as string,
      read: Boolean(m.read_at),
      coachName: names.get(m.coach_id as string) ?? "Former coach",
    }));
    return { available: true, unread: messages.filter((m) => !m.read).length, messages };
  },
  { limits: [LIMITS.read] },
);

/** POST /api/inbox — mark everything as read. */
export const POST = route(
  async ({ supabase }) => {
    const { error } = await supabase.rpc("mark_coach_messages_read");
    if (error && !missingTable(error.code)) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
