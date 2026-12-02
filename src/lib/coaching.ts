/** Coaching helpers shared by the server and the UI (pure functions). */

export const PRIMARY_COACH_EMAIL = "hruthik.mani23@gmail.com";

export function isPrimaryCoachEmail(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === PRIMARY_COACH_EMAIL;
}

export interface TargetLike {
  calorieTargetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
}

export const INVITE_CODE_RE = /^[A-Za-z0-9_-]{12,64}$/;

export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/invite/${encodeURIComponent(code)}`;
}

export type InviteStatus = "ok" | "expired" | "used" | "invalid" | "self" | "linked";

export const INVITE_STATUS_TEXT: Record<Exclude<InviteStatus, "ok">, string> = {
  expired: "This invite has expired. Ask your coach for a new link.",
  used: "This invite was already used. Ask your coach for a new link.",
  invalid: "This invite link isn't valid. Check that you copied the whole link.",
  self: "This is your own invite. Send it to a client to connect.",
  linked: "You're already connected with this coach.",
};

/** Message the client sees when their coach changes their targets. */
export function describeTargetChange(coachName: string, before: TargetLike | null, after: TargetLike): string {
  const r = (n: number) => Math.round(n).toLocaleString("en-US");
  const parts: string[] = [];
  const diff = (label: string, unit: string, a: number | null | undefined, b: number | null | undefined) => {
    if (b === null || b === undefined) return;
    if (a === null || a === undefined || Math.round(a) !== Math.round(b)) parts.push(`${label} ${r(b)}${unit}`);
  };
  diff("calories", " kcal", before?.calorieTargetKcal, after.calorieTargetKcal);
  diff("protein", " g", before?.proteinG, after.proteinG);
  diff("carbs", " g", before?.carbsG, after.carbsG);
  diff("fat", " g", before?.fatG, after.fatG);
  diff("fiber", " g", before?.fiberG, after.fiberG);
  if (!parts.length) return `${coachName} reviewed your targets. No changes.`;
  return `${coachName} updated your targets: ${parts.join(", ")}.`;
}

/** Short status for a client card: how today compares with the calorie target. */
export function dayStatus(consumedKcal: number | null, targetKcal: number | null, entries: number): { label: string; tone: "muted" | "good" | "warn" | "over" } {
  if (!entries) return { label: "Nothing logged yet", tone: "muted" };
  if (!targetKcal) return { label: `${Math.round(consumedKcal ?? 0)} kcal logged`, tone: "muted" };
  const pct = (consumedKcal ?? 0) / targetKcal;
  if (pct > 1.1) return { label: `${Math.round((consumedKcal ?? 0) - targetKcal)} kcal over`, tone: "over" };
  if (pct >= 0.9) return { label: "On target", tone: "good" };
  return { label: `${Math.round(targetKcal - (consumedKcal ?? 0))} kcal left`, tone: "warn" };
}

/** "Today" in a client's timezone, as YYYY-MM-DD. */
export function todayIn(tz: string | null | undefined, now = new Date()): string {
  let zone = tz || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

/** Truncate a note for a push notification body. */
export function pushPreview(text: string, max = 140): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}
