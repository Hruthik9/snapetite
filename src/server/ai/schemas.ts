/**
 * Structured AI output contracts. Every model response is validated with these schemas.
 * Recognition schemas deliberately contain NO calorie/macro fields for meals or recipes:
 * nutrition always comes from database records + the deterministic engine.
 * Label extraction is the exception — it transcribes printed numbers, it does not estimate.
 *
 * Schemas avoid min/max/regex so they compile to strict-mode JSON Schema for both providers;
 * range checks are applied after parsing (see sanitize* helpers).
 */
import { z } from "zod";

const num = z.number().nullable();
const str = z.string().nullable();

export const LabelNutrientsSchema = z.object({
  energy_kcal: num,
  fat_g: num,
  sat_fat_g: num,
  trans_fat_g: num,
  cholesterol_mg: num,
  sodium_mg: num,
  carbs_g: num,
  fiber_g: num,
  sugars_g: num,
  added_sugars_g: num,
  protein_g: num,
  vitamin_d_mcg: num,
  calcium_mg: num,
  iron_mg: num,
  potassium_mg: num,
});

export const LabelExtractionSchema = z.object({
  is_nutrition_label: z.boolean().describe("false if the image does not show a nutrition facts panel"),
  label_format: z.enum(["us_fda", "eu_uk", "other", "unknown"]),
  product_name: str,
  brand: str,
  serving_size: num.describe("numeric serving amount in serving_unit, e.g. 170 or 0.667"),
  serving_unit: str.describe("unit of serving_size as printed: g, ml, cup, tbsp, piece, bar, scoop..."),
  serving_label: str.describe("household serving text exactly as printed, e.g. '2/3 cup (55g)'"),
  serving_size_g: num.describe("grams per serving if printed in parentheses, else null"),
  serving_size_ml: num.describe("millilitres per serving if printed, else null"),
  servings_per_container: num,
  nutrients_per_serving: LabelNutrientsSchema.describe("values printed for ONE serving; null if not printed"),
  nutrients_per_100: LabelNutrientsSchema.nullable().describe("values printed per 100 g/ml column, if present"),
  per_100_basis: z.enum(["g", "ml"]).nullable(),
  percent_dv_only: z
    .array(z.string())
    .describe("nutrient keys printed only as %DV without an absolute amount; leave their values null"),
  ingredients_text: str,
  allergens: z.array(z.string()),
  unreadable_fields: z.array(z.string()).describe("keys you could not read confidently"),
  confidence: z.number().describe("0..1 overall transcription confidence"),
  notes: str,
});
export type LabelExtraction = z.infer<typeof LabelExtractionSchema>;

export const ProductIdentificationSchema = z.object({
  is_food_product: z.boolean(),
  is_packaged: z.boolean(),
  product_name: str,
  brand: str,
  category: str,
  flavor: str,
  package_size: num,
  package_unit: str,
  barcode_digits: str.describe("digits of a barcode visible in the image, only if fully legible"),
  visible_text: z.array(z.string()).describe("salient printed text on the package"),
  nutrition_panel_visible: z.boolean(),
  search_query: z.string().describe("best query to find this exact product in a product database"),
  confidence: z.number(),
  notes: str,
});
export type ProductIdentification = z.infer<typeof ProductIdentificationSchema>;

export const MealItemRecognitionSchema = z.object({
  name: z.string().describe("short display name, e.g. 'Grilled chicken breast'"),
  search_query: z
    .string()
    .describe("generic food-composition query, e.g. 'chicken breast, grilled, skinless' or 'rice, white, cooked'"),
  estimated_quantity_g: z.number().describe("estimated edible weight in grams"),
  quantity_range_g: z.object({ low: z.number(), high: z.number() }),
  preparation: str.describe("grilled, fried, boiled, raw, baked..."),
  category: z.enum(["protein", "grain", "vegetable", "fruit", "dairy", "fat_oil", "sauce", "beverage", "dessert", "other"]),
  is_inferred: z.boolean().describe("true for likely-but-not-visible components such as cooking oil"),
  confidence: z.number().describe("0..1 confidence the item is present and correctly identified"),
  box_2d: z
    .array(z.number())
    .nullable()
    .describe("tight bounding box of this item in the photo as [ymin, xmin, ymax, xmax] normalized 0-1000; null if not visible or no photo"),
});

