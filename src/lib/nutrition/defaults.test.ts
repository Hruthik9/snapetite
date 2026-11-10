import { describe, expect, it } from "vitest";
import { defaultTermKey, matchDefault, mentionsTerm, normalizeFoodText, suggestDefaultTerms } from "./defaults";

describe("default food matching", () => {
  const whey = { termKey: defaultTermKey("Whey protein"), productId: "whey" };
  const milk = { termKey: defaultTermKey("milk"), productId: "milk" };
  const oats = { termKey: defaultTermKey("oats"), productId: "oats" };
  const almondMilk = { termKey: defaultTermKey("almond milk"), productId: "almond" };

  it("normalizes synonyms and plurals", () => {
    expect(normalizeFoodText("2 Scoops of Whey Isolate")).toBe("2 scoop of whey protein");
    expect(normalizeFoodText("Rolled oats")).toBe("oat");
    expect(defaultTermKey("Oatmeal")).toBe("oat");
    expect(defaultTermKey("Eggs")).toBe("egg");
  });
  it("matches the food with neutral modifiers", () => {
    expect(mentionsTerm("Protein powder", whey.termKey)).toBe(true);
    expect(mentionsTerm("chocolate whey protein shake", whey.termKey)).toBe(true);
    expect(mentionsTerm("Whole milk", milk.termKey)).toBe(true);
    expect(mentionsTerm("milk, reduced fat, 2% milkfat", milk.termKey)).toBe(false); // USDA-style query has 'milkfat'
    expect(mentionsTerm("1 cup skim milk", milk.termKey)).toBe(true);
    expect(mentionsTerm("Oatmeal, cooked", oats.termKey)).toBe(true);
  });
  it("never captures a different food", () => {
    expect(mentionsTerm("Almond milk", milk.termKey)).toBe(false);
    expect(mentionsTerm("Milk chocolate bar", milk.termKey)).toBe(false);
    expect(mentionsTerm("Oat milk", oats.termKey)).toBe(false);
    expect(mentionsTerm("Whey protein bar", whey.termKey)).toBe(false);
  });
  it("prefers the most specific default and checks every description", () => {
    expect(matchDefault(["Almond milk"], [milk, almondMilk])?.productId).toBe("almond");
    expect(matchDefault(["Glass of milk"], [milk, almondMilk])?.productId).toBe("milk");
    expect(matchDefault(["Shake", "whey protein"], [whey])?.productId).toBe("whey");
    expect(matchDefault(["Banana"], [whey, milk])).toBeNull();
  });
  it("suggests generic terms contained in a product name", () => {
    expect(suggestDefaultTerms("Optimum Nutrition Gold Standard 100% Whey")).toEqual(["whey protein"]);
    expect(suggestDefaultTerms("Organic Whole Milk", ["milk"])).toEqual([]);
    expect(suggestDefaultTerms("Quaker Old Fashioned Oats")).toEqual(["oat"]);
  });
});

import { matchLibrary } from "./defaults";
describe("library matching (no brand needed)", () => {
  const foods = [
    { id: "pecan", name: "Kirkland Signature Pecan Halves", useCount: 3 },
    { id: "whey1", name: "Optimum Nutrition Gold Standard 100% Whey", useCount: 12 },
    { id: "whey2", name: "MyProtein Impact Whey Isolate", useCount: 2 },
    { id: "milk", name: "Fairlife 2% Milk", useCount: 5 },
    { id: "almondmilk", name: "Silk Unsweetened Almond Milk", useCount: 9 },
    { id: "pb", name: "Jif Creamy Peanut Butter", useCount: 4 },
    { id: "bar", name: "Quest Protein Bar Cookies & Cream", useCount: 7 },
  ];
  it("finds your product from a generic word", () => {
    expect(matchLibrary(["Pecans"], foods)?.id).toBe("pecan");
    expect(matchLibrary(["chopped pecans", "pecans raw"], foods)?.id).toBe("pecan");
    expect(matchLibrary(["whey protein"], foods)?.id).toBe("whey1"); // most used of the two
    expect(matchLibrary(["1 scoop protein powder"], foods)?.id).toBe("whey1");
    expect(matchLibrary(["Milk"], foods)?.id).toBe("milk"); // not the almond milk
    expect(matchLibrary(["almond milk"], foods)?.id).toBe("almondmilk");
    expect(matchLibrary(["peanut butter"], foods)?.id).toBe("pb");
  });
  it("does not grab a different food", () => {
    expect(matchLibrary(["butter"], foods)).toBeNull(); // only peanut butter saved
    expect(matchLibrary(["walnuts"], foods)).toBeNull();
    expect(matchLibrary(["cookies"], foods)).toBeNull(); // the protein bar has 'bar'
  });
});
