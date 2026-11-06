import { describe, expect, it } from "vitest";
import { bowlFillVolume, densityFor, estimatePortionsFromDepth, type Box } from "./portion-volume";
import { blendUsual, portionKey, scoreboard, usualHint, TOTAL_KEY } from "./portion-accuracy";

/** Synthetic top-down scene: plate at distance z, food blocks raised by `h` cm; disparity = 1/distance. */
function scene(opts: { W?: number; H?: number; plateBox: Box; food: { box: Box; h: number }[]; zPlate: number }) {
  const W = opts.W ?? 400, H = opts.H ?? 400;
  const data = new Float32Array(W * H).fill(1 / (opts.zPlate + 2)); // table slightly farther
  const inBox = (b: Box, x: number, y: number) => y >= (b[0] / 1000) * H && y < (b[2] / 1000) * H && x >= (b[1] / 1000) * W && x < (b[3] / 1000) * W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (inBox(opts.plateBox, x, y)) data[y * W + x] = 1 / opts.zPlate;
    for (const f of opts.food) if (inBox(f.box, x, y)) data[y * W + x] = 1 / (opts.zPlate - f.h);
  }
  return { data, width: W, height: H };
}

const FOV = 69;
const f = 200 / Math.tan((FOV / 2) * (Math.PI / 180)); // px, for a 400-px long side
const plateBox: Box = [250, 250, 750, 750]; // 200 px wide
const zPlate = (f * 26) / 200; // what a 26 cm plate implies

describe("depth portion estimate", () => {
  it("recovers the volume of a raised block on a plate (within 10 %)", () => {
    const food: Box = [400, 400, 600, 600]; // 80×80 px block, 3 cm high
    const d = scene({ plateBox, food: [{ box: food, h: 3 }], zPlate });
    const r = estimatePortionsFromDepth(d, [{ key: "a", name: "Brown rice", category: "grain", box: food }], { container: { type: "plate", box: plateBox }, plateCm: 26, bowlCm: 15 });
    expect(r.meta?.distanceCm).toBeCloseTo(zPlate, 0);
    const side = (80 * (zPlate - 3)) / f; // cm at the food's distance
    const expected = side * side * 3;
    expect(r.items[0].volumeCm3!).toBeGreaterThan(expected * 0.9);
    expect(r.items[0].volumeCm3!).toBeLessThan(expected * 1.1);
    expect(r.items[0].grams).toBe(Math.round(r.items[0].volumeCm3! * 0.8)); // rice density
  });

  it("scales with the calibrated plate size", () => {
    const food: Box = [400, 400, 600, 600];
    const d = scene({ plateBox, food: [{ box: food, h: 3 }], zPlate });
    const at = (cm: number) => estimatePortionsFromDepth(d, [{ key: "a", name: "Rice", category: "grain", box: food }], { container: { type: "plate", box: plateBox }, plateCm: cm, bowlCm: 15 }).items[0].grams!;
    expect(at(30)).toBeGreaterThan(at(26));
  });

  it("refuses to guess without a plate/bowl, for hidden items and for drinks", () => {
    const food: Box = [400, 400, 600, 600];
    const d = scene({ plateBox, food: [{ box: food, h: 3 }], zPlate });
    expect(estimatePortionsFromDepth(d, [{ key: "a", name: "Rice", category: "grain", box: food }], { container: null, plateCm: 26, bowlCm: 15 }).items[0]).toMatchObject({ grams: null, reason: "no_plate_or_bowl" });
    const r = estimatePortionsFromDepth(d, [
      { key: "oil", name: "Olive oil", category: "fat_oil", box: food },
      { key: "hid", name: "Butter", category: "dairy", box: food, isInferred: true },
      { key: "nobox", name: "Rice", category: "grain", box: null },
    ], { container: { type: "plate", box: plateBox }, plateCm: 26, bowlCm: 15 });
    expect(r.items.map((i) => i.reason)).toEqual(["not_measurable", "hidden_item", "no_box"]);
  });

  it("flags estimates far from the AI guess as outliers", () => {
    const food: Box = [400, 400, 600, 600];
    const d = scene({ plateBox, food: [{ box: food, h: 3 }], zPlate });
    const r = estimatePortionsFromDepth(d, [{ key: "a", name: "Rice", category: "grain", box: food, aiGrams: 2000 }], { container: { type: "plate", box: plateBox }, plateCm: 26, bowlCm: 15 });
    expect(r.items[0].outlier).toBe(true);
  });

  it("estimates a bowl from the fill level below the rim", () => {
    const bowl: Box = [300, 300, 700, 700]; // 160 px
    const zRim = (f * 15) / 160;
    const food: Box = [360, 360, 640, 640];
    // food surface 2 cm below the rim → negative height
    const d = scene({ plateBox: bowl, food: [{ box: food, h: -2 }], zPlate: zRim });
    const r = estimatePortionsFromDepth(d, [{ key: "a", name: "Dal", category: "sauce", box: food }], { container: { type: "bowl", box: bowl }, plateCm: 26, bowlCm: 15 });
    const expected = bowlFillVolume(7.5, 0.42 * 15, 0.42 * 15 - 2);
    expect(r.items[0].volumeCm3!).toBeCloseTo(expected, -1);
  });

  it("density table prefers keywords over category", () => {
    expect(densityFor("Caesar salad", "vegetable")).toBe(0.15);
    expect(densityFor("Grilled chicken", "protein")).toBe(0.9);
    expect(densityFor("Orange juice", "beverage")).toBeNull();
  });

  it("bowl fill volume of a full hemisphere is 2/3 π r³", () => {
    expect(bowlFillVolume(5, 5, 5)).toBeCloseTo((2 / 3) * Math.PI * 125, 5);
  });
});

