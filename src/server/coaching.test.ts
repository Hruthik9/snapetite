import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { daily, range } from "./services/analytics";
import { clientDay, isCoachAccount, requireCoach } from "./services/coaching";
import { getEntries } from "./services/diary";

/**
 * Coach views read with the service-role client, which bypasses RLS. These tests pin down that every
 * table those reads touch is filtered by the client's user_id.
 */
function recorder() {
  const calls: { table: string; filters: [string, unknown][] }[] = [];
  const from = (table: string) => {
    const rec = { table, filters: [] as [string, unknown][] };
    calls.push(rec);
    const q: Record<string, unknown> = {};
    for (const m of ["select", "gte", "lte", "order", "limit", "in", "is"]) q[m] = () => q;
    q.eq = (c: string, v: unknown) => (rec.filters.push([c, v]), q);
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.then = (resolve: (v: { data: unknown[]; error: null }) => void) => resolve({ data: [], error: null });
    return q;
  };
  const storage = { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) };
  return { client: { from, storage } as unknown as SupabaseClient, calls };
}

describe("coach reads are scoped to one user", () => {
  it("daily() filters every table by user_id when an owner is given", async () => {
    const { client, calls } = recorder();
    await daily(client, "2026-12-02", "client-1");
    expect(calls.map((c) => c.table).sort()).toEqual(["activity_logs", "food_logs", "nutrition_goals", "user_preferences", "water_logs"]);
    for (const c of calls) expect(c.filters).toContainEqual(["user_id", "client-1"]);
  });

  it("range() filters every table by user_id when an owner is given", async () => {
    const { client, calls } = recorder();
    await range(client, "2026-11-26", "2026-12-02", "client-1");
    expect(calls).toHaveLength(3);
    for (const c of calls) expect(c.filters).toContainEqual(["user_id", "client-1"]);
  });

  it("owner reads are unchanged (RLS scopes them)", async () => {
    const { client, calls } = recorder();
    await getEntries(client, "2026-12-02", "2026-12-02");
    expect(calls[0].filters.find(([c]) => c === "user_id")).toBeUndefined();
  });

  it("clientDay() scopes every read (including weight & profile) to the one client", async () => {
    const { client, calls } = recorder();
    await clientDay(client, "client-1", "2026-12-02");
    expect(calls.length).toBeGreaterThanOrEqual(8);
    for (const c of calls) {
      const scoped = c.filters.some(([col, val]) => (col === "user_id" || col === "id") && val === "client-1");
      expect(scoped, `${c.table} was not scoped to client-1`).toBe(true);
    }
  });
});

describe("coach role gating", () => {
  const clientWithCoachFlag = (isCoach: boolean | null) =>
    ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: isCoach === null ? null : { is_coach: isCoach }, error: null }),
          }),
        }),
      }),
    }) as unknown as SupabaseClient;

  it("allows hruthik.mani23@gmail.com automatically", async () => {
    await expect(isCoachAccount(clientWithCoachFlag(false), { id: "u1", email: "hruthik.mani23@gmail.com" })).resolves.toBe(true);
    await expect(requireCoach(clientWithCoachFlag(false), { id: "u1", email: "Hruthik.Mani23@gmail.com" })).resolves.toBeUndefined();
  });

  it("blocks regular users unless is_coach is true", async () => {
    await expect(isCoachAccount(clientWithCoachFlag(false), { id: "u2", email: "user@example.com" })).resolves.toBe(false);
    await expect(requireCoach(clientWithCoachFlag(false), { id: "u2", email: "user@example.com" })).rejects.toMatchObject({ status: 403, code: "coach_required" });
    await expect(isCoachAccount(clientWithCoachFlag(true), { id: "u2", email: "user@example.com" })).resolves.toBe(true);
  });
});
