/**
 * Default foods: decide whether a mentioned food ("2 scoops whey", "glass of milk") should use
 * one of the user's own products. Deliberately strict — a "milk" default must not capture
 * "almond milk" or "milk chocolate" — so extra words are only allowed if they are neutral
 * modifiers (whole, skim, cooked, scoop, glass…).
 */

/** Phrases that mean the same food → one canonical term. */
const SYNONYMS: [RegExp, string][] = [
  [/\b(whey( protein)?( powder| isolate| concentrate)?|protein powder|protein shake|protein scoop)\b/g, "whey protein"],
  [/\b(oatmeal|porridge oats?|rolled oats?|old fashioned oats?|quick oats?|steel cut oats?|oat flakes?)\b/g, "oat"],
  [/\b(pb)\b/g, "peanut butter"],
  [/\b(curd|dahi)\b/g, "yogurt"],
  [/\byoghurt\b/g, "yogurt"],
  [/\b(sweet potatoe?s?)\b/g, "sweet potato"],
  [/\b(chapatis?|chapattis?|phulkas?)\b/g, "roti"],
];

/** Words that describe amount/prep/fat level but not a different food. */
const NEUTRAL = new Set(
  (
    "a an the of with my some cup cups glass glasses scoop scoops serving servings bowl bowls slice slices piece pieces " +
    "tbsp tsp tablespoon teaspoon ml g gram grams oz ounce large medium small mini jumbo half " +
    "whole skim skimmed low fat nonfat non reduced full cream lite light 1 2 3 1% 2% 3.25% percent " +
    "plain fresh raw cooked boiled steamed baked grilled roasted fried scrambled poached hard soft " +
    "unsweetened sweetened organic regular original classic cold hot warm iced dry instant quick " +
    "powder isolate concentrate vanilla chocolate unflavored flavored shake mixed"
  ).split(" "),
);

function singular(w: string) {
  if (w.length > 3 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("oes")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function normalizeFoodText(s: string): string {
  let t = s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  t = t.replace(/[^a-z0-9%. ]+/g, " ").replace(/\s+/g, " ").trim();
  for (const [re, canon] of SYNONYMS) t = t.replace(re, canon);
  return t
    .split(" ")
    .filter(Boolean)
    .map(singular)
    .join(" ");
}

/** Storage key for a user-entered default term. */
export function defaultTermKey(term: string): string {
  return normalizeFoodText(term).slice(0, 60);
}

export interface FoodDefault {
  termKey: string;
  productId: string;
}

/** Does `text` refer to the food named by `termKey`? */
export function mentionsTerm(text: string, termKey: string): boolean {
  const words = normalizeFoodText(text).split(" ").filter(Boolean);
  const term = termKey.split(" ").filter(Boolean);
  if (!term.length || !words.length) return false;
  // find the term as a contiguous phrase
  for (let i = 0; i + term.length <= words.length; i++) {
    if (term.every((t, j) => words[i + j] === t)) {
      const rest = [...words.slice(0, i), ...words.slice(i + term.length)];
      // "whey protein" inside "chocolate whey protein shake" is fine; "milk" inside "almond milk" is not
      return rest.every((w) => NEUTRAL.has(w) || /^\d+(\.\d+)?%?$/.test(w));
    }
  }
  return false;
}

/** Best default for any of the given descriptions (longest, most specific term wins). */
export function matchDefault(texts: (string | null | undefined)[], defaults: FoodDefault[]): FoodDefault | null {
  const sorted = [...defaults].sort((a, b) => b.termKey.split(" ").length - a.termKey.split(" ").length || b.termKey.length - a.termKey.length);
  for (const d of sorted) if (texts.some((t) => t && mentionsTerm(t, d.termKey))) return d;
  return null;
}

/** Common generic names, offered as one-tap suggestions on a product's page. */
const COMMON_TERMS = [
  "whey protein", "milk", "oat", "egg", "bread", "rice", "peanut butter", "yogurt", "banana", "butter",
  "cheese", "chicken breast", "coffee", "honey", "almond", "granola", "cereal", "pasta", "tortilla", "roti",
  "creatine", "olive oil", "orange juice", "tofu", "paneer", "ghee", "hummus", "avocado", "apple", "sweet potato",
];

export function suggestDefaultTerms(productName: string, existing: string[] = []): string[] {
  const n = normalizeFoodText(productName);
  const words = new Set(n.split(" "));
  const have = new Set(existing);
  return COMMON_TERMS.map(defaultTermKey)
    .filter((t) => !have.has(t) && t.split(" ").every((w) => words.has(w)))
    .slice(0, 4);
}

/**
 * Words that turn a food into a different one when they sit next to it
 * ("almond milk" ≠ milk, "peanut butter" ≠ butter, "protein bar" ≠ whey protein).
 */
const VARIANT_WORDS = new Set(
  (
    "almond oat soy soya coconut rice cashew hemp pea goat camel condensed evaporated powdered chocolate " +
    "peanut cocoa bar cookie cake candy ice pie muffin cracker chip crisp bread butter jam syrup sauce " +
    "drink juice milk flour oil paste spread ball bite cluster granola cereal pudding yogurt smoothie"
  ).split(" "),
);

export interface LibraryFood {
  id: string;
  name: string;
  useCount?: number;
}

/**
 * Pick one of the user's own foods for a generic mention ("pecans" → "Kirkland Pecan Halves"),
 * without the user saying the brand. Every food word the user said must appear in the product
 * name, and the product name must not contain a variant word the user didn't say. Ties go to
 * the food logged most often, then the shortest name.
 */
export function matchLibrary(texts: (string | null | undefined)[], foods: LibraryFood[]): LibraryFood | null {
  let best: { f: LibraryFood; score: number } | null = null;
  for (const raw of texts) {
    if (!raw) continue;
    const said = normalizeFoodText(raw).split(" ").filter((w) => w && !NEUTRAL.has(w) && !/^\d/.test(w));
    if (!said.length || said.length > 4) continue;
    const saidSet = new Set(said);
    for (const f of foods) {
      const name = new Set(normalizeFoodText(f.name).split(" "));
      if (!said.every((w) => name.has(w))) continue;
      if ([...name].some((w) => VARIANT_WORDS.has(w) && !saidSet.has(w))) continue;
      const score = (f.useCount ?? 0) * 1000 - name.size;
      if (!best || score > best.score) best = { f, score };
    }
    if (best) return best.f; // first description that matches wins (item name before search query)
  }
  return null;
}
