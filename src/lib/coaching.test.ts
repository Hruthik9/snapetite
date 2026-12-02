import { describe, expect, it } from "vitest";
import { dayStatus, describeTargetChange, INVITE_CODE_RE, inviteUrl, isPrimaryCoachEmail, pushPreview, todayIn } from "./coaching";

describe("coaching helpers", () => {
  it("describes only the targets that changed", () => {
    const before = { calorieTargetKcal: 2200, proteinG: 140, carbsG: 250, fatG: 70, fiberG: 30 };
    expect(describeTargetChange("Sai", before, { ...before, calorieTargetKcal: 2000, proteinG: 160 })).toBe("Sai updated your targets: calories 2,000 kcal, protein 160 g.");
    expect(describeTargetChange("Sai", before, before)).toBe("Sai reviewed your targets. No changes.");
    expect(describeTargetChange("Sai", null, { calorieTargetKcal: 1800, proteinG: 120, carbsG: 180, fatG: 60 })).toContain("calories 1,800 kcal, protein 120 g, carbs 180 g, fat 60 g");
  });

  it("summarizes a day against the target", () => {
    expect(dayStatus(0, 2000, 0)).toEqual({ label: "Nothing logged yet", tone: "muted" });
    expect(dayStatus(1950, 2000, 4).tone).toBe("good");
    expect(dayStatus(1200, 2000, 2)).toEqual({ label: "800 kcal left", tone: "warn" });
    expect(dayStatus(2500, 2000, 6)).toEqual({ label: "500 kcal over", tone: "over" });
    expect(dayStatus(900, null, 2).label).toBe("900 kcal logged");
  });

  it("uses the client's own date", () => {
    const now = new Date("2026-12-02T03:30:00Z");
    expect(todayIn("America/Chicago", now)).toBe("2026-12-01");
    expect(todayIn("Asia/Kolkata", now)).toBe("2026-12-02");
    expect(todayIn("Not/AZone", now)).toBe("2026-12-02");
  });

  it("builds invite links and validates codes", () => {
    expect(inviteUrl("https://snapetite.app/", "abcDEF123_-xyz")).toBe("https://snapetite.app/invite/abcDEF123_-xyz");
    expect(INVITE_CODE_RE.test("abcDEF123_-xyz")).toBe(true);
    expect(INVITE_CODE_RE.test("short")).toBe(false);
    expect(INVITE_CODE_RE.test("has spaces in it!!")).toBe(false);
  });

  it("trims long notes for notifications", () => {
    expect(pushPreview("  hi\n there ")).toBe("hi there");
    const long = pushPreview("x".repeat(300));
    expect(long.length).toBe(140);
    expect(long.endsWith("…")).toBe(true);
  });

  it("identifies the primary coach email case-insensitively", () => {
    expect(isPrimaryCoachEmail("hruthik.mani23@gmail.com")).toBe(true);
    expect(isPrimaryCoachEmail(" Hruthik.Mani23@GMAIL.COM ")).toBe(true);
    expect(isPrimaryCoachEmail("other@example.com")).toBe(false);
    expect(isPrimaryCoachEmail(null)).toBe(false);
  });
});
