import { describe, expect, it } from "vitest";
import {
  checkEnergy,
  computeForQuantity,
  computeRecipe,
  per100,
  recipeBasis,
  resolveQuantity,
  roundNutrient,
  roundNutrients,
  scaleNutrients,
  sumNutrients,
  UnitConversionError,
  type FoodBasis,
} from "./engine";
import { emptyNutrients, normalizeNutrients, completeness, type Nutrients } from "./nutrients";
import { parseUnit } from "./units";

const n = (p: Partial<Nutrients>): Nutrients => ({ ...emptyNutrients(), ...p });

const yogurt: FoodBasis = {
  servingSize: 170,
  servingUnit: "g",
  servingSizeG: 170,
  servingsPerContainer: 1,
  nutrients: n({ energy_kcal: 130, protein_g: 17, carbs_g: 9, fat_g: 3 }),
};

describe("computeForQuantity", () => {
  it("scales proportionally: 85 g of a 170 g serving is half", () => {
    const r = computeForQuantity(yogurt, 85, "g");
    expect(r.servings).toBe(0.5);
    expect(r.nutrients.energy_kcal).toBe(65);
    expect(r.nutrients.protein_g).toBe(8.5);
    expect(r.nutrients.carbs_g).toBe(4.5);
    expect(r.nutrients.fat_g).toBe(1.5);
    expect(r.grams).toBe(85);
  });

  it("keeps unknown nutrients unknown", () => {
    const r = computeForQuantity(yogurt, 85, "g");
    expect(r.nutrients.sodium_mg).toBeNull();
  });

  it("supports servings, packages, kg, oz, mg", () => {
    expect(computeForQuantity(yogurt, 2, "serving").nutrients.energy_kcal).toBe(260);
    expect(computeForQuantity(yogurt, 1, "package").nutrients.energy_kcal).toBe(130);
    expect(computeForQuantity(yogurt, 0.17, "kg").nutrients.energy_kcal).toBeCloseTo(130, 6);
    expect(computeForQuantity(yogurt, 6, "oz").nutrients.energy_kcal).toBeCloseTo((6 * 28.349523125 * 130) / 170, 6);
    expect(computeForQuantity(yogurt, 170000, "mg").nutrients.energy_kcal).toBeCloseTo(130, 6);
  });

  it("refuses volume for a weight-only food without density", () => {
    expect(() => resolveQuantity(yogurt, 1, "cup")).toThrow(UnitConversionError);
    try {
      resolveQuantity(yogurt, 1, "cup");
    } catch (e) {
      expect((e as UnitConversionError).code).toBe("needs_density");
    }
  });

  it("converts volume to weight only with a density", () => {
    const withDensity: FoodBasis = { ...yogurt, densityGPerMl: 1.05 };
    const r = computeForQuantity(withDensity, 100, "ml");
    expect(r.grams).toBeCloseTo(105, 6);
    expect(r.nutrients.energy_kcal).toBeCloseTo((105 / 170) * 130, 6);
  });

  it("handles liquids with ml serving, liters, cups, tbsp, tsp, fl oz", () => {
    const milk: FoodBasis = {
      servingSize: 240,
      servingUnit: "ml",
      nutrients: n({ energy_kcal: 120, protein_g: 8, carbs_g: 12, fat_g: 5 }),
    };
    expect(computeForQuantity(milk, 1, "l").nutrients.energy_kcal).toBeCloseTo(500, 6);
    expect(computeForQuantity(milk, 1, "cup").nutrients.energy_kcal).toBeCloseTo((236.5882365 / 240) * 120, 6);
    expect(computeForQuantity(milk, 2, "tbsp").nutrients.protein_g).toBeCloseTo((2 * 14.78676478125 * 8) / 240, 6);
    expect(computeForQuantity(milk, 3, "tsp").servings).toBeCloseTo((3 * 4.92892159375) / 240, 9);
    expect(computeForQuantity(milk, 8, "fl_oz").servings).toBeCloseTo((8 * 29.5735295625) / 240, 9);
    expect(() => resolveQuantity(milk, 100, "g")).toThrow(/density/);
  });

  it("uses portions for count units (scoop, slice, piece)", () => {
    const whey: FoodBasis = {
      servingSize: 1,
      servingUnit: "scoop",
      servingSizeG: 31,
      portions: [{ unit: "scoop", amount: 1, grams: 31 }],
      nutrients: n({ energy_kcal: 120, protein_g: 24, carbs_g: 3, fat_g: 1.5 }),
    };
    expect(computeForQuantity(whey, 2, "scoop").nutrients.protein_g).toBe(48);
    expect(computeForQuantity(whey, 15.5, "g").nutrients.protein_g).toBe(12);
    const bread: FoodBasis = {
      servingSize: 2,
      servingUnit: "slice",
      servingSizeG: 56,
      nutrients: n({ energy_kcal: 140 }),
    };
    expect(computeForQuantity(bread, 1, "slice").nutrients.energy_kcal).toBe(70);
    expect(() => resolveQuantity(bread, 1, "piece")).toThrow(/piece/);
  });

  it("defines a volume unit by weight through a portion (1 cup cereal = 30 g)", () => {
    const cereal: FoodBasis = {
      servingSize: 30,
      servingUnit: "g",
      portions: [{ unit: "cup", amount: 1, grams: 30 }],
      nutrients: n({ energy_kcal: 110 }),
    };
    expect(computeForQuantity(cereal, 1.5, "cup").nutrients.energy_kcal).toBeCloseTo(165, 6);
  });

  it("rejects non-positive quantities", () => {
    expect(() => resolveQuantity(yogurt, 0, "g")).toThrow(UnitConversionError);
    expect(() => resolveQuantity(yogurt, -1, "g")).toThrow(UnitConversionError);
    expect(() => resolveQuantity(yogurt, Number.NaN, "g")).toThrow(UnitConversionError);
  });

  it("needs servings per container to log a package", () => {
    expect(() => resolveQuantity({ ...yogurt, servingsPerContainer: null }, 1, "package")).toThrow(/package/i);
  });
});

