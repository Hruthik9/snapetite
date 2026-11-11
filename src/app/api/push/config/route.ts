import { LIMITS, route } from "@/server/http";
import { env } from "@/server/env";
import { pushConfigured } from "@/server/push";

/** GET /api/push/config — whether push is set up and the public VAPID key for subscribing. */
export const GET = route(async () => ({ configured: pushConfigured(), publicKey: env().NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null }), { limits: [LIMITS.read] });
