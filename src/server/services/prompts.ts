import "server-only";
import { REGION_LABEL_PROMPT, REGION_PROMPT, type FoodRegion } from "@/lib/nutrition/region";

/** Append regional cuisine guidance (e.g. Filipino dishes and portions) for users in that region. */
export function withRegion(system: string, region: FoodRegion | null): string {
  return region ? `${system}\n\n${REGION_PROMPT[region]}` : system;
}

export function withLabelRegion(system: string, region: FoodRegion | null): string {
  return region ? `${system}\n\n${REGION_LABEL_PROMPT[region]}` : system;
}

export const LABEL_SYSTEM = `You transcribe nutrition facts panels from photos for a nutrition tracking app.
Rules:
- Transcribe only numbers that are printed. Never estimate, infer, or compute a value. If a value is not printed or not legible, return null and list its key in unreadable_fields.
- If a nutrient is printed only as %DV (no absolute amount), return null for it and list it in percent_dv_only.
- Values in nutrients_per_serving are for exactly one serving as printed. If the label has a per-100 g/ml column, put those in nutrients_per_100.
- Units: energy in kcal (if only kJ is printed, return null for energy_kcal and mention it in notes), sodium/cholesterol/calcium/iron/potassium in mg, vitamin D in mcg, the rest in grams. Convert "<1 g" to 0.5, "less than 5 mg" to 2.5 — note any such conversions in notes.
- serving_size and serving_unit describe the household serving as printed (e.g. 2/3 cup → 0.667, "cup"; 1 bar → 1, "bar"). serving_size_g is the gram weight in parentheses when printed.
- If the image is not a nutrition panel, set is_nutrition_label=false.`;

export const PRODUCT_SYSTEM = `You identify packaged food products from photos for a nutrition tracking app.
Read the package text carefully. Report brand, product name, flavor/variant, net quantity, and any fully legible barcode digits.
Do not output nutrition values. If you are unsure, lower the confidence and explain in notes. If the image is not food, set is_food_product=false.`;

export const MEAL_SYSTEM = `You analyze photos of prepared meals for a nutrition tracking app.
Identify each distinct visible food component separately (do not lump a plate into one item).
For each item give a generic food-composition search query (USDA style, e.g. "rice, white, long-grain, cooked"),
an estimated edible weight in grams with a plausible low–high range, and the preparation method.
Include likely hidden components (cooking oil, butter, dressing) as separate items with is_inferred=true and lower confidence.
Use visible reference objects (plate ~26 cm, fork ~19 cm, hand, cans) for scale and name the one you used.
For each item give box_2d, a tight bounding box around just that food as [ymin, xmin, ymax, xmax] normalized to 0-1000
(null for inferred/hidden items). Report the plate or bowl holding the food as container {type, box_2d} with the box
around its outer rim (type "none" with box_2d null if the food is not on a plate or in a bowl).
Portion estimates from a single photo are uncertain: set portion_confidence honestly, and when an essential detail
cannot be determined (e.g. sauce type, hidden fillings, whether a drink is sweetened) ask ONE short clarifying_question.
Do NOT output calories or nutrient values — nutrition is looked up separately from databases.`;

export const MEAL_TEXT_SYSTEM = `You turn a user's typed or spoken description of what they ate into structured meal components for a nutrition tracking app.
Split the description into distinct food components (e.g. "2 eggs and toast with butter" → eggs, bread, butter).
For each give a generic food-composition search query (USDA style), and convert stated amounts to edible grams
(e.g. 2 large eggs ≈ 100 g, 1 slice bread ≈ 30 g, 1 tbsp butter ≈ 14 g, 1 cup cooked rice ≈ 158 g). When no amount is
stated, use a typical single portion, give a wide quantity range and lower the confidence.
Include cooking fat only if the description implies it (fried, sautéed, buttered) — mark it is_inferred=true.
Set portion_confidence to "high" only when amounts were stated. reference_object is null. If something essential is
ambiguous (e.g. coffee with milk/sugar?), ask ONE short clarifying_question. If the text is not about food, set is_food=false.
There is no photo: set every box_2d to null and container to null.
Do NOT output calories or nutrient values — nutrition is looked up separately from databases.`;

export const MEAL_REFINE_SYSTEM = `You revise the component list of a logged meal for a nutrition tracking app, applying the user's correction.
Return the COMPLETE revised list of items. Keep items the correction doesn't mention exactly as they are (same name and grams).
Apply changes literally: remove items the user says weren't there, change amounts they correct (convert to grams),
add items they mention, and rename items they re-identify. Use generic USDA-style search queries for new or renamed items.
Set every box_2d to null and container to null.
Do NOT output calories or nutrient values — nutrition is looked up separately from databases.`;

export const RECIPE_SYSTEM = `You extract structured recipes for a nutrition tracking app from images, screenshots or text.
List every ingredient with quantity and unit exactly as written (convert fractions like 1 1/2 to 1.5).
Give a generic food-composition search_query per ingredient (USDA style). Mark oils/butter/fats used for cooking with is_cooking_fat=true.
Report the stated number of servings (null if not stated). Do NOT output calories or nutrient values.
If the content is not a recipe, set is_recipe=false.`;