export const MealRecognitionSchema = z.object({
  is_food: z.boolean(),
  meal_name: z.string(),
  items: z.array(MealItemRecognitionSchema),
  portion_confidence: z.enum(["low", "medium", "high"]),
  reference_object: str.describe("plate, fork, hand, can... used for scale, or null"),
  container: z
    .object({
      type: z.enum(["plate", "bowl", "none"]).describe("the main dish the food sits in"),
      box_2d: z.array(z.number()).nullable().describe("bounding box of the plate/bowl rim as [ymin, xmin, ymax, xmax] normalized 0-1000"),
    })
    .nullable()
    .describe("the plate or bowl holding the food; null when there is no photo"),
  clarifying_question: str.describe("one question to ask the user when an essential detail is unknown"),
  notes: str,
});
export type MealRecognition = z.infer<typeof MealRecognitionSchema>;

export const RecipeExtractionSchema = z.object({
  is_recipe: z.boolean(),
  name: z.string(),
  servings: num,
  ingredients: z.array(
    z.object({
      name: z.string(),
      search_query: z.string().describe("generic food-composition query for this ingredient"),
      quantity: num,
      unit: str.describe("g, kg, ml, l, cup, tbsp, tsp, oz, lb, piece, slice, clove..."),
      preparation: str,
      is_cooking_fat: z.boolean(),
      original_text: z.string(),
    }),
  ),
  cooking_methods: z.array(z.string()),
  instructions: str,
  notes: str,
});
export type RecipeExtraction = z.infer<typeof RecipeExtractionSchema>;

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const nonNeg = (v: number | null) => (v === null || !Number.isFinite(v) || v < 0 ? null : v);

/** Post-parse range enforcement for label values (rejects impossible numbers instead of storing them). */
export function sanitizeLabel(l: LabelExtraction): LabelExtraction {
  const fix = (n: z.infer<typeof LabelNutrientsSchema> | null) => {
    if (!n) return n;
    const out = { ...n };
    for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] = nonNeg(out[k]);
    if (out.energy_kcal !== null && out.energy_kcal > 5000) out.energy_kcal = null;
    for (const k of ["fat_g", "carbs_g", "protein_g", "sugars_g", "fiber_g"] as const) {
      if (out[k] !== null && (out[k] as number) > 1000) out[k] = null;
    }
    return out;
  };
  return {
    ...l,
    serving_size: nonNeg(l.serving_size),
    serving_size_g: nonNeg(l.serving_size_g),
    serving_size_ml: nonNeg(l.serving_size_ml),
    servings_per_container: nonNeg(l.servings_per_container),
    nutrients_per_serving: fix(l.nutrients_per_serving)!,
    nutrients_per_100: fix(l.nutrients_per_100),
    confidence: clamp01(l.confidence),
  };
}

/** A valid [ymin, xmin, ymax, xmax] box in 0..1000 with positive area, else null. */
export function sanitizeBox(b: unknown): [number, number, number, number] | null {
  if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [y0, x0, y1, x1] = b.map((v) => Math.min(1000, Math.max(0, v))) as [number, number, number, number];
  if (y1 - y0 < 5 || x1 - x0 < 5) return null;
  return [y0, x0, y1, x1];
}

export function sanitizeMeal(m: MealRecognition): MealRecognition {
  return {
    ...m,
    container: m.container ? { type: m.container.type, box_2d: m.container.type === "none" ? null : sanitizeBox(m.container.box_2d) } : null,
    items: m.items
      .filter((i) => i.name.trim() && Number.isFinite(i.estimated_quantity_g) && i.estimated_quantity_g > 0)
      .map((i) => ({
        ...i,
        estimated_quantity_g: Math.min(i.estimated_quantity_g, 2000),
        quantity_range_g: {
          low: Math.max(0, Math.min(i.quantity_range_g.low, i.estimated_quantity_g)),
          high: Math.max(i.quantity_range_g.high, i.estimated_quantity_g),
        },
        confidence: clamp01(i.confidence),
        box_2d: sanitizeBox(i.box_2d),
      })),
  };
}
