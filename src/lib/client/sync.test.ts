import "fake-indexeddb/auto";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { logEntry, syncNow } from "./sync";
import { queued, db } from "./offline-db";
import type { FoodCandidate } from "@/lib/types";
import { emptyNutrients } from "@/lib/nutrition/nutrients";

const yogurt: FoodCandidate = {
  key: "p:1",
  origin: "personal",
  productId: "11111111-1111-4111-8111-111111111111",
  version: 2,
  sourceCode: "user_verified",
  name: "Protein Yogurt",
  verification: "verified",
  completeness: 1,
  basis: { servingSize: 170, servingUnit: "g", servingSizeG: 170, nutrients: { ...emptyNutrients(), energy_kcal: 130, protein_g: 17, carbs_g: 9, fat_g: 3 } },
};

/** Fake server that de-duplicates by clientId exactly like the log_food RPC. */
function fakeServer() {
  const stored = new Map<string, unknown>();
  let online = true;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError("Failed to fetch");
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url === "/api/diary/log") {
      const dup = stored.has(body.clientId);
      stored.set(body.clientId, body);
      return new Response(JSON.stringify({ id: "srv", duplicate: dup }), { status: 201 });
    }
    if (url === "/api/sync") {
      const results = body.ops.map((o: { payload: { clientId: string } }) => {
        const dup = stored.has(o.payload.clientId);
        stored.set(o.payload.clientId, o.payload);
        return { clientId: o.payload.clientId, ok: true, duplicate: dup };
      });
      return new Response(JSON.stringify({ results }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
  return { stored, fetchMock, setOnline: (v: boolean) => (online = v) };
}

describe("offline queue (TEST 7)", () => {
  beforeEach(async () => {
    const d = await db();
    await d.clear("queue");
  });

  it("logs immediately when online and leaves nothing queued", async () => {
    const s = fakeServer();
    vi.stubGlobal("fetch", s.fetchMock);
    const r = await logEntry({ date: "2026-11-02", mealType: "breakfast", ref: { kind: "product", productId: yogurt.productId! }, quantity: 85, unit: "g" }, yogurt, yogurt.name);
    expect(r.queued).toBe(false);
    expect(await queued()).toHaveLength(0);
    expect(s.stored.size).toBe(1);
  });

  it("keeps the entry on-device while offline, previews with the engine, then syncs once without duplicates", async () => {
    const s = fakeServer();
    vi.stubGlobal("fetch", s.fetchMock);
    s.setOnline(false);
    const r = await logEntry({ date: "2026-11-02", mealType: "snack", ref: { kind: "product", productId: yogurt.productId! }, quantity: 85, unit: "g" }, yogurt, yogurt.name);
    expect(r.queued).toBe(true);
    const q = await queued();
    expect(q).toHaveLength(1);
    expect(q[0].type === "log" && q[0].preview.nutrients.energy_kcal).toBe(65);
    expect(q[0].type === "log" && q[0].preview.pending).toBe(true);

    // still offline: sync is a no-op and the entry survives
    expect((await syncNow()).remaining).toBe(1);

    s.setOnline(true);
    const rep = await syncNow();
    expect(rep.synced).toBe(1);
    expect(await queued()).toHaveLength(0);
    expect(s.stored.size).toBe(1);

    // a replay of the same op (e.g. app killed after the server stored it) is de-duplicated server-side
    const res = await (await fetch("/api/sync", { method: "POST", body: JSON.stringify({ ops: [{ type: "log", payload: q[0].payload }] }) })).json();
    expect(res.results[0].duplicate).toBe(true);
    expect(s.stored.size).toBe(1);
  });

  it("does not queue permanent validation errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "validation_error", message: "Invalid request" } }), { status: 400 })));
    await expect(logEntry({ date: "2026-11-02", mealType: "lunch", ref: { kind: "product", productId: yogurt.productId! }, quantity: 1, unit: "g" }, yogurt, "x")).rejects.toThrow(/Invalid/);
    expect(await queued()).toHaveLength(0);
  });
});
