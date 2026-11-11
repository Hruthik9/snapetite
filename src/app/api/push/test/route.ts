import { ApiError, LIMITS, dbError, route } from "@/server/http";
import { pushConfigured, sendPush } from "@/server/push";

/** POST /api/push/test — send "notifications are working" to all of this user's devices. */
export const POST = route(
  async ({ supabase }) => {
    if (!pushConfigured()) throw new ApiError(503, "push_not_configured", "Push isn't configured on the server yet (VAPID keys missing in Vercel).");
    const { data: subs, error } = await supabase.from("push_subscriptions").select("endpoint, p256dh, auth");
    if (error) dbError(error);
    if (!subs?.length) throw new ApiError(400, "no_devices", "No device is subscribed yet — tap Enable notifications first.");
    const r = await sendPush(subs as { endpoint: string; p256dh: string; auth: string }[], { title: "Snapetite", body: "Notifications are working ✅", url: "/home", tag: "test" });
    if (r.gone.length) await supabase.from("push_subscriptions").delete().in("endpoint", r.gone);
    return r;
  },
  { limits: [LIMITS.write] },
);
