import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { reminderInput } from "@/lib/validation";
import { validTimezone } from "@/lib/reminders";
import { toReminder } from "@/server/services/reminders";

const unavailable = (code?: string) => code === "42P01" || code === "PGRST205";

/** GET /api/reminders */
export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase.from("reminders").select("*").order("time_of_day");
    if (error) {
      if (unavailable(error.code)) return { available: false, reminders: [] };
      dbError(error);
    }
    return { available: true, reminders: (data ?? []).map(toReminder) };
  },
  { limits: [LIMITS.read] },
);

/** POST /api/reminders */
export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, reminderInput);
    const { count } = await supabase.from("reminders").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= 30) throw new ApiError(400, "too_many", "You can have up to 30 reminders.");
    const kind = b.kind ?? "custom";
    if (kind === "daily_tip") {
      const { data: existing } = await supabase.from("reminders").select("id").eq("kind", "daily_tip").limit(1);
      if (existing?.length) throw new ApiError(409, "duplicate", "Daily motivation is already set up.");
    }
    const { data, error } = await supabase
      .from("reminders")
      .insert({
        title: b.title,
        body: b.body ?? null,
        time_of_day: b.timeOfDay,
        days: [...new Set(b.days)].sort(),
        timezone: validTimezone(b.timezone),
        food_term: b.foodTerm || null,
        skip_if_logged: b.skipIfLogged ?? true,
        enabled: b.enabled ?? true,
        ...(kind === "daily_tip" ? { kind, skip_if_logged: false, food_term: null } : {}),
      })
      .select("*")
      .single();
    if (error) {
      if (unavailable(error.code)) throw new ApiError(503, "reminders_unavailable", "Run the push-reminders SQL in Supabase first.");
      dbError(error);
    }
    return toReminder(data);
  },
  { limits: [LIMITS.write], status: 201 },
);
