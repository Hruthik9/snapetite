import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sent: { endpoints: string[]; payload: { title: string; url?: string } }[] = [];
vi.mock("./push", () => ({
  sendPush: vi.fn(async (subs: { endpoint: string }[], payload: { title: string; url?: string }) => {
    sent.push({ endpoints: subs.map((s) => s.endpoint), payload });
    return { sent: subs.filter((s) => !s.endpoint.includes("gone")).length, gone: subs.filter((s) => s.endpoint.includes("gone")).map((s) => s.endpoint), failed: 0 };
  }),
}));
const { runDueReminders, loggedTerm } = await import("./services/reminders");
const { pickTip } = await import("@/lib/tips");

type Row = Record<string, unknown>;
function fakeAdmin(tables: Record<string, Row[]>) {
  const deleted: string[] = [];
  const builder = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let patch: Row | null = null;
    let del = false;
    const q = {
      select: () => q,
      limit: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
      or: (expr: string) => {
        const date = expr.split("neq.")[1];
        rows = rows.filter((r) => r.last_sent_on == null || r.last_sent_on !== date);
        return q;
      },
      update: (p: Row) => ((patch = p), q),
      delete: () => ((del = true), q),
      then: (resolve: (v: { data: Row[]; error: null }) => void) => {
        if (patch) for (const r of rows) Object.assign(r, patch);
        if (del) for (const r of rows) deleted.push(r.endpoint as string);
        resolve({ data: rows, error: null });
      },
    };
    return q;
  };
  return { client: { from: builder } as unknown as SupabaseClient, deleted };
}

const NOW = new Date("2026-11-11T15:05:00Z"); // 09:05 in Chicago, Wednesday
const rem = (id: string, user: string, extra: Row = {}): Row => ({ id, user_id: user, title: id, body: null, time_of_day: "09:00", days: [0, 1, 2, 3, 4, 5, 6], timezone: "America/Chicago", food_term: null, skip_if_logged: true, enabled: true, last_sent_on: null, ...extra });

describe("runDueReminders", () => {
  beforeEach(() => (sent.length = 0));
  it("sends due reminders once, skips already-logged creatine, cleans up dead devices", async () => {
    const tables = {
      reminders: [
        rem("creatine", "u1", { food_term: "creatine" }),
        rem("lunch", "u1", { time_of_day: "13:30" }), // not due
        rem("shake", "u2", { food_term: "whey protein" }),
        rem("water", "u2", { food_term: "water" }),
        rem("nodevice", "u3"),
      ],
      push_subscriptions: [
        { user_id: "u1", endpoint: "https://push/u1", p256dh: "k", auth: "a" },
        { user_id: "u2", endpoint: "https://push/u2", p256dh: "k", auth: "a" },
        { user_id: "u2", endpoint: "https://push/u2-gone", p256dh: "k", auth: "a" },
      ],
      food_logs: [{ user_id: "u2", log_date: "2026-11-11", display_name: "Gold Standard 100% Whey" }],
    };
    const { client, deleted } = fakeAdmin(tables);
    const stats = await runDueReminders(client, NOW);
    expect(stats).toMatchObject({ due: 4, skipped: 1, noDevice: 1, gone: 1 });
    expect(sent.map((s) => s.payload.title).sort()).toEqual(["creatine", "water"]);
    expect(sent.find((s) => s.payload.title === "creatine")!.payload.url).toBe("/quick-log?term=creatine&r=creatine");
    expect(deleted).toContain("https://push/u2-gone");
    expect(tables.reminders.find((r) => r.id === "creatine")!.last_sent_on).toBe("2026-11-11");
    // second run in the same window sends nothing
    sent.length = 0;
    const again = await runDueReminders(client, new Date("2026-11-11T15:10:00Z"));
    expect(again.due).toBe(0);
    expect(sent).toHaveLength(0);
  });
  it("sends a rotating daily tip instead of fixed text for daily_tip reminders", async () => {
    const tables = {
      reminders: [rem("tip", "u1", { kind: "daily_tip", title: "Daily motivation", time_of_day: "08:30" })],
      push_subscriptions: [{ user_id: "u1", endpoint: "https://push/u1", p256dh: "k", auth: "a" }],
      food_logs: [],
    };
    const { client } = fakeAdmin(tables);
    const stats = await runDueReminders(client, NOW);
    expect(stats.sent).toBe(1);
    const p = sent[0].payload as { title: string; body?: string; url?: string };
    const tip = pickTip("2026-11-11", "u1");
    expect(p.title).toBe(tip.title);
    expect(p.body).toBe(tip.text);
    expect(p.url).toBe("/home");
  });
  it("matches logged foods by generic term", () => {
    expect(loggedTerm(["Creatine Monohydrate (Optimum)"], "creatine")).toBe(true);
    expect(loggedTerm(["Chicken rice bowl"], "creatine")).toBe(false);
  });
});
