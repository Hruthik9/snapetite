import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { dbError } from "../http";
import { getEntries, scoped } from "./diary";
import { sumNutrients } from "@/lib/nutrition/engine";
import { emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { MEAL_TYPES, type Goals, type MealType } from "@/lib/types";

/** AnalyticsService — all aggregation is deterministic and computed from snapshots. */

export async function goalsOn(supabase: SupabaseClient, date: string, owner?: string): Promise<Goals | null> {
  const { data, error } = await scoped(supabase.from("nutrition_goals").select("*"), owner)
    .lte("effective_from", date)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) dbError(error);
  if (!data) return null;
  return {
    calorieTargetKcal: data.calorie_target_kcal,
    proteinG: data.protein_g,
    carbsG: data.carbs_g,
    fatG: data.fat_g,
    fiberG: data.fiber_g,
    sugarsG: data.sugars_g,
    sodiumMg: data.sodium_mg,
    method: data.method,
    effectiveFrom: data.effective_from,
    bmrKcal: data.bmr_kcal,
    tdeeKcal: data.tdee_kcal,
  };
}

/** `owner` is set only for coach reads with the service-role client (see scoped()). */
export async function daily(supabase: SupabaseClient, date: string, owner?: string) {
  const [entries, goals, water, activity, prefs] = await Promise.all([
    getEntries(supabase, date, date, owner),
    goalsOn(supabase, date, owner),
    scoped(supabase.from("water_logs").select("amount_ml"), owner).eq("log_date", date),
    // select("*") so this keeps working before the exercise migration is applied
    scoped(supabase.from("activity_logs").select("*"), owner).eq("log_date", date).order("created_at"),
    scoped(supabase.from("user_preferences").select("*"), owner).maybeSingle(),
  ]);
  const { totals, partial } = sumNutrients(entries.map((e) => e.nutrients));
  const byMeal = Object.fromEntries(
    MEAL_TYPES.map((m) => {
      const es = entries.filter((e) => e.mealType === m);
      return [m, { count: es.length, totals: es.length ? sumNutrients(es.map((e) => e.nutrients)).totals : emptyNutrients() }];
    }),
  ) as Record<MealType, { count: number; totals: Nutrients }>;
  const waterMl = (water.data ?? []).reduce((s, w) => s + (w.amount_ml as number), 0);
  const burned = (activity.data ?? []).reduce((s, a) => s + ((a.calories_burned_kcal as number) ?? 0), 0);
  const steps = (activity.data ?? []).reduce((s, a) => s + ((a.steps as number) ?? 0), 0);
  const consumed = totals.energy_kcal ?? 0;
  const addExercise = Boolean(prefs.data?.add_exercise_to_budget);
  const workouts = (activity.data ?? [])
    .filter((a) => String(a.source).startsWith("workout:"))
    .map((a) => ({
      id: String(a.source).slice("workout:".length),
      activity: (a.activity as string | null) ?? "other",
      intensity: (a.intensity as string | null) ?? "moderate",
      durationMin: (a.duration_min as number | null) ?? null,
      caloriesBurnedKcal: (a.calories_burned_kcal as number | null) ?? 0,
    }));
  const budgetBonus = addExercise ? burned : 0;
  return {
    date,
    goals,
    totals,
    partial,
    byMeal,
    entries,
    waterMl,
    waterGoalMl: (prefs.data?.water_goal_ml as number) ?? 2500,
    activity: { caloriesBurnedKcal: activity.data?.length ? burned : null, steps: activity.data?.length ? steps : null, workouts, addExerciseToBudget: addExercise },
    /** calorie target for the day, including burned calories when the user opted in */
    targetKcal: goals ? goals.calorieTargetKcal + budgetBonus : null,
    remainingKcal: goals ? goals.calorieTargetKcal + budgetBonus - consumed : null,
  };
}

interface DayRow {
  date: string;
  entries: number;
  mealsLogged: number;
  nutrients: Nutrients;
}

