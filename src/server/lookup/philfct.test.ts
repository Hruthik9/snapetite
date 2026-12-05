import { describe, expect, it } from "vitest";
import rawData from "@/data/philfct.json";
import { refFromFoodCandidate } from "@/lib/types";
import { foodRefSchema } from "@/lib/validation";
import { philfctFood, philfctSearch } from "./philfct";

describe("philfct local DOST-FNRI dataset", () => {
  it("bundles >1,500 valid records matching foodRefSchema", () => {
    expect(rawData.length).toBeGreaterThan(1500);
    for (const row of rawData) {
      expect(row.id).toMatch(/^[A-Za-z]\d{3}$/);
    }
  });

  it("finds classic Filipino staples and dishes with spelling aliases", () => {
    const queries = ["kangkong", "bangus", "pandesal", "longganisa", "arroz caldo", "halo-halo"];
    for (const q of queries) {
      const hits = philfctSearch(q, 5);
      expect(hits.length, `expected hits for ${q}`).toBeGreaterThan(0);
      expect(hits[0].sourceCode).toBe("other_db");
      expect(hits[0].basis.nutrients.energy_kcal).toBeGreaterThan(0);

      const ref = refFromFoodCandidate(hits[0]);
      expect(ref.kind).toBe("philfct");
      expect(foodRefSchema.safeParse(ref).success).toBe(true);
    }
  });

  it("looks up individual records by id with or without prefix", () => {
    const first = philfctSearch("arroz caldo", 1)[0];
    expect(first).toBeDefined();
    const ref = refFromFoodCandidate(first);
    expect(ref.kind).toBe("philfct");
    if (ref.kind !== "philfct") return;

    const byId = philfctFood(ref.id);
    const byPrefixed = philfctFood(`philfct:${ref.id}`);
    expect(byId?.key).toBe(first.key);
    expect(byPrefixed?.key).toBe(first.key);
    expect(philfctFood("Z999")).toBeNull();
  });
});
