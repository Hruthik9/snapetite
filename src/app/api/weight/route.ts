import { z } from "zod";
import { LIMITS, dbError, parseJson, parseQuery, route } from "@/server/http";
import { isoDate } from "@/lib/validation";

export const GET = route(
  async ({ req, supabase }) => {
    const { from } = parseQuery(req, z.object({ from: isoDate.optional() }));
    let q = supabase.from("weight_logs").select("id, log_date, weight_kg, note").order("log_date", { ascending: true }).limit(1000);
    if (from) q = q.gte("log_date", from);
    const { data, error } = await q;
    if (error) dbError(error);
    return (data ?? []).map((w) => ({ id: w.id, date: w.log_date, weightKg: w.weight_kg, note: w.note }));
  },
  { limits: [LIMITS.read] },
);

/** POST /api/weight — one entry per day (upsert). Also updates profile weight. */
export const POST = route(
  async ({ req, supabase, user }) => {
    const b = await parseJson(req, z.object({ date: isoDate, weightKg: z.number().min(20).max(500), note: z.string().max(200).nullish() }));
    const { error } = await supabase.from("weight_logs").upsert({ log_date: b.date, weight_kg: b.weightKg, note: b.note ?? null }, { onConflict: "user_id,log_date" });
    if (error) dbError(error);
    const { data: latest } = await supabase.from("weight_logs").select("weight_kg").order("log_date", { ascending: false }).limit(1).maybeSingle();
    if (latest) await supabase.from("user_profiles").update({ weight_kg: latest.weight_kg }).eq("id", user.id);
    return { ok: true };
  },
  { limits: [LIMITS.write], status: 201 },
);

export const DELETE = route(
  async ({ req, supabase }) => {
    const { id } = parseQuery(req, z.object({ id: z.string().uuid() }));
    const { error } = await supabase.from("weight_logs").delete().eq("id", id);
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write] },
);