export async function range(supabase: SupabaseClient, from: string, to: string, owner?: string) {
  const [view, weights, goals] = await Promise.all([
    scoped(supabase.from("daily_nutrition_totals").select("*"), owner).gte("log_date", from).lte("log_date", to).order("log_date"),
    scoped(supabase.from("weight_logs").select("log_date, weight_kg"), owner).gte("log_date", from).lte("log_date", to).order("log_date"),
    scoped(supabase.from("nutrition_goals").select("*"), owner).lte("effective_from", to).order("effective_from", { ascending: false }),
  ]);
  if (view.error) dbError(view.error);
  const byDate = new Map((view.data ?? []).map((r) => [r.log_date as string, r]));
  const days: DayRow[] = [];
  const n = differenceInCalendarDays(parseISO(to), parseISO(from));
  for (let i = 0; i <= n; i++) {
    const d = format(addDays(parseISO(from), i), "yyyy-MM-dd");
    const r = byDate.get(d);
    const nut = emptyNutrients();
    if (r) {
      for (const k of ["energy_kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugars_g", "sodium_mg", "sat_fat_g", "added_sugars_g"] as const) {
        nut[k] = (r[k] as number) ?? null;
      }
    }
    days.push({ date: d, entries: (r?.entries as number) ?? 0, mealsLogged: (r?.meals_logged as number) ?? 0, nutrients: nut });
  }
  const goalFor = (d: string) => {
    const g = (goals.data ?? []).find((x) => (x.effective_from as string) <= d);
    return g ? { kcal: g.calorie_target_kcal as number, protein: g.protein_g as number, carbs: g.carbs_g as number, fat: g.fat_g as number, fiber: (g.fiber_g as number | null) ?? null } : null;
  };
  const logged = days.filter((d) => d.entries > 0);
  const avg = (k: keyof Nutrients) => {
    const v = logged.map((d) => d.nutrients[k]).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const adherent = logged.filter((d) => {
    const g = goalFor(d.date);
    const k = d.nutrients.energy_kcal;
    return g && k !== null && Math.abs(k - g.kcal) <= g.kcal * 0.1;
  }).length;
  const proteinHit = logged.filter((d) => {
    const g = goalFor(d.date);
    return g && (d.nutrients.protein_g ?? 0) >= g.protein * 0.9;
  }).length;
  const pK = (avg("protein_g") ?? 0) * 4;
  const cK = (avg("carbs_g") ?? 0) * 4;
  const fK = (avg("fat_g") ?? 0) * 9;
  const macroTotal = pK + cK + fK || 1;
  const w = (weights.data ?? []).map((x) => ({ date: x.log_date as string, weightKg: x.weight_kg as number }));
  return {
    from,
    to,
    days: days.map((d) => ({ ...d, goal: goalFor(d.date) })),
    weights: w,
    summary: {
      daysLogged: logged.length,
      totalDays: days.length,
      avgCalories: avg("energy_kcal"),
      avgProtein: avg("protein_g"),
      avgCarbs: avg("carbs_g"),
      avgFat: avg("fat_g"),
      avgFiber: avg("fiber_g"),
      avgSugar: avg("sugars_g"),
      avgSodium: avg("sodium_mg"),
      calorieAdherencePct: logged.length ? adherent / logged.length : null,
      proteinAdherencePct: logged.length ? proteinHit / logged.length : null,
      avgMealsLogged: logged.length ? logged.reduce((s, d) => s + d.mealsLogged, 0) / logged.length : null,
      macroSplit: { protein: pK / macroTotal, carbs: cK / macroTotal, fat: fK / macroTotal },
      weightChangeKg: w.length >= 2 ? w[w.length - 1].weightKg - w[0].weightKg : null,
    },
  };
}

/** Pattern observations (descriptive, not medical advice). */
export function insights(r: Awaited<ReturnType<typeof range>>, latestGoal: Goals | null) {
  const out: { id: string; tone: "positive" | "neutral" | "attention"; title: string; body: string }[] = [];
  const s = r.summary;
  if (s.daysLogged === 0) return out;
  if (latestGoal && s.proteinAdherencePct !== null) {
    if (s.proteinAdherencePct >= 0.7) out.push({ id: "protein_good", tone: "positive", title: "Protein on track", body: `You reached at least 90% of your protein target on ${Math.round(s.proteinAdherencePct * s.daysLogged)} of ${s.daysLogged} logged days.` });
    else out.push({ id: "protein_low", tone: "attention", title: "Protein often below target", body: `Average ${Math.round(s.avgProtein ?? 0)} g/day vs a ${Math.round(latestGoal.proteinG)} g target. Adding a protein source to breakfast is an easy lever.` });
  }
  if (s.avgSodium !== null && s.avgSodium > 2300) out.push({ id: "sodium", tone: "attention", title: "Sodium is running high", body: `Logged sodium averaged ${Math.round(s.avgSodium)} mg/day. The Dietary Guidelines suggest under 2,300 mg for most adults.` });
  if (s.avgFiber !== null && latestGoal?.fiberG && s.avgFiber < latestGoal.fiberG * 0.6) out.push({ id: "fiber", tone: "neutral", title: "Fiber could be higher", body: `About ${Math.round(s.avgFiber)} g/day logged vs ~${Math.round(latestGoal.fiberG)} g suggested for your calorie level.` });
  const weekend = r.days.filter((d) => d.entries && [0, 6].includes(parseISO(d.date).getDay()));
  const weekday = r.days.filter((d) => d.entries && ![0, 6].includes(parseISO(d.date).getDay()));
  const mean = (a: typeof weekend) => a.reduce((x, d) => x + (d.nutrients.energy_kcal ?? 0), 0) / (a.length || 1);
  if (weekend.length >= 2 && weekday.length >= 3 && mean(weekend) > mean(weekday) * 1.2) {
    out.push({ id: "weekend", tone: "neutral", title: "Weekends run higher", body: `Weekend days average ${Math.round(mean(weekend) - mean(weekday))} kcal more than weekdays.` });
  }
  if (s.daysLogged >= 5 && s.daysLogged === s.totalDays) out.push({ id: "streak", tone: "positive", title: "Consistent logging", body: `You logged food every day in this period. Consistency makes your averages reliable.` });
  return out;
}
