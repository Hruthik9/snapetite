import { describe, expect, it } from "vitest";
import { pickTip, TIPS, type TipCategory } from "./tips";

const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * 86_400_000).toISOString().slice(0, 10);

describe("daily tips", () => {
  it("has a healthy pool per category, short enough for a notification", () => {
    for (const c of ["motivation", "cravings", "workout", "fact"] as TipCategory[]) {
      expect(TIPS.filter((t) => t.category === c).length).toBeGreaterThanOrEqual(15);
    }
    for (const t of TIPS) expect(t.text.length).toBeLessThanOrEqual(200);
    expect(new Set(TIPS.map((t) => t.text)).size).toBe(TIPS.length);
  });

  it("is stable for a user and date", () => {
    expect(pickTip("2026-12-02", "user-a")).toEqual(pickTip("2026-12-02", "user-a"));
  });

  it("rotates categories day to day", () => {
    const cats = [0, 1, 2, 3].map((i) => pickTip(day(i), "u").category);
    expect(new Set(cats).size).toBe(4);
  });

  it("doesn't repeat a tip within a category until the pool is used up", () => {
    const seen = new Map<string, Set<string>>();
    for (let i = 0; i < 4 * 15; i++) {
      const t = pickTip(day(i), "someone");
      const s = seen.get(t.category) ?? new Set();
      expect(s.has(t.text)).toBe(false);
      s.add(t.text);
      seen.set(t.category, s);
    }
  });

  it("gives different people different tips on the same day", () => {
    const texts = new Set(["a", "b", "c", "d", "e", "f"].map((u) => pickTip("2026-12-05", u).text));
    expect(texts.size).toBeGreaterThan(1);
  });
});
