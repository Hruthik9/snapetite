import { describe, expect, it, vi, beforeEach } from "vitest";
import { z } from "zod";

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key-000000000000");

import { offPer100, offToCandidate } from "./lookup/openfoodfacts";
import { fdcPer100, fdcToCandidate } from "./lookup/usda";
import { findConflicts, rankCandidates } from "./services/nutrition-lookup";
import { labelToDraft, extractRecipeText } from "./services/scans";
import { LabelExtractionSchema, MealRecognitionSchema, sanitizeLabel, sanitizeMeal, type LabelExtraction } from "./ai/schemas";
import { parseStructured, toStrictJsonSchema, AIError } from "./ai/provider";
import { sniffMime } from "./images";
import { computeForQuantity } from "@/lib/nutrition/engine";
import type { FoodCandidate } from "@/lib/types";

describe("Open Food Facts mapping", () => {
  const product = {
    code: "3017624010701",
    product_name: "Nutella",
    brands: "Ferrero,Nutella",
    quantity: "400 g",
    product_quantity: 400,
    serving_size: "15 g",
    serving_quantity: 15,
    image_front_small_url: "https://images.openfoodfacts.org/x.jpg",
    nutriments: {
      "energy-kcal_100g": 539,
      proteins_100g: 6.3,
      carbohydrates_100g: 57.5,
      fat_100g: 30.9,
      "saturated-fat_100g": 10.6,
      sugars_100g: 56.3,
      sodium_100g: 0.0428,
      fiber_100g: 0,
    },
    allergens_tags: ["en:milk", "en:nuts"],
  };

  it("converts OFF gram-based values into canonical units", () => {
    const n = offPer100(product.nutriments);
    expect(n.energy_kcal).toBe(539);
    expect(n.sodium_mg).toBeCloseTo(42.8, 5);
    expect(n.cholesterol_mg).toBeNull(); // absent stays unknown
  });

  it("builds a candidate with the printed serving and package count", () => {
    const c = offToCandidate(product)!;
    expect(c.brand).toBe("Ferrero");
    expect(c.basis.servingSize).toBe(15);
    expect(c.basis.servingUnit).toBe("g");
    expect(c.basis.servingsPerContainer).toBeCloseTo(26.7, 1);
    expect(c.basis.nutrients.energy_kcal).toBeCloseTo(80.85, 2);
    expect(c.allergens).toEqual(["milk", "nuts"]);
    // engine on top of it: 30 g = 2 servings
    expect(computeForQuantity(c.basis, 30, "g").nutrients.energy_kcal).toBeCloseTo(161.7, 1);
  });

  it("derives kcal from kJ and sodium from salt when that's all there is", () => {
    const n = offPer100({ "energy-kj_100g": 418.4, salt_100g: 1 });
    expect(n.energy_kcal).toBeCloseTo(100, 6);
    expect(n.sodium_mg).toBeCloseTo(400, 6);
  });

  it("treats liquids as per-100 ml", () => {
    const c = offToCandidate({ code: "1", product_name: "Juice", quantity: "1 L", nutriments: { "energy-kcal_100g": 45 } })!;
    expect(c.basis.servingUnit).toBe("ml");
  });
});

