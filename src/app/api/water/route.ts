import { z } from "zod";
import { LIMITS, dbError, parseJson, parseQuery, route } from "@/server/http";
import { isoDate } from "@/lib/validation";

const body = z.object({ clientId: z.string().uuid(), date: isoDate, amountMl: z.number().positive().max(10000) });

export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, body);
    const { error } = await supabase
      .from("water_logs")
      .upsert({ client_id: b.clientId, log_date: b.date, amount_ml: b.amountMl }, { onConflict: "user_id,client_id", ignoreDuplicates: true });
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write], status: 201 },
);

/** DELETE /api/water?date= — undo the most recent water entry for a day. */
export const DELETE = route(
  async ({ req, supabase }) => {
    const { date } = parseQuery(req, z.object({ date: isoDate }));
    const { data } = await supabase.from("water_logs").select("id").eq("log_date", date).order("logged_at", { ascending: false }).limit(1).maybeSingle();
    if (data) {
      const { error } = await supabase.from("water_logs").delete().eq("id", data.id);
      if (error) dbError(error);
    }
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
