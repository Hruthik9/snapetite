import "server-only";
import webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";
import { log } from "./log";

export interface PushSub {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}

export function pushConfigured(): boolean {
  const e = env();
  return Boolean(e.NEXT_PUBLIC_VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY);
}

let configured = false;
function setup() {
  if (configured) return;
  const e = env();
  if (!e.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY) throw new Error("Push is not configured (VAPID keys missing)");
  // Apple requires a mailto: or https: subject
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const subject = e.VAPID_SUBJECT || (host ? `https://${host}` : "mailto:admin@localhost");
  webpush.setVapidDetails(subject, e.NEXT_PUBLIC_VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY);
  configured = true;
}

/** Send to each subscription; returns endpoints that are gone (404/410) so callers can delete them. */
export async function sendPush(subs: PushSub[], payload: PushPayload): Promise<{ sent: number; gone: string[]; failed: number }> {
  setup();
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60, urgency: "normal" });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(s.endpoint);
        else {
          failed++;
          log("warn", "push_send_failed", { status, err: e instanceof Error ? e.message.slice(0, 200) : String(e) });
        }
      }
    }),
  );
  return { sent, gone, failed };
}

/** Service-role client for the cron sender only (bypasses RLS — never use for user requests). */
export function adminClient(): SupabaseClient {
  const e = env();
  if (!e.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
