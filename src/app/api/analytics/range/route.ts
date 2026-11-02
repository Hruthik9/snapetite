import { z } from "zod";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { ApiError, LIMITS, parseQuery, route } from "@/server/http";
import { goalsOn, insights, range } from "@/server/services/analytics";
import { isoDate } from "@/lib/validation";

/** GET /api/analytics/range?from=&to= (≤ 366 days) — trends for the Progress screen. */
export const GET = route(
  async ({ req, supabase }) => {
    const { from, to } = parseQuery(req, z.object({ from: isoDate, to: isoDate }));
    const n = differenceInCalendarDays(parseISO(to), parseISO(from));
    if (n < 0 || n > 366) throw new ApiError(400, "invalid_range", "Range must be 1–366 days");
    const r = await range(supabase, from, to);
    return { ...r, insights: insights(r, await goalsOn(supabase, to)) };
  },
  { limits: [LIMITS.read] },
);
