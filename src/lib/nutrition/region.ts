/**
 * Food region — which local foods and cuisine to favor. Derived from the time zone the user's phone
 * reported at onboarding (no setting needed). Only the Philippines has region-specific behavior today.
 */

export type FoodRegion = "PH";

const ZONES: Record<string, FoodRegion> = {
  "Asia/Manila": "PH",
};

export function regionFromTimezone(tz: string | null | undefined): FoodRegion | null {
  return (tz && ZONES[tz]) || null;
}

export const REGIONS: Record<FoodRegion, { name: string; offCountry: string }> = {
  PH: { name: "Philippines", offCountry: "philippines" },
};

/** Extra guidance appended to AI prompts for users in a region. Never asks the model for nutrient values. */
export const REGION_PROMPT: Record<FoodRegion, string> = {
  PH: `Regional context: the user lives in the Philippines. Expect Filipino home cooking, carinderia and fast-food meals
(e.g. adobo, sinigang, tinola, nilaga, kare-kare, sisig, lechon, pancit, lumpia, menudo, afritada, caldereta, pinakbet,
laing, ginataang dishes, inihaw/inasal, silog breakfasts like tapsilog/longsilog/tosilog, arroz caldo, champorado,
turon, halo-halo, bibingka, puto) and Philippine brands. Use the Filipino dish name in names (e.g. "Sinigang na baboy"),
but every search_query must stay a generic English USDA-style ingredient (e.g. sinigang na baboy → "pork belly, cooked",
"tamarind soup broth", "water spinach, cooked", "radish, cooked", "tomato, cooked"; adobo → "chicken thigh, braised"
plus soy sauce, vinegar and cooking oil). Typical portions: 1 cup cooked rice ≈ 160 g, "1 extra rice" = another cup,
garlic fried rice (sinangag) ≈ 180 g per cup, 1 pandesal ≈ 30 g, 1 longganisa link ≈ 40 g. Rice is usually served
on the side — list it as its own item. Sauces and broths with coconut milk (gata) or pork fat are calorie-dense: include them.`,
};

export const REGION_LABEL_PROMPT: Record<FoodRegion, string> = {
  PH: `Labels may come from the Philippines: the panel may be titled "Nutrition Facts" or "Nutrition Information",
list values per serving ("per serving", "bawat serving") and/or per 100 g, use "Energy" for calories, and include
Filipino words (e.g. "Sukat ng paghahain" = serving size, "Taba" = fat, "Asukal" = sugar, "Asin"/"Sodyum" = sodium).`,
};
