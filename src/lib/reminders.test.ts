import { describe, expect, it } from "vitest";
import { describeDays, formatTime12, isDue, localParts, reminderUrl, validTimezone } from "./reminders";

const base = { timeOfDay: "09:00", days: [0, 1, 2, 3, 4, 5, 6], timezone: "America/Chicago", enabled: true, lastSentOn: null };

describe("reminder schedule", () => {
  it("uses the reminder's own timezone", () => {
    // 15:05 UTC on Wed 11 Nov 2026 = 09:05 in Chicago (CST, UTC−6)
    const now = new Date("2026-11-11T15:05:00Z");
    expect(localParts(now, "America/Chicago")).toEqual({ date: "2026-11-11", minutes: 9 * 60 + 5, weekday: 3 });
    expect(isDue(base, now)).toEqual({ due: true, localDate: "2026-11-11" });
    expect(isDue({ ...base, timezone: "Asia/Kolkata" }, now).due).toBe(false); // 20:35 there
  });
  it("is not due before the time, catches up for an hour, then waits for tomorrow", () => {
    expect(isDue(base, new Date("2026-11-11T14:59:00Z")).due).toBe(false);
    expect(isDue(base, new Date("2026-11-11T15:55:00Z")).due).toBe(true);
    expect(isDue(base, new Date("2026-11-11T16:01:00Z")).due).toBe(false);
  });
  it("never sends twice on the same local day, and respects days + enabled", () => {
    const now = new Date("2026-11-11T15:05:00Z");
    expect(isDue({ ...base, lastSentOn: "2026-11-11" }, now).due).toBe(false);
    expect(isDue({ ...base, lastSentOn: "2026-11-10" }, now).due).toBe(true);
    expect(isDue({ ...base, days: [1] }, now).due).toBe(false); // Monday only; it's Wednesday
    expect(isDue({ ...base, enabled: false }, now).due).toBe(false);
  });
  it("handles DST: 09:00 local still fires at 09:00 after the clocks change", () => {
    // 2026-03-09 is after US DST start (Mar 8) → CDT, UTC−5: 09:00 local = 14:00 UTC
    expect(isDue(base, new Date("2026-03-09T14:02:00Z")).due).toBe(true);
    expect(isDue(base, new Date("2026-03-09T13:58:00Z")).due).toBe(false);
  });
  it("falls back to UTC for a bad timezone; helpers format nicely", () => {
    expect(validTimezone("Not/AZone")).toBe("UTC");
    expect(describeDays([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(describeDays([5, 1, 2, 3, 4])).toBe("Weekdays");
    expect(describeDays([1, 3])).toBe("Mon, Wed");
    expect(formatTime12("09:00")).toBe("9:00 AM");
    expect(formatTime12("20:30")).toBe("8:30 PM");
    expect(formatTime12("00:15")).toBe("12:15 AM");
    expect(reminderUrl({ id: "r1", foodTerm: "creatine" })).toBe("/quick-log?term=creatine&r=r1");
    expect(reminderUrl({ id: "r1", foodTerm: null })).toBe("/home");
  });
});
