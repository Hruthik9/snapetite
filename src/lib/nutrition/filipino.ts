/**
 * Filipino food words → generic English (USDA-style) search terms.
 *
 * USDA and most databases index foods in English, so "kangkong" or "bangus" find nothing. When a
 * query contains one of these words we also search the English term and show those records, so the
 * numbers still come from a real database entry — never from this file. Dishes (adobo, sinigang…)
 * aren't single database foods; for those the app offers "Describe with AI", which breaks the dish
 * into ingredients and looks each one up.
 */

export const FILIPINO_TERMS: Record<string, string> = {
  // staples
  kanin: "rice, white, cooked",
  sinangag: "fried rice",
  "garlic rice": "fried rice",
  lugaw: "rice porridge",
  arroz: "rice, white, cooked",
  pandesal: "bread, roll, white",
  "pan de sal": "bread, roll, white",
  ensaymada: "sweet roll",
  monay: "bread, roll, white",
  bihon: "rice noodles, cooked",
  sotanghon: "mung bean noodles, cooked",
  "canton noodles": "noodles, egg, cooked",
  miki: "noodles, egg, cooked",
  mais: "corn, sweet, yellow, cooked",
  // vegetables
  kangkong: "water spinach, cooked",
  ampalaya: "bitter melon, cooked",
  malunggay: "moringa leaves",
  sitaw: "yardlong beans, cooked",
  talong: "eggplant, cooked",
  sayote: "chayote, cooked",
  pechay: "bok choy, cooked",
  petsay: "bok choy, cooked",
  repolyo: "cabbage, cooked",
  kalabasa: "squash, winter, cooked",
  okra: "okra, cooked",
  labanos: "radish, raw",
  gabi: "taro, cooked",
  kamote: "sweet potato, cooked",
  "kamoteng kahoy": "cassava, raw",
  ube: "yam, purple",
  sibuyas: "onion, raw",
  bawang: "garlic, raw",
  luya: "ginger root, raw",
  kamatis: "tomato, red, raw",
  togue: "mung bean sprouts, raw",
  toge: "mung bean sprouts, raw",
  "dahon ng sili": "chili pepper leaves",
  sili: "hot chili pepper, raw",
  langka: "jackfruit, raw",
  "puso ng saging": "banana blossom",
  // fruit
  mangga: "mango, raw",
  saging: "banana, raw",
  saba: "plantain, cooked",
  lakatan: "banana, raw",
  calamansi: "calamondin juice",
  kalamansi: "calamondin juice",
  buko: "coconut meat, raw",
  "buko juice": "coconut water",
  niyog: "coconut meat, raw",
  "gata": "coconut milk",
  "gata ng niyog": "coconut milk",
  pakwan: "watermelon, raw",
  pinya: "pineapple, raw",
  papaya: "papaya, raw",
  bayabas: "guava, raw",
  atis: "sugar apple",
  chico: "sapodilla, raw",
  rambutan: "rambutan",
  lanzones: "langsat",
  dalandan: "orange, raw",
  suha: "pummelo, raw",
  // protein
  itlog: "egg, whole, cooked",
  "itlog na maalat": "salted duck egg",
  balut: "duck egg, cooked",
  manok: "chicken, cooked",
  baboy: "pork, cooked",
  liempo: "pork belly, cooked",
  "lechon kawali": "pork belly, fried",
  baka: "beef, cooked",
  bangus: "milkfish, cooked",
  tilapya: "tilapia, cooked",
  tilapia: "tilapia, cooked",
  galunggong: "mackerel, cooked",
  dilis: "anchovy, dried",
  tuyo: "herring, dried salted",
  daing: "fish, dried salted",
  hipon: "shrimp, cooked",
  pusit: "squid, cooked",
  tahong: "mussels, cooked",
  alimango: "crab, cooked",
  tokwa: "tofu, firm",
  taho: "tofu, soft, with syrup",
  monggo: "mung beans, cooked",
  munggo: "mung beans, cooked",
  mani: "peanuts, roasted",
  longganisa: "pork sausage, cooked",
  longanisa: "pork sausage, cooked",
  tocino: "pork, cured, sweetened, cooked",
  tapa: "beef, cured, dried",
  chicharon: "pork rinds",
  chicharron: "pork rinds",
  "corned beef": "corned beef, canned",
  // condiments & drinks
  patis: "fish sauce",
  toyo: "soy sauce",
  suka: "vinegar",
  bagoong: "shrimp paste",
  asukal: "sugar, granulated",
  "asukal na pula": "sugar, brown",
  gatas: "milk, whole",
  kape: "coffee, brewed",
  "3 in 1 coffee": "coffee mix, instant, with sugar and creamer",
  "3-in-1 coffee": "coffee mix, instant, with sugar and creamer",
  salabat: "ginger tea",
  sago: "tapioca pearls, cooked",
  "gulaman": "gelatin dessert",
};

/** Dish names that are best handled by "Describe with AI" (they're recipes, not single foods). */
export const FILIPINO_DISHES = [
  "adobo", "sinigang", "tinola", "nilaga", "bulalo", "kare-kare", "kare kare", "sisig", "lechon", "pancit", "palabok",
  "lumpia", "lumpiang", "menudo", "afritada", "mechado", "caldereta", "kaldereta", "dinuguan", "pinakbet", "laing",
  "ginataang", "bicol express", "bistek", "inihaw", "inasal", "arroz caldo", "goto", "champorado", "tapsilog",
  "longsilog", "tosilog", "silog", "batchoy", "sopas", "halo-halo", "halo halo", "leche flan", "bibingka", "puto",
  "kutsinta", "suman", "biko", "turon", "maja blanca", "ensaladang", "paksiw", "escabeche", "embutido", "chopsuey",
  "giniling", "torta", "tortang", "okoy", "ukoy", "kwek kwek", "fishball", "isaw", "betamax", "ginisang",
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const KEYS = Object.keys(FILIPINO_TERMS).sort((a, b) => b.length - a.length); // longest first: "buko juice" before "buko"

function hasWord(haystack: string, word: string): boolean {
  return new RegExp(`(^|\\s)${word.replace(/[-]/g, "[- ]?")}(\\s|$)`).test(haystack);
}

/**
 * English search term for a query that uses a Filipino food word, or null.
 * "kangkong" → "water spinach, cooked"; "adobong kangkong" → "water spinach, cooked" (ingredient level).
 */
export function translateFilipino(query: string): string | null {
  const q = norm(query);
  if (!q) return null;
  for (const k of KEYS) if (hasWord(q, norm(k))) return FILIPINO_TERMS[k];
  return null;
}

/** Does the query name a Filipino dish (a recipe rather than a single food)? */
export function isFilipinoDish(query: string): boolean {
  const q = norm(query);
  return FILIPINO_DISHES.some((d) => q.includes(norm(d)));
}