describe("accuracy scoreboard", () => {
  const s = (itemName: string, aiG: number | null, depthG: number | null, actualG: number | null, mealId = "m1", category = "grain") => ({ mealId, itemName, category, aiG, depthG, actualG });
  it("compares methods on the same items and reaches a verdict", () => {
    const rows = Array.from({ length: 10 }, (_, i) => s(`rice${i}`, 200, 160, 150, `m${i}`));
    const b = scoreboard(rows);
    expect(b.items.paired).toBe(10);
    expect(b.items.ai.mape).toBeCloseTo(1 / 3, 5);
    expect(b.items.depth.mape).toBeCloseTo(10 / 150, 5);
    expect(b.items.ai.bias).toBeCloseTo(200 / 150, 5);
    expect(b.verdict).toBe("depth_better");
    expect(b.mealsWeighed).toBe(10);
  });
  it("needs enough paired samples and ignores unweighed / unpaired rows", () => {
    const b = scoreboard([s("a", 100, 90, 100), s("b", 100, null, 100), s("c", 100, 90, null), s(TOTAL_KEY, 300, 250, 280)]);
    expect(b.items.paired).toBe(1);
    expect(b.totals.paired).toBe(1);
    expect(b.verdict).toBe("need_more");
  });
  it("says AI is better when depth is worse", () => {
    const rows = Array.from({ length: 8 }, (_, i) => s(`x${i}`, 105, 200, 100, `m${i}`));
    expect(scoreboard(rows).verdict).toBe("ai_better");
  });
});

describe("usual portions", () => {
  it("blends towards recent habits", () => {
    expect(blendUsual(null, 180)).toBe(180);
    expect(blendUsual(150, 200)).toBe(170);
  });
  it("normalizes names", () => {
    expect(portionKey("  White Rice (cooked)! ")).toBe("white rice cooked");
  });
  it("hints only when established and different", () => {
    expect(usualHint({ grams: 200, samples: 3 }, 150)).toBe(200);
    expect(usualHint({ grams: 160, samples: 3 }, 150)).toBeNull();
    expect(usualHint({ grams: 300, samples: 1 }, 150)).toBeNull();
  });
});
