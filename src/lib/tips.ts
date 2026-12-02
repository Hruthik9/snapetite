/**
 * Daily motivation push — a rotating mix of encouragement, sugar-craving tactics, workout nudges
 * and food facts. Facts are kept to well-established, general nutrition knowledge and phrased as
 * "can help" rather than cures. Not medical advice.
 */

export type TipCategory = "motivation" | "cravings" | "workout" | "fact";

export interface Tip {
  category: TipCategory;
  text: string;
}

export const TIP_TITLES: Record<TipCategory, string> = {
  motivation: "Daily motivation",
  cravings: "Beat the sugar craving",
  workout: "Move today",
  fact: "Food fact",
};

export const TIPS: Tip[] = [
  // ---------------------------------------------------------------- motivation
  { category: "motivation", text: "Progress, not perfection. One good meal is a win worth counting." },
  { category: "motivation", text: "You don't need a perfect day. You need a logged day." },
  { category: "motivation", text: "Small choices, repeated daily, become the results people ask you about." },
  { category: "motivation", text: "Missed yesterday? Today is a clean page. Log your first meal and keep going." },
  { category: "motivation", text: "Discipline is remembering what you want most, not what you want now." },
  { category: "motivation", text: "The scale is one number. Energy, sleep and strength count too." },
  { category: "motivation", text: "Consistency beats intensity. Show up again today." },
  { category: "motivation", text: "Your future self is built by what you do this afternoon." },
  { category: "motivation", text: "A plan you can repeat beats a plan you can only survive." },
  { category: "motivation", text: "Treat food as fuel and it will treat you as an athlete." },
  { category: "motivation", text: "Every glass of water and every protein-rich meal is a vote for the person you're becoming." },
  { category: "motivation", text: "Be proud of the quiet wins: the snack you skipped, the walk you took." },
  { category: "motivation", text: "Habits first, results second. The results follow." },
  { category: "motivation", text: "Don't wait for motivation. Start, and it shows up." },
  { category: "motivation", text: "You've done hard things before. This is one more." },
  { category: "motivation", text: "Eat like you love your body, train like you respect it." },
  { category: "motivation", text: "One week of honest logging teaches you more than a month of guessing." },
  { category: "motivation", text: "A bad meal doesn't ruin a good week. Get back to plan at the next one." },
  { category: "motivation", text: "Slow progress is still progress. Keep stacking days." },
  { category: "motivation", text: "Make the healthy choice the easy choice: prep it, see it, eat it." },

  // ---------------------------------------------------------------- cravings / sugar
  { category: "cravings", text: "Craving sweets? Drink a glass of water and wait 10 minutes. Many cravings fade on their own." },
  { category: "cravings", text: "Added sugar gives a quick spike and a quicker crash, which often brings the next craving. Pair carbs with protein to stay steady." },
  { category: "cravings", text: "Sugary drinks are the easiest sugar to cut. Swap one soda or juice today for sparkling water with lemon." },
  { category: "cravings", text: "Craving dessert after dinner? Try fruit with Greek yogurt or a square of dark chocolate instead of a full portion." },
  { category: "cravings", text: "Sugar cravings are often worse when you're short on sleep. An early night can make tomorrow easier." },
  { category: "cravings", text: "Skipping meals can set up a sugar binge later. A protein-rich snack mid-afternoon helps." },
  { category: "cravings", text: "Out of sight, out of mind: keep sweets off the counter and fruit in plain view." },
  { category: "cravings", text: "The WHO suggests keeping added sugars under 10% of daily calories, and ideally under 5%. Check labels for hidden sugar." },
  { category: "cravings", text: "Sauces, flavored yogurts and granola can hide a lot of sugar. Read the label before it goes in the cart." },
  { category: "cravings", text: "Cinnamon adds sweetness without sugar. Try it on oats, coffee or yogurt." },
  { category: "cravings", text: "Brush your teeth after dinner. It's a simple signal that eating is done for the day." },
  { category: "cravings", text: "Taste buds adapt. Cut sugar gradually and sweet foods start tasting sweeter within a few weeks." },
  { category: "cravings", text: "Bored, stressed or tired? Name the feeling before you reach for a snack." },
  { category: "cravings", text: "Frozen grapes or berries are a cold, sweet snack with fiber included." },
  { category: "cravings", text: "A 10-minute walk can take the edge off a sugar craving." },

  // ---------------------------------------------------------------- workout
  { category: "workout", text: "No time for a full session? 20 minutes still counts. Squats, push-ups and planks, three rounds." },
  { category: "workout", text: "A 10-minute walk after meals can help keep blood sugar steadier." },
  { category: "workout", text: "Strength training two or more days a week helps protect muscle while you lose fat." },
  { category: "workout", text: "Take the stairs today. Small movement adds up across the week." },
  { category: "workout", text: "Rest days are part of training. Recovery is when muscles rebuild." },
  { category: "workout", text: "Aim for about 150 minutes of moderate activity a week. That's around 30 minutes, five days a week." },
  { category: "workout", text: "Warm up for 5 minutes before lifting. Your joints will thank you." },
  { category: "workout", text: "Protein within a few hours after training supports muscle repair. Plan your post-workout meal." },
  { category: "workout", text: "Progressive overload: add a rep or a little weight each week." },
  { category: "workout", text: "Hydrate before you train. Even mild dehydration can make workouts feel harder." },
  { category: "workout", text: "Hit your step goal by taking calls on your feet." },
  { category: "workout", text: "Stretch for 5 minutes before bed. It's an easy way to unwind and stay mobile." },
  { category: "workout", text: "Log your workout today so your calories and progress stay accurate." },
  { category: "workout", text: "Can't get to the gym? Bodyweight lunges, glute bridges and push-ups at home work too." },
  { category: "workout", text: "Sleep 7–9 hours. Muscle growth and fat loss both depend on recovery." },

  // ---------------------------------------------------------------- food facts
  { category: "fact", text: "Avocado is rich in fiber and healthy monounsaturated fats. Adding some to a salad helps you absorb fat-soluble vitamins like A and K." },
  { category: "fact", text: "Fenugreek (methi) seeds are high in soluble fiber, which can slow how quickly sugar is absorbed. A teaspoon soaked overnight is a common way to take them." },
  { category: "fact", text: "Oats contain beta-glucan, a soluble fiber linked to lower LDL cholesterol." },
  { category: "fact", text: "Eggs are an affordable source of complete protein, with about 6 g per large egg." },
  { category: "fact", text: "Lentils and chickpeas pack protein and fiber together, which keeps you full for longer." },
  { category: "fact", text: "Turmeric's curcumin is better absorbed with black pepper, a classic pairing in Indian cooking." },
  { category: "fact", text: "Greek yogurt has roughly twice the protein of regular yogurt, plus probiotics for gut health." },
  { category: "fact", text: "Spinach is rich in iron. Pair it with vitamin C (lemon, tomatoes) to help your body absorb more." },
  { category: "fact", text: "Bananas are a good source of potassium, which supports muscle and nerve function. A handy pre-workout snack." },
  { category: "fact", text: "Almonds provide vitamin E, magnesium and fiber. A small handful (about 23) is roughly 160 kcal." },
  { category: "fact", text: "Chia seeds absorb water and form a gel, adding fiber and omega-3 ALA. Soak them first." },
  { category: "fact", text: "Berries are among the most antioxidant-rich fruits and are relatively low in sugar." },
  { category: "fact", text: "Fatty fish like salmon and sardines provide omega-3 EPA and DHA, important for heart health." },
  { category: "fact", text: "Ginger has long been used to ease nausea and is easy to add to tea or stir-fries." },
  { category: "fact", text: "Curd and buttermilk (chaas) contain live cultures that support gut health." },
  { category: "fact", text: "Sweet potatoes are rich in beta-carotene, which your body turns into vitamin A." },
  { category: "fact", text: "Broccoli provides vitamin C, vitamin K and fiber. Lightly steam it to keep more of the vitamin C." },
  { category: "fact", text: "Green tea contains catechins and a little caffeine. Unsweetened, it's practically calorie-free." },
  { category: "fact", text: "Flaxseeds are best ground; whole seeds often pass through undigested." },
  { category: "fact", text: "Paneer and tofu are versatile vegetarian protein sources. 100 g of firm tofu has around 15 g of protein." },
  { category: "fact", text: "Water-rich foods like cucumber and watermelon help with hydration on hot days." },
  { category: "fact", text: "Most adults need 25–38 g of fiber a day. Fruits, vegetables, whole grains and legumes are the easiest sources." },
  { category: "fact", text: "Dark chocolate with 70%+ cocoa contains flavanols. Keep it to a square or two, since it's calorie-dense." },
  { category: "fact", text: "Amla (Indian gooseberry) is one of the richest natural sources of vitamin C." },
  { category: "fact", text: "Cooking tomatoes makes their lycopene easier for your body to absorb." },
  { category: "fact", text: "Pumpkin seeds are a good source of magnesium and zinc." },
  { category: "fact", text: "Protein is the most filling macronutrient. Including it in every meal can make calorie targets easier to hit." },
  { category: "fact", text: "Thirst is sometimes mistaken for hunger. Have a glass of water before reaching for a snack." },
  { category: "fact", text: "Whole fruit beats juice: the fiber slows sugar absorption and keeps you fuller." },
  { category: "fact", text: "Soaking and sprouting legumes like moong can make them easier to digest." },
];

/** Stable string hash (FNV-1a). */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const ORDER: TipCategory[] = ["motivation", "fact", "cravings", "workout"];

function dayNumber(isoDate: string): number {
  return Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);
}

/**
 * The tip for a user's local date. Categories rotate day by day; within a category each user walks
 * through the list in their own order, so friends don't all get the same tip and nobody sees a repeat
 * until the category is exhausted.
 */
export function pickTip(isoDate: string, seed: string): Tip & { title: string } {
  const day = dayNumber(isoDate);
  const category = ORDER[((day % ORDER.length) + ORDER.length) % ORDER.length];
  const pool = TIPS.filter((t) => t.category === category);
  const round = Math.floor(day / ORDER.length);
  const idx = (hash(seed) + round) % pool.length;
  const tip = pool[idx];
  return { ...tip, title: TIP_TITLES[category] };
}
