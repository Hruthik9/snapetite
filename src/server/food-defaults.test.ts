import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { myFoodMatcher } from "./services/food-defaults";

function fakeSupabase(defaults: { term_key: string; product_id: string }[] | null, library: { product_id: string; name: string; use_count: number }[]) {
  return {
    from: () => ({ select: async () => (defaults === null ? { data: null, error: { code: "42P01", message: "missing table" } } : { data: defaults, error: null }) }),
    rpc: async () => ({ data: library, error: null }),
  } as unknown as SupabaseClient;
}
const lib = [
  { product_id: "on", name: "Optimum Nutrition Gold Standard 100% Whey", use_count: 2 },
  { product_id: "mp", name: "MyProtein Impact Whey", use_count: 9 },
  { product_id: "pecan", name: "Kirkland Pecan Halves", use_count: 1 },
];

describe("myFoodMatcher", () => {
  it("explicit default beats the most-used library match", async () => {
    const m = await myFoodMatcher(fakeSupabase([{ term_key: "whey protein", product_id: "on" }], lib));
    expect(m(["Protein powder", "whey protein isolate"])).toEqual({ productId: "on", via: "default", term: "whey protein" });
  });
  it("without a default, uses the library (no brand needed); else null", async () => {
    const m = await myFoodMatcher(fakeSupabase([], lib));
    expect(m(["whey protein"])).toEqual({ productId: "mp", via: "library" });
    expect(m(["Pecans", "pecans raw"])).toEqual({ productId: "pecan", via: "library" });
    expect(m(["Walnuts"])).toBeNull();
  });
  it("ignores defaults for deleted foods and works before the migration", async () => {
    const stale = await myFoodMatcher(fakeSupabase([{ term_key: "pecan", product_id: "gone" }], lib));
    expect(stale(["pecans"])).toEqual({ productId: "pecan", via: "library" });
    const pre = await myFoodMatcher(fakeSupabase(null, lib));
    expect(pre(["pecans"])?.productId).toBe("pecan");
  });
});
