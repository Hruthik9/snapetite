import { z } from "zod";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { reminderInput } from "@/lib/validation";
import { validTimezone } from "@/lib/reminders";
import { toReminder } from "@/server/services/reminders";

const rid = (p: { id: string }) => z.string().uuid().parse(p.id);

/** PATCH /api/reminders/:id — partial update (toggle, retime, edit). */
export const PATCH = route<{ id: string }>(
  async ({ req, supabase, params }) => {
    const b = await parseJson(req, reminderInput.partial());
    const row: Record<string, unknown> = {};
    if (b.title !== undefined) row.title = b.title;
    if (b.body !== undefined) row.body = b.body ?? null;
    if (b.timeOfDay !== undefined) { row.time_of_day = b.timeOfDay; row.last_sent_on = null; }
    if (b.days !== undefined) row.days = [...new Set(b.days)].sort();
    if (b.timezone !== undefined) row.timezone = validTimezone(b.timezone);
    if (b.foodTerm !== undefined) row.food_term = b.foodTerm || null;
    if (b.skipIfLogged !== undefined) row.skip_if_logged = b.skipIfLogged;
    if (b.enabled !== undefined) row.enabled = b.enabled;
    const { data, error } = await supabase.from("reminders").update(row).eq("id", rid(params)).select("*").maybeSingle();
    if (error) dbError(error);
    if (!data) throw new ApiError(404, "not_found", "Reminder not found");
    return toReminder(data);
  },
  { limits: [LIMITS.write] },
);

export const DELETE = route<{ id: string }>(
  async ({ supabase, params }) => {
    const { error } = await supabase.from("reminders").delete().eq("id", rid(params));
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
