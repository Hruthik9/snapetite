import { z } from "zod";
import { ApiError, LIMITS, parseQuery, route } from "@/server/http";
import { getEntries } from "@/server/services/diary";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { isoDate } from "@/lib/validation";

const q = z.object({ date: isoDate.optional(), from: isoDate.optional(), to: isoDate.optional() });

/** GET /api/diary?date=YYYY-MM-DD | ?from=&to= (≤ 92 days) */
export const GET = route(
  async ({ req, supabase }) => {
    const p = parseQuery(req, q);
    const from = p.date ?? p.from;
    const to = p.date ?? p.to;
    if (!from || !to) throw new ApiError(400, "missing_date", "Provide date or from/to");
    if (differenceInCalendarDays(parseISO(to), parseISO(from)) > 92) throw new ApiError(400, "range_too_large", "Max 92 days");
    return getEntries(supabase, from, to);
  },
  { limits: [LIMITS.read] },
);
