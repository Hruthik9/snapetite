import { describe, expect, it } from "vitest";
import { FILIPINO_TERMS, isFilipinoDish, translateFilipino } from "./filipino";
import { REGION_PROMPT, regionFromTimezone } from "./region";

describe("Filipino food words", () => {
  it("translates ingredient words to English search terms", () => {
    expect(translateFilipino("kangkong")).toBe("water spinach, cooked");
    expect(translateFilipino("Ampalaya")).toBe("bitter melon, cooked");
    expect(translateFilipino("adobong kangkong")).toBe("water spinach, cooked");
    expect(translateFilipino("fried bangus")).toBe("milkfish, cooked");
    expect(translateFilipino("calamansi juice")).toBe("calamondin juice");
  });

  it("prefers the longest phrase", () => {
    expect(translateFilipino("buko juice")).toBe("coconut water");
    expect(translateFilipino("buko")).toBe("coconut meat, raw");
    expect(translateFilipino("itlog na maalat")).toBe("salted duck egg");
  });

  it("matches whole words only", () => {
    expect(translateFilipino("chicken breast")).toBeNull();
    expect(translateFilipino("mani")).toBe("peanuts, roasted");
    expect(translateFilipino("manila mango")).toBeNull(); // not "mani"
    expect(translateFilipino("")).toBeNull();
  });

  it("recognizes dishes that need AI breakdown", () => {
    expect(isFilipinoDish("chicken adobo")).toBe(true);
    expect(isFilipinoDish("Sinigang na baboy")).toBe(true);
    expect(isFilipinoDish("kare kare")).toBe(true);
    expect(isFilipinoDish("tapsilog")).toBe(true);
    expect(isFilipinoDish("greek yogurt")).toBe(false);
  });

  it("every term maps to a non-empty English query", () => {
    for (const [k, v] of Object.entries(FILIPINO_TERMS)) {
      expect(k.trim()).toBe(k);
      expect(v.length).toBeGreaterThan(2);
    }
  });
});

describe("food region", () => {
  it("comes from the phone's time zone", () => {
    expect(regionFromTimezone("Asia/Manila")).toBe("PH");
    expect(regionFromTimezone("America/Chicago")).toBeNull();
    expect(regionFromTimezone(null)).toBeNull();
  });

  it("the Philippines prompt keeps search queries generic and never asks for nutrient values", () => {
    expect(REGION_PROMPT.PH).toMatch(/generic English USDA-style/);
    expect(REGION_PROMPT.PH).not.toMatch(/\bkcal\b|calories per/i);
  });
});
