import { z } from "zod";
import { LIMITS, parseJson, route } from "@/server/http";
import { calculateGoals } from "@/lib/nutrition/goals";

const body = z.object({
  sex: z.enum(["male", "female"]),
  ageYears: z.number().int().min(13).max(100),
  heightCm: z.number().min(90).max(260),
  weightKg: z.number().min(25).max(400),
  activity: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  goal: z.enum(["lose", "maintain", "gain", "custom"]),
  weeklyRateKg: z.number().min(-1).max(0.5).optional(),
  targetWeightKg: z.number().min(25).max(400).nullish(),
});

/** POST /api/goals/calculate — Mifflin-St Jeor estimate (preview only; nothing saved). */
export const POST = route(async ({ req }) => calculateGoals(await parseJson(req, body)), { limits: [LIMITS.read] });