describe("USDA mapping", () => {
  it("maps nutrient ids, skips kJ rows and falls back to Atwater energy", () => {
    const n = fdcPer100([
      { nutrientId: 1062, unitName: "kJ", value: 690 },
      { nutrientId: 2047, unitName: "KCAL", value: 165 },
      { nutrientId: 1003, unitName: "G", value: 31 },
      { nutrientId: 1004, unitName: "G", value: 3.6 },
      { nutrientId: 1005, unitName: "G", value: 0 },
      { nutrientId: 1093, unitName: "MG", value: 74 },
      { nutrientId: 1110, unitName: "IU", value: 4 },
    ]);
    expect(n.energy_kcal).toBe(165);
    expect(n.protein_g).toBe(31);
    expect(n.sodium_mg).toBe(74);
    expect(n.vitamin_d_mcg).toBeCloseTo(0.1, 6);
  });

  it("extracts household portions so cups/tbsp convert by weight", () => {
    const c = fdcToCandidate({
      fdcId: 171413,
      description: "Oil, olive, salad or cooking",
      dataType: "SR Legacy",
      foodNutrients: [{ nutrientId: 1008, unitName: "KCAL", value: 884 }, { nutrientId: 1004, unitName: "G", value: 100 }, { nutrientId: 1003, unitName: "G", value: 0 }, { nutrientId: 1005, unitName: "G", value: 0 }],
      foodPortions: [
        { gramWeight: 13.5, amount: 1, modifier: "tbsp", measureUnit: { name: "undetermined" } },
        { gramWeight: 216, amount: 1, modifier: "cup", measureUnit: { name: "undetermined" } },
      ],
    });
    expect(c.basis.servingSize).toBe(100);
    expect(c.basis.portions?.find((p) => p.unit === "tbsp")?.grams).toBe(13.5);
    expect(computeForQuantity(c.basis, 1, "tbsp").nutrients.energy_kcal).toBeCloseTo(119.34, 2);
  });

  it("uses the branded serving size", () => {
    const c = fdcToCandidate({
      fdcId: 1, description: "GREEK YOGURT", dataType: "Branded", brandOwner: "Acme", gtinUpc: "012345678905",
      servingSize: 170, servingSizeUnit: "g", householdServingFullText: "1 container",
      foodNutrients: [{ nutrientId: 1008, unitName: "KCAL", value: 76 }],
    });
    expect(c.name).toBe("Greek Yogurt");
    expect(c.basis.servingLabel).toBe("1 container");
    expect(c.basis.nutrients.energy_kcal).toBeCloseTo(129.2, 5);
  });
});

describe("source priority and conflicts", () => {
  const base = (key: string, source: FoodCandidate["sourceCode"], kcal: number, protein: number, origin: FoodCandidate["origin"] = "external"): FoodCandidate => ({
    key, origin, sourceCode: source, name: "X", verification: "database", completeness: 0.5,
    basis: { servingSize: 100, servingUnit: "g", servingSizeG: 100, nutrients: { energy_kcal: kcal, protein_g: protein, carbs_g: 10, fat_g: 3, sat_fat_g: null, trans_fat_g: null, cholesterol_mg: null, sodium_mg: null, fiber_g: null, sugars_g: null, added_sugars_g: null, vitamin_d_mcg: null, calcium_mg: null, iron_mg: null, potassium_mg: null, alcohol_g: null } },
  });
  it("ranks personal > USDA > Open Food Facts", () => {
    const r = rankCandidates([base("off", "open_food_facts", 1, 1), base("usda", "usda", 1, 1), base("p", "user_verified", 1, 1, "personal")]);
    expect(r.map((c) => c.key)).toEqual(["p", "usda", "off"]);
  });
  it("flags large disagreements per 100 g and ignores small ones", () => {
    expect(findConflicts([base("a", "usda", 100, 10), base("b", "open_food_facts", 104, 10.5)])).toHaveLength(0);
    const c = findConflicts([base("a", "usda", 100, 10), base("b", "open_food_facts", 160, 20)]);
    expect(c).toHaveLength(1);
    expect(c[0].fields.map((f) => f.key)).toEqual(["energy_kcal", "protein_g"]);
  });
});

