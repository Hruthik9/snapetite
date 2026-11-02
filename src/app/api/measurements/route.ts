import { z } from "zod";
import { LIMITS, dbError, parseJson, route } from "@/server/http";
import { isoDate } from "@/lib/validation";

const cm = z.number().min(10).max(300).nullish();
const body = z.object({
  date: isoDate,
  waistCm: cm, hipsCm: cm, chestCm: cm, armCm: cm, thighCm: cm, neckCm: cm,
  bodyFatPct: z.number().min(2).max(75).nullish(),
  note: z.string().max(200).nullish(),
});

export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase.from("body_measurements").select("*").order("log_date", { ascending: false }).limit(365);
    if (error) dbError(error);
    return data ?? [];
  },
  { limits: [LIMITS.read] },
);

export const POST = route(
  async ({ req, supabase }) => {
    const b = await parseJson(req, body);
    const { error } = await supabase.from("body_measurements").upsert(
      {
        log_date: b.date, waist_cm: b.waistCm ?? null, hips_cm: b.hipsCm ?? null, chest_cm: b.chestCm ?? null,
        arm_cm: b.armCm ?? null, thigh_cm: b.thighCm ?? null, neck_cm: b.neckCm ?? null,
        body_fat_pct: b.bodyFatPct ?? null, note: b.note ?? null,
      },
      { onConflict: "user_id,log_date" },
    );
    if (error) dbError(error);
    return { ok: true };
  },
  { limits: [LIMITS.write], status: 201 },
);
