import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/server/env";
import { log, reportError } from "@/server/log";
import { adminClient, pushConfigured } from "@/server/push";
import { runDueReminders } from "@/server/services/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** POST /api/push/cron — called every 5 minutes by Supabase pg_cron with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: { code: "unauthorized", message: "Bad cron secret" } }, { status: 401 });
  if (!pushConfigured() || !env().SUPABASE_SERVICE_ROLE_KEY) {
    log("warn", "reminders_not_configured", {});
    return NextResponse.json({ error: { code: "not_configured", message: "Set VAPID keys and SUPABASE_SERVICE_ROLE_KEY" } }, { status: 503 });
  }
  try {
    const stats = await runDueReminders(adminClient());
    return NextResponse.json(stats);
  } catch (e) {
    await reportError(e, { route: "push/cron" });
    return NextResponse.json({ error: { code: "cron_failed", message: "Reminder run failed" } }, { status: 500 });
  }
}