describe("label extraction → editable draft", () => {
  const ex = (over: Partial<LabelExtraction> = {}): LabelExtraction => ({
    is_nutrition_label: true, label_format: "us_fda", product_name: "Protein Yogurt", brand: "Acme",
    serving_size: 0.75, serving_unit: "cup", serving_label: "3/4 cup (170g)", serving_size_g: 170, serving_size_ml: null,
    servings_per_container: 1,
    nutrients_per_serving: { energy_kcal: 130, fat_g: 3, sat_fat_g: 2, trans_fat_g: 0, cholesterol_mg: 10, sodium_mg: 65, carbs_g: 9, fiber_g: 0, sugars_g: 7, added_sugars_g: 0, protein_g: 17, vitamin_d_mcg: null, calcium_mg: 190, iron_mg: 0, potassium_mg: 240 },
    nutrients_per_100: null, per_100_basis: null, percent_dv_only: ["vitamin_d_mcg"], ingredients_text: null, allergens: ["milk"],
    unreadable_fields: [], confidence: 0.92, notes: null, ...over,
  });
  it("keeps the household serving and defines a gram portion", () => {
    const d = labelToDraft(ex());
    expect(d.draft.servingUnit).toBe("cup");
    expect(d.draft.servingSizeG).toBe(170);
    expect(d.draft.portions).toEqual([{ unit: "cup", amount: 0.75, grams: 170 }]);
    expect(d.energyCheck.status).toBe("ok");
    expect(d.warnings.some((w) => w.includes("%DV"))).toBe(true);
    // log 85 g using that draft
    const r = computeForQuantity({ servingSize: 0.75, servingUnit: "cup", servingSizeG: 170, portions: d.draft.portions, nutrients: d.draft.nutrients }, 85, "g");
    expect(r.nutrients.protein_g).toBe(8.5);
  });
  it("flags an OCR misread via the calorie/macro check", () => {
    const d = labelToDraft(ex({ nutrients_per_serving: { ...ex().nutrients_per_serving, energy_kcal: 1300 } }));
    expect(d.energyCheck.status).toBe("warn");
    expect(d.warnings.join(" ")).toMatch(/don't match/);
  });
  it("fills gaps from a printed per-100 column deterministically and reports them", () => {
    const d = labelToDraft(ex({ serving_unit: "g", serving_size: 30, serving_size_g: 30, nutrients_per_serving: { ...ex().nutrients_per_serving, iron_mg: null }, nutrients_per_100: { ...ex().nutrients_per_serving, iron_mg: 2 }, per_100_basis: "g" }));
    expect(d.draft.nutrients.iron_mg).toBeCloseTo(0.6, 6);
    expect(d.draft.derivedFromPer100).toContain("iron_mg");
  });
  it("sanitizes impossible values instead of storing them", () => {
    const s = sanitizeLabel(ex({ nutrients_per_serving: { ...ex().nutrients_per_serving, energy_kcal: 99999, protein_g: -3 }, confidence: 7 }));
    expect(s.nutrients_per_serving.energy_kcal).toBeNull();
    expect(s.nutrients_per_serving.protein_g).toBeNull();
    expect(s.confidence).toBe(1);
  });
});

describe("AI structured output contracts", () => {
  it("compiles every schema to strict JSON Schema (closed objects, all keys required)", () => {
    for (const schema of [LabelExtractionSchema, MealRecognitionSchema]) {
      const js = toStrictJsonSchema(schema) as Record<string, unknown>;
      const walk = (n: unknown): void => {
        if (!n || typeof n !== "object") return;
        const o = n as Record<string, unknown>;
        if (o.type === "object" && o.properties) {
          expect(o.additionalProperties).toBe(false);
          expect(new Set(o.required as string[])).toEqual(new Set(Object.keys(o.properties as object)));
        }
        Object.values(o).forEach(walk);
      };
      walk(js);
      expect(js.$schema).toBeUndefined();
    }
  });
  it("meal schema contains no calorie or macro fields", () => {
    const s = JSON.stringify(toStrictJsonSchema(MealRecognitionSchema));
    expect(s).not.toMatch(/energy_kcal|protein_g|carbs_g|fat_g|calorie/);
  });
  it("rejects malformed or invalid model output instead of accepting it", () => {
    const schema = z.object({ a: z.number() });
    expect(parseStructured('```json\n{"a": 1}\n```', schema)).toEqual({ a: 1 });
    expect(() => parseStructured("not json", schema)).toThrow(AIError);
    expect(() => parseStructured('{"a":"x"}', schema)).toThrow(/validation/);
    expect(() => parseStructured("", schema)).toThrow(AIError);
  });
  it("drops non-positive meal items and clamps ranges", () => {
    const m = sanitizeMeal({
      is_food: true, meal_name: "Bowl", portion_confidence: "medium", reference_object: null, clarifying_question: null, notes: null,
      container: { type: "bowl", box_2d: [100, 120, 900, -5] },
      items: [
        { name: "Rice", search_query: "rice cooked", estimated_quantity_g: 180, quantity_range_g: { low: 200, high: 100 }, preparation: null, category: "grain", is_inferred: false, confidence: 1.4, box_2d: [200, 200, 1200, 800] },
        { name: "Ghost", search_query: "x", estimated_quantity_g: 0, quantity_range_g: { low: 0, high: 0 }, preparation: null, category: "other", is_inferred: false, confidence: 0.2, box_2d: null },
      ],
    });
    expect(m.items).toHaveLength(1);
    expect(m.items[0].box_2d).toEqual([200, 200, 1000, 800]); // clamped to 0..1000
    expect(m.container).toEqual({ type: "bowl", box_2d: null }); // degenerate box dropped
    expect(m.items[0].quantity_range_g).toEqual({ low: 180, high: 180 });
    expect(m.items[0].confidence).toBe(1);
  });
});

describe("recipe page parsing", () => {
  it("prefers JSON-LD Recipe data, including inside @graph", () => {
    const html = `<html><head><title>Best Chili</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Chili","recipeYield":["6"],"recipeIngredient":["1 lb ground beef","2 cups beans"],"recipeInstructions":[{"@type":"HowToStep","text":"Brown beef &amp; add beans"}]}]}</script></head><body>noise</body></html>`;
    const r = extractRecipeText(html);
    expect(r.jsonLd).toBe(true);
    expect(r.text).toContain("Servings/yield: 6");
    expect(r.text).toContain("- 1 lb ground beef");
    expect(r.text).toContain("Brown beef & add beans");
  });
  it("falls back to visible text without scripts/styles", () => {
    const r = extractRecipeText("<html><body><script>evil()</script><style>.a{}</style><p>2 eggs</p><li>1 cup flour</li></body></html>");
    expect(r.jsonLd).toBe(false);
    expect(r.text).not.toContain("evil");
    expect(r.text).toContain("2 eggs");
  });
});

describe("image validation", () => {
  it("sniffs real formats from magic bytes", () => {
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg");
    expect(sniffMime(Buffer.from("....ftypheic....", "ascii"))).toBe("image/heic");
    expect(sniffMime(Buffer.from("<svg onload=x></svg>", "ascii"))).toBeNull();
  });
});

describe("rate limit + error mapping", () => {
  beforeEach(() => vi.resetModules());
  it("maps RPC errors to HTTP status codes", async () => {
    const { dbError, ApiError } = await import("./http");
    const cases: [Parameters<typeof dbError>[0], number][] = [
      [{ message: "version_conflict" }, 409],
      [{ message: "barcode_in_use", details: "x" }, 409],
      [{ message: "product_not_found" }, 404],
      [{ message: "x", code: "42501" }, 403],
      [{ message: "x", code: "23514" }, 400],
    ];
    for (const [e, status] of cases) {
      try {
        dbError(e);
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as InstanceType<typeof ApiError>).status).toBe(status);
      }
    }
  });
  it("throws 429 when the limiter says no and fails open when the limiter is down", async () => {
    const { rateLimit, LIMITS } = await import("./http");
    const deny = { rpc: vi.fn().mockResolvedValue({ data: false, error: null }) };
    await expect(rateLimit(deny as never, LIMITS.ai)).rejects.toMatchObject({ status: 429 });
    const down = { rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }) };
    await expect(rateLimit(down as never, LIMITS.ai)).resolves.toBeUndefined();
  });
});
