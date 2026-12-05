import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FoodCandidate } from "@/lib/types";

const usdaCalls: string[] = [];
const offCalls: { q: string; country: string | null | undefined }[] = [];
const cand = (key: string, name: string): FoodCandidate =>
  ({ key, origin: "external", name, brand: null, basis: { servingSize: 100, servingUnit: "g", nutrients: { energy_kcal: 20 } }, verification: "database", completeness: 1 }) as unknown as FoodCandidate;

vi.mock("./lookup/usda", () => ({
  usdaSearch: vi.fn(async (q: string) => { usdaCalls.push(q); return [cand(`usda:${q}`, q)]; }),
  usdaByBarcode: vi.fn(async () => null),
}));
vi.mock("./lookup/openfoodfacts", () => ({
  offSearch: vi.fn(async (q: string, _n: number, country?: string | null) => {
    offCalls.push({ q, country });
    return [cand(country ? "off:4800016644290" : "off:global", country ? "Lucky Me! Pancit Canton" : "Global noodles")];
  }),
  offByBarcode: vi.fn(async () => null),
}));
const { searchFoods } = await import("./services/nutrition-lookup");

function fakeSupabase(timezone: string) {
  const q = (data: unknown) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "is", "ilike", "limit", "order", "eq", "in"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data, error: null });
    b.then = (r: (v: unknown) => void) => r({ data: [], error: null });
    return b;
  };
  return {
    rpc: async () => ({ data: [], error: null }),
    from: (t: string) => q(t === "user_profiles" ? { timezone } : null),
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
  } as unknown as SupabaseClient;
}

describe("regional search", () => {
  beforeEach(() => { usdaCalls.length = 0; offCalls.length = 0; });

  it("searches Philippine products first for users in Manila", async () => {
    const r = await searchFoods(fakeSupabase("Asia/Manila"), "pancit canton");
    expect(offCalls).toContainEqual({ q: "pancit canton", country: "philippines" });
    const keys = r.external.map((c) => c.key);
    expect(keys.indexOf("off:4800016644290")).toBeLessThan(keys.indexOf("usda:pancit canton"));
  });

  it("doesn't add a country filter elsewhere", async () => {
    await searchFoods(fakeSupabase("America/Chicago"), "pancit canton");
    expect(offCalls.every((c) => !c.country)).toBe(true);
  });

  it("also searches USDA by the English name of a Filipino ingredient", async () => {
    const r = await searchFoods(fakeSupabase("America/Chicago"), "kangkong");
    expect(usdaCalls).toContain("water spinach, cooked");
    expect(r.external[0].key).toBe("usda:water spinach, cooked");
  });
});
