import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { ensureDailyTip } from "@/server/services/reminders";

const sub = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

/** POST /api/push/subscribe — save this device's push subscription (re-subscribing replaces it). */
export const POST = route(
  async ({ req, supabase, user }) => {
    const b = await parseJson(req, sub);
    await supabase.from("push_subscriptions").delete().eq("endpoint", b.endpoint);
    const { error } = await supabase.from("push_subscriptions").insert({
      endpoint: b.endpoint,
      p256dh: b.keys.p256dh,
      auth: b.keys.auth,
      user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    });
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") throw new ApiError(503, "push_unavailable", "Run the push-reminders SQL in Supabase first.");
      if (error.code === "23505") throw new ApiError(409, "device_in_use", "This device is linked to another account. Sign out there first.");
      dbError(error);
    }
    await ensureDailyTip(supabase, user.id).catch(() => undefined);
    return { ok: true };
  },
  { limits: [LIMITS.write], status: 201 },
);

/** DELETE /api/push/subscribe?endpoint= — stop notifications on this device. */
export const DELETE = route(
  async ({ req, supabase }) => {
    const endpoint = z.string().url().parse(new URL(req.url).searchParams.get("endpoint"));
    const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
