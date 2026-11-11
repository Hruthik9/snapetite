import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDue, reminderUrl, type ReminderLike } from "@/lib/reminders";
import { defaultTermKey, matchLibrary, mentionsTerm } from "@/lib/nutrition/defaults";
import { sendPush, type PushSub } from "../push";
import { log } from "../log";

export const toReminder = (r: Record<string, unknown>) => ({
  id: r.id as string,
  title: r.title as string,
  body: (r.body as string | null) ?? null,
  timeOfDay: r.time_of_day as string,
  days: (r.days as number[]) ?? [],
  timezone: r.timezone as string,
  foodTerm: (r.food_term as string | null) ?? null,
  skipIfLogged: r.skip_if_logged as boolean,
  enabled: r.enabled as boolean,
  lastSentOn: (r.last_sent_on as string | null) ?? null,
});



/** Did the user already log something matching `term` on `date`? (water lives in its own table) */
export function loggedTerm(displayNames: string[], term: string): boolean {
  const key = defaultTermKey(term);
  return displayNames.some((n) => mentionsTerm(n, key) || matchLibrary([term], [{ id: "x", name: n }]) !== null);
}

/**
 * Send every reminder that's due now. Runs with the service-role client (all users), called by
 * the Supabase scheduler every few minutes. Marks reminders as sent for their local day first,
 * so an overlapping run can't double-send.
 */
export async function runDueReminders(admin: SupabaseClient, now = new Date()) {
  const { data, error } = await admin.from("reminders").select("*").eq("enabled", true).limit(5000);
  if (error) throw new Error(`reminders read failed: ${error.message}`);
  const due = (data ?? [])
    .map((r) => ({ row: r as Record<string, unknown>, rem: toReminder(r as Record<string, unknown>) }))
    .map((x) => ({ ...x, check: isDue(x.rem as ReminderLike, now) }))
    .filter((x) => x.check.due);
  const stats = { due: due.length, sent: 0, skipped: 0, noDevice: 0, gone: 0, failed: 0 };
  if (!due.length) return stats;

  const userIds = [...new Set(due.map((d) => d.row.user_id as string))];
  const { data: subs } = await admin.from("push_subscriptions").select("user_id, endpoint, p256dh, auth").in("user_id", userIds);
  const subsByUser = new Map<string, PushSub[]>();
  for (const s of subs ?? []) subsByUser.set(s.user_id as string, [...(subsByUser.get(s.user_id as string) ?? []), s as PushSub]);

  for (const d of due) {
    // claim: only one run may move last_sent_on to today
    const { data: claimed } = await admin
      .from("reminders")
      .update({ last_sent_on: d.check.localDate })
      .eq("id", d.rem.id)
      .or(`last_sent_on.is.null,last_sent_on.neq.${d.check.localDate}`)
      .select("id");
    if (!claimed?.length) continue;

    const uid = d.row.user_id as string;
    if (d.rem.foodTerm && d.rem.skipIfLogged && d.rem.foodTerm.trim().toLowerCase() !== "water") {
      const { data: logs } = await admin.from("food_logs").select("display_name").eq("user_id", uid).eq("log_date", d.check.localDate);
      if (loggedTerm((logs ?? []).map((l) => l.display_name as string), d.rem.foodTerm)) {
        stats.skipped++;
        continue;
      }
    }
    const devices = subsByUser.get(uid) ?? [];
    if (!devices.length) {
      stats.noDevice++;
      continue;
    }
    const r = await sendPush(devices, { title: d.rem.title, body: d.rem.body ?? undefined, url: reminderUrl(d.rem), tag: `reminder-${d.rem.id}` });
    stats.sent += r.sent;
    stats.failed += r.failed;
    if (r.gone.length) {
      stats.gone += r.gone.length;
      await admin.from("push_subscriptions").delete().in("endpoint", r.gone);
    }
  }
  log("info", "reminders_run", stats);
  return stats;
}