describe("sums and rounding", () => {
  it("does not treat unknown as zero and reports partial keys", () => {
    const r = sumNutrients([n({ energy_kcal: 100, sodium_mg: 50 }), n({ energy_kcal: 50 })]);
    expect(r.totals.energy_kcal).toBe(150);
    expect(r.totals.sodium_mg).toBe(50);
    expect(r.partial).toContain("sodium_mg");
    expect(r.totals.iron_mg).toBeNull();
  });

  it("sums at full precision, rounds only for display (no drift)", () => {
    const third = scaleNutrients(n({ protein_g: 10 }), 1 / 3);
    const sum = sumNutrients([third, third, third]).totals;
    expect(roundNutrient("protein_g", sum.protein_g)).toBe(10);
    expect(roundNutrient("energy_kcal", 129.5)).toBe(130);
    expect(roundNutrient("protein_g", 1.05)).toBe(1.1);
    expect(roundNutrients(n({ sodium_mg: 12.4 })).sodium_mg).toBe(12);
  });
});

describe("per100", () => {
  it("derives per-100 g values", () => {
    const r = per100(yogurt)!;
    expect(r.basis).toBe("g");
    expect(r.nutrients.energy_kcal).toBeCloseTo(76.47, 2);
  });
  it("returns null when no mass or volume is known", () => {
    expect(per100({ servingSize: 1, servingUnit: "piece", nutrients: n({ energy_kcal: 10 }) })).toBeNull();
  });
});

describe("checkEnergy", () => {
  it("accepts a consistent label", () => {
    expect(checkEnergy(n({ energy_kcal: 130, protein_g: 17, carbs_g: 9, fat_g: 3 })).status).toBe("ok");
  });
  it("accepts fiber-heavy labels using 2 kcal/g fiber", () => {
    expect(checkEnergy(n({ energy_kcal: 90, protein_g: 4, carbs_g: 24, fiber_g: 14, fat_g: 1 })).status).toBe("ok");
  });
  it("flags an OCR slip (1300 vs 130)", () => {
    const r = checkEnergy(n({ energy_kcal: 1300, protein_g: 17, carbs_g: 9, fat_g: 3 }));
    expect(r.status).toBe("warn");
    expect(r.message).toMatch(/don't match/);
  });
  it("accounts for alcohol", () => {
    expect(checkEnergy(n({ energy_kcal: 150, protein_g: 1, carbs_g: 13, fat_g: 0, alcohol_g: 14 })).status).toBe("ok");
  });
  it("reports insufficient data", () => {
    expect(checkEnergy(n({ energy_kcal: 100 })).status).toBe("insufficient");
  });
});

describe("recipes", () => {
  const ingredients = [
    { nutrients: n({ energy_kcal: 400, protein_g: 80, fat_g: 8, carbs_g: 0 }), grams: 400 },
    { nutrients: n({ energy_kcal: 720, protein_g: 14, fat_g: 1.6, carbs_g: 160 }), grams: 200 },
    { nutrients: n({ energy_kcal: 120, fat_g: 14, protein_g: 0, carbs_g: 0 }), grams: 14 },
  ];
  it("totals and divides by servings", () => {
    const r = computeRecipe(ingredients, 4, 1200);
    expect(r.totals.energy_kcal).toBe(1240);
    expect(r.perServing.energy_kcal).toBe(310);
    expect(r.rawWeightG).toBe(614);
    expect(r.servingWeightG).toBe(300); // cooked weight / servings
  });
  it("logs half a serving and by cooked grams", () => {
    const r = computeRecipe(ingredients, 4, 1200);
    const basis = recipeBasis({ totals: r.totals, servings: 4, cookedWeightG: 1200 });
    expect(computeForQuantity(basis, 0.5, "serving").nutrients.energy_kcal).toBe(155);
    expect(computeForQuantity(basis, 150, "g").nutrients.energy_kcal).toBe(155);
    expect(computeForQuantity(basis, 1, "package").nutrients.energy_kcal).toBe(1240);
  });
});

describe("nutrient normalization", () => {
  it("drops invalid values to null and parses numeric strings", () => {
    const r = normalizeNutrients({ energy_kcal: "130", protein_g: -1, fat_g: Number.NaN, carbs_g: 9 });
    expect(r.energy_kcal).toBe(130);
    expect(r.protein_g).toBeNull();
    expect(r.fat_g).toBeNull();
    expect(r.carbs_g).toBe(9);
    expect(completeness(r)).toBeGreaterThan(0);
  });
  it("parses label units", () => {
    expect(parseUnit("Tbsp")).toBe("tbsp");
    expect(parseUnit("fl oz")).toBe("fl_oz");
    expect(parseUnit("grams")).toBe("g");
    expect(parseUnit("container")).toBe("package");
    expect(parseUnit("handful")).toBeNull();
  });
});
