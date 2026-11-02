import { z } from "zod";
import { LIMITS, parseQuery, route } from "@/server/http";
import { daily } from "@/server/services/analytics";
import { coach } from "@/server/services/coach";
import { isoDate } from "@/lib/validation";

/** GET /api/analytics/daily?date= — dashboard totals, per-meal breakdown, water, activity and coach. */
export const GET = route(
  async ({ req, supabase }) => {
    const { date } = parseQuery(req, z.object({ date: isoDate }));
    const d = await daily(supabase, date);
    return { ...d, coach: await coach(supabase, d.goals, d.totals) };
  },
  { limits: [LIMITS.read] },
);
