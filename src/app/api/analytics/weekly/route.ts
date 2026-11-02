import { z } from "zod";
import { format, parseISO, subDays } from "date-fns";
import { LIMITS, parseQuery, route } from "@/server/http";
import { goalsOn, insights, range } from "@/server/services/analytics";
import { isoDate } from "@/lib/validation";

/** GET /api/analytics/weekly?end=YYYY-MM-DD — 7 days ending on `end`, with averages, adherence and insights. */
export const GET = route(
  async ({ req, supabase }) => {
    const { end } = parseQuery(req, z.object({ end: isoDate }));
    const from = format(subDays(parseISO(end), 6), "yyyy-MM-dd");
    const r = await range(supabase, from, end);
    const g = await goalsOn(supabase, end);
    return { ...r, insights: insights(r, g) };
  },
  { limits: [LIMITS.read] },
);
