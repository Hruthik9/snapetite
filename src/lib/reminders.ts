/** Reminder scheduling — pure functions shared by the cron sender and the UI. */

export interface ReminderLike {
  timeOfDay: string; // "HH:MM"
  days: number[]; // 0 = Sunday … 6 = Saturday
  timezone: string;
  enabled: boolean;
  lastSentOn: string | null; // YYYY-MM-DD in the reminder's timezone
}

/** A send can be up to this late (cron hiccups); later than that it waits for the next day. */
export const CATCH_UP_MINUTES = 60;

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function validTimezone(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** Local calendar date, minutes since midnight and weekday of `now` in `tz`. */
export function localParts(now: Date, tz: string): { date: string; minutes: number; weekday: number } {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: validTimezone(tz),
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: WEEKDAYS[p.weekday] ?? 0 };
}

export function parseTime(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Is this reminder due right now (and not already sent today)? */
export function isDue(r: ReminderLike, now: Date): { due: boolean; localDate: string } {
  const t = parseTime(r.timeOfDay);
  const { date, minutes, weekday } = localParts(now, r.timezone);
  if (!r.enabled || t === null || !r.days.includes(weekday) || r.lastSentOn === date) return { due: false, localDate: date };
  return { due: minutes >= t && minutes < t + CATCH_UP_MINUTES, localDate: date };
}

export const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

export function describeDays(days: number[]): string {
  const s = [...new Set(days)].sort();
  if (s.length === 7) return "Every day";
  if (s.join() === "1,2,3,4,5") return "Weekdays";
  if (s.join() === "0,6") return "Weekends";
  return s.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ");
}

export function formatTime12(hhmm: string): string {
  const t = parseTime(hhmm);
  if (t === null) return hhmm;
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Where a tapped notification should open. */
export function reminderUrl(r: { id: string; foodTerm: string | null }): string {
  return r.foodTerm ? `/quick-log?${new URLSearchParams({ term: r.foodTerm, r: r.id })}` : "/home";
}

export const REMINDER_PRESETS: { title: string; body: string; timeOfDay: string; days: number[]; foodTerm: string | null }[] = [
  { title: "Creatine", body: "Time for your creatine — tap to log it.", timeOfDay: "09:00", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: "creatine" },
  { title: "Protein shake", body: "Post-workout shake? Tap to log.", timeOfDay: "18:30", days: [1, 2, 3, 4, 5], foodTerm: "whey protein" },
  { title: "Drink water", body: "Have a glass of water.", timeOfDay: "15:00", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: "water" },
  { title: "Log lunch", body: "Snap your lunch before you forget.", timeOfDay: "13:30", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: null },
  { title: "Log dinner", body: "Don't forget to log dinner.", timeOfDay: "20:30", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: null },
  { title: "Weigh-in", body: "Weekly weigh-in — same time, same scale.", timeOfDay: "07:30", days: [1], foodTerm: null },
];
