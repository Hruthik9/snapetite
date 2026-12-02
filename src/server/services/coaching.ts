import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { ApiError, dbError } from "../http";
import { env } from "../env";
import { log } from "../log";
import { adminClient, pushConfigured, sendPush, type PushPayload, type PushSub } from "../push";
import { daily, goalsOn, range } from "./analytics";
import { scoped } from "./diary";
import { dayStatus, todayIn } from "@/lib/coaching";
import { addDays, format, parseISO } from "date-fns";
import { isPrimaryCoachEmail } from "@/lib/coaching";

/**
 * CoachingService.
 *
 * Security model: a coach's own Supabase client (RLS) proves the link exists — coach_links rows are
 * only visible to the two people in them and only accept_coach_invite() creates one. Only after that
 * check do we read the client's data with the service-role client, and every such read is filtered by
 * the client's user_id (see scoped() in diary.ts). Nothing here ever reads data for an unlinked user.
 */

export const missingTable = (code?: string) => code === "42P01" || code === "PGRST205" || code === "PGRST202" || code === "42883";
export const missingColumn = (code?: string) => code === "42703" || code === "PGRST204";

/** Returns true if the account has Coach mode enabled (or is the primary owner account). */
export async function isCoachAccount(supabase: SupabaseClient, user: { id: string; email?: string | null }): Promise<boolean> {
  if (isPrimaryCoachEmail(user.email)) return true;
  const { data, error } = await supabase.from("user_profiles").select("is_coach").eq("id", user.id).maybeSingle();
  if (error) {
    if (missingColumn(error.code)) return false;
    dbError(error);
  }
  return Boolean(data?.is_coach);
}

/** Rejects requests from non-coach accounts with 403 coach_required. */
export async function requireCoach(supabase: SupabaseClient, user: { id: string; email?: string | null }): Promise<void> {
  if (!(await isCoachAccount(supabase, user))) {
    throw new ApiError(403, "coach_required", "Coach mode isn't enabled on your account. Turn it on in Settings → Account.");
  }
}

export function newInviteCode(): string {
  return randomBytes(12).toString("base64url"); // 16 chars, 96 bits
}

/** Service-role client for coach reads/writes (after requireLink). */
export function coachDataClient(): SupabaseClient {
  if (!env().SUPABASE_SERVICE_ROLE_KEY) {
    throw new ApiError(503, "coaching_unavailable", "Coaching needs SUPABASE_SERVICE_ROLE_KEY set in Vercel (see docs/COACHING.md).");
  }
  return adminClient();
}

export interface Link {
  clientId: string;
  canEditGoals: boolean;
  createdAt: string;
}

/** Throws 404 unless `clientId` is currently linked to the signed-in coach. Uses the caller's RLS client. */
export async function requireLink(supabase: SupabaseClient, coachId: string, clientId: string): Promise<Link> {
  const { data, error } = await supabase
    .from("coach_links")
    .select("client_id, can_edit_goals, created_at")
    .eq("coach_id", coachId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) {
    if (missingTable(error.code)) throw new ApiError(503, "coaching_unavailable", "Run the coaching SQL in Supabase first.");
    dbError(error);
  }
  if (!data) throw new ApiError(404, "not_found", "Client not found — no client added, or they stopped sharing.");
  return { clientId: data.client_id as string, canEditGoals: data.can_edit_goals as boolean, createdAt: data.created_at as string };
}

export interface ClientRow {
  clientId: string;
  name: string;
  email: string;
  timezone: string;
  canEditGoals: boolean;
  since: string;
}

export async function myClients(supabase: SupabaseClient): Promise<ClientRow[]> {
  const { data, error } = await supabase.rpc("my_clients");
  if (error) {
    if (missingTable(error.code)) throw new ApiError(503, "coaching_unavailable", "Run the coaching SQL in Supabase first.");
    dbError(error);
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    clientId: r.client_id as string,
    name: r.name as string,
    email: r.email as string,
    timezone: (r.timezone as string) || "UTC",
    canEditGoals: r.can_edit_goals as boolean,
    since: r.since as string,
  }));
}

/** Today's numbers for one client (in the client's own timezone). */
export async function clientToday(admin: SupabaseClient, c: ClientRow) {
  const date = todayIn(c.timezone);
  const d = await daily(admin, date, c.clientId);
  const consumed = d.totals.energy_kcal ?? 0;
  return {
    ...c,
    date,
    entries: d.entries.length,
    consumedKcal: consumed,
    proteinG: d.totals.protein_g ?? 0,
    fiberG: d.totals.fiber_g ?? 0,
    targetKcal: d.targetKcal,
    goals: d.goals,
    lastLoggedAt: d.entries.length ? d.entries[d.entries.length - 1].loggedAt : null,
    status: dayStatus(consumed, d.targetKcal, d.entries.length),
  };
}

/** Full view of a client's day plus a 7-day trend ending on that day. */
export async function clientDay(admin: SupabaseClient, clientId: string, date: string) {
  const from = format(addDays(parseISO(date), -6), "yyyy-MM-dd");
  const [day, week, prof, latestW, prefs] = await Promise.all([
    daily(admin, date, clientId),
    range(admin, from, date, clientId),
    admin.from("user_profiles").select("weight_kg, target_weight_kg").eq("id", clientId).maybeSingle(),
    scoped(admin.from("weight_logs").select("log_date, weight_kg"), clientId).lte("log_date", date).order("log_date", { ascending: false }).limit(1).maybeSingle(),
    scoped(admin.from("user_preferences").select("unit_system"), clientId).maybeSingle(),
  ]);
  const currentWeightKg = (latestW.data?.weight_kg as number | null) ?? (prof.data?.weight_kg as number | null) ?? null;
  const targetWeightKg = (prof.data?.target_weight_kg as number | null) ?? null;
  const unitSystem = (prefs.data?.unit_system as "metric" | "imperial" | null) ?? "metric";
  return {
    day,
    week: { days: week.days, weights: week.weights, summary: week.summary },
    weight: {
      currentKg: currentWeightKg,
      targetKg: targetWeightKg,
      change7dKg: week.summary.weightChangeKg,
      latestDate: (latestW.data?.log_date as string | null) ?? null,
      unitSystem,
    },
  };
}

export async function currentGoals(admin: SupabaseClient, clientId: string, date: string) {
  return goalsOn(admin, date, clientId);
}

/** Push to every device of `userId`. Never throws — a failed push must not fail the request. */
export async function notifyUser(admin: SupabaseClient, userId: string, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  try {
    const { data } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
    const subs = (data ?? []) as PushSub[];
    if (!subs.length) return 0;
    const r = await sendPush(subs, payload);
    if (r.gone.length) await admin.from("push_subscriptions").delete().in("endpoint", r.gone);
    return r.sent;
  } catch (e) {
    log("warn", "coach_push_failed", { err: e instanceof Error ? e.message.slice(0, 200) : String(e) });
    return 0;
  }
}

/** Display name for push text ("Sai sent you a note"). */
export async function displayName(admin: SupabaseClient, userId: string, fallback = "Your coach"): Promise<string> {
  const { data } = await admin.from("user_profiles").select("display_name").eq("id", userId).maybeSingle();
  return ((data?.display_name as string | null) ?? "").trim() || fallback;
}
