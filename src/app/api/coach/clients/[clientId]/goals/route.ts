import { z } from "zod";
import { format } from "date-fns";
import { ApiError, LIMITS, dbError, parseJson, route } from "@/server/http";
import { goalsInput } from "@/lib/validation";
import { describeTargetChange, todayIn } from "@/lib/coaching";
import { coachDataClient, currentGoals, displayName, myClients, notifyUser, requireCoach, requireLink } from "@/server/services/coaching";

/**
 * POST /api/coach/clients/:clientId/goals — set a client's daily targets (from today in their timezone).
 * The client gets an in-app note and a push notification describing the change.
 */
export const POST = route<{ clientId: string }>(
  async ({ req, supabase, user, params }) => {
    await requireCoach(supabase, user);
    const clientId = z.string().uuid().parse(params.clientId);
    const link = await requireLink(supabase, user.id, clientId);
    if (!link.canEditGoals) throw new ApiError(403, "goals_locked", "This client has turned off target changes by coaches.");
    const b = await parseJson(req, goalsInput);
    const info = (await myClients(supabase)).find((c) => c.clientId === clientId);
    const effectiveFrom = b.effectiveFrom ?? todayIn(info?.timezone) ?? format(new Date(), "yyyy-MM-dd");
    const admin = coachDataClient();
    const before = await currentGoals(admin, clientId, effectiveFrom);
    const { error } = await admin.from("nutrition_goals").upsert(
      {
        user_id: clientId,
        effective_from: effectiveFrom,
        method: "custom",
        equation: "coach",
        bmr_kcal: before?.bmrKcal ?? null,
        tdee_kcal: before?.tdeeKcal ?? null,
        calorie_target_kcal: b.calorieTargetKcal,
        protein_g: b.proteinG,
        carbs_g: b.carbsG,
        fat_g: b.fatG,
        fiber_g: b.fiberG ?? null,
        sugars_g: b.sugarsG ?? before?.sugarsG ?? null,
        sodium_mg: b.sodiumMg ?? 2300,
      },
      { onConflict: "user_id,effective_from" },
    );
    if (error) dbError(error);
    const coachName = await displayName(admin, user.id, "Your coach");
    const body = describeTargetChange(coachName, before, b);
    // the note is written with the coach's own client so RLS re-checks the link
    await supabase.from("coach_messages").insert({ client_id: clientId, kind: "goals", body });
    await notifyUser(admin, clientId, { title: "New targets from your coach", body, url: "/inbox", tag: `coach-goals-${user.id}` });
    return { ok: true, effectiveFrom, message: body };
  },
  { limits: [LIMITS.write] },
);
