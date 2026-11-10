import { describe, expect, it } from "vitest";
import { typicalDensity, withTypicalDensity } from "./density";
import { computeForQuantity, UnitConversionError } from "./engine";
import { emptyNutrients } from "./nutrients";

const milkPer100ml = { servingSize: 100, servingUnit: "ml", nutrients: { ...emptyNutrients(), energy_kcal: 61, protein_g: 3.2 } };
const milkPer100g = { servingSize: 100, servingUnit: "g", nutrients: { ...emptyNutrients(), energy_kcal: 61, protein_g: 3.2 } };

describe("typical density", () => {
  it("recognises milks and drinks but not solids", () => {
    expect(typicalDensity("Whole milk")?.density).toBe(1.03);
    expect(typicalDensity("Oat milk, unsweetened")?.label).toBe("milk");
    expect(typicalDensity("Olive oil")?.density).toBe(0.92);
    expect(typicalDensity("Orange juice")?.density).toBe(1.04);
    expect(typicalDensity("Vanilla ice cream")).toBeNull();
    expect(typicalDensity("Chicken breast")).toBeNull();
  });
  it("milk measured per 100 ml can be logged in grams (and vice versa)", () => {
    expect(() => computeForQuantity(milkPer100ml, 100, "g")).toThrow(UnitConversionError);
    const b = withTypicalDensity(milkPer100ml, "Whole milk");
    expect(b.assumedDensity?.density).toBe(1.03);
    const r = computeForQuantity(b, 103, "g"); // 103 g = 100 ml
    expect(r.nutrients.energy_kcal).toBeCloseTo(61, 5);
    const b2 = withTypicalDensity(milkPer100g, "Milk, 2% fat");
    expect(computeForQuantity(b2, 100, "ml").nutrients.energy_kcal).toBeCloseTo(61 * 1.03, 5);
  });
  it("never overrides a real density or touches solids", () => {
    const real = { ...milkPer100ml, densityGPerMl: 1.035 };
    expect(withTypicalDensity(real, "milk")).toBe(real);
    expect(withTypicalDensity(milkPer100g, "Rolled oats")).toBe(milkPer100g);
  });
});

import { convertQuantity } from "./engine";
describe("convertQuantity (unit switch)", () => {
  const b = withTypicalDensity(milkPer100ml, "Whole milk");
  it("swaps weight ↔ volume with the same nutrition", () => {
    expect(convertQuantity(b, 103, "g", "ml")).toBe(100);
    expect(convertQuantity(b, 100, "ml", "g")).toBe(103);
    expect(convertQuantity(b, 240, "ml", "fl_oz")).toBe(8.1);
    expect(convertQuantity(b, 8, "fl_oz", "oz")).toBe(8.6); // 8 fl oz ≈ 236.6 ml ≈ 243.7 g ≈ 8.6 oz
    expect(convertQuantity(b, 1, "cup", "ml")).toBe(237);
  });
  it("throws when the food can't be measured in the target unit", () => {
    expect(() => convertQuantity(milkPer100g, 100, "g", "ml")).toThrow(UnitConversionError);
  });
});
