import { describe, expect, it } from "vitest";
import { autoFiberGoal, fiberStatus, HIGH_FIBER_FOODS, summarizeFiber, topFiberSources, unknownFiberCount } from "./fiber";

describe("fiber", () => {
  it("auto goal is 14 g per 1000 kcal", () => {
    expect(autoFiberGoal(2200)).toBe(31);
    expect(autoFiberGoal(null)).toBeNull();
  });
  it("status: left, pct, reached", () => {
    expect(fiberStatus(12, 30)).toEqual({ eaten: 12, goal: 30, left: 18, pct: 0.4, reached: false });
    expect(fiberStatus(35, 30)).toMatchObject({ left: 0, reached: true });
    expect(fiberStatus(null, null)).toMatchObject({ eaten: 0, goal: null, left: null, reached: false });
  });
  it("summary: average over logged days, days hit and current streak", () => {
    const s = summarizeFiber([
      { date: "a", entries: 2, fiber: 31, goal: 30 },
      { date: "b", entries: 0, fiber: null, goal: 30 },
      { date: "c", entries: 3, fiber: 20, goal: 30 },
      { date: "d", entries: 1, fiber: 30, goal: 30 },
      { date: "e", entries: 2, fiber: 40, goal: 30 },
    ]);
    expect(s).toEqual({ daysLogged: 4, avg: (31 + 20 + 30 + 40) / 4, daysHit: 3, streak: 2 });
  });
  it("top sources sorted with share; unknown fiber counted separately", () => {
    const e = [
      { id: "1", displayName: "Oats", nutrients: { fiber_g: 4, energy_kcal: 150 } },
      { id: "2", displayName: "Lentils", nutrients: { fiber_g: 12, energy_kcal: 230 } },
      { id: "3", displayName: "Soda", nutrients: { fiber_g: null, energy_kcal: 140 } },
      { id: "4", displayName: "Water", nutrients: { fiber_g: null, energy_kcal: 0 } },
    ];
    const t = topFiberSources(e);
    expect(t.map((x) => x.entry.displayName)).toEqual(["Lentils", "Oats"]);
    expect(t[0].share).toBeCloseTo(0.75, 5);
    expect(unknownFiberCount(e)).toBe(1);
  });
  it("high-fiber list is sorted by fiber and has sane values", () => {
    for (const f of HIGH_FIBER_FOODS) expect(f.fiberG).toBeGreaterThan(0);
    const sorted = [...HIGH_FIBER_FOODS].sort((a, b) => b.fiberG - a.fiberG);
    expect(sorted.map((f) => f.name)).toEqual(HIGH_FIBER_FOODS.map((f) => f.name));
  });
});
