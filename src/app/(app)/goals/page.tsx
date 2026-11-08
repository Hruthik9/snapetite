"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { format, subDays } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, Calculator, ChevronDown, Info, Minus, Plus, RotateCcw, Sparkles, Watch } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert, Segmented, Skeleton } from "@/components/ui/misc";
import { useProfile } from "@/lib/client/hooks";
import { useRange } from "../diary/range-hook";
import { api, errorMessage } from "@/lib/client/api";
import { adaptiveMaintenance } from "@/lib/nutrition/adaptive";
import {
  ACTIVITY_DEFAULTS,
  INTENSITY_LABELS,
  MOVEMENT_LABELS,
  calculateGoals,
  goalInputFromProfile,
  macroEnergySplit,
  type ActivityLevel,
  type GoalInput,
  type Intensity,
  type MaintenanceMethod,
  type Movement,
  type Sex,
} from "@/lib/nutrition/goals";
import { cn, fmt, today, CM_PER_IN, KG_PER_LB } from "@/lib/utils";

type GoalKind = "lose" | "maintain" | "gain";
const LOSE_RATES = [0.25, 0.5, 0.75, 1];
const GAIN_RATES = [0.1, 0.25, 0.5];
const MINUTES = [30, 45, 60, 90];

export default function GoalsPage() {
  const p = useProfile();
  const to = today();
  const from = format(subDays(new Date(), 27), "yyyy-MM-dd");
  const range = useRange(from, to);
  if (p.isLoading) return (<div><PageHeader title="Your plan" back="/profile" /><div className="px-5"><Skeleton className="h-96 w-full rounded-3xl" /></div></div>);
  const profile = (p.data?.profile ?? null) as Record<string, unknown> | null;
  const goals = (p.data?.goals ?? null) as Record<string, number | string | null> | null;
  const imperial = p.data?.preferences?.unit_system === "imperial";
  const adaptive = adaptiveMaintenance({
    days: (range.data?.days ?? []).map((d) => ({ date: d.date, entries: d.entries, kcal: d.nutrients.energy_kcal })),
    weights: (range.data?.weights ?? []).map((w) => ({ date: w.date, kg: w.weightKg })),
  });
  return (
    <div>
      <PageHeader title="Your plan" subtitle="Changes apply from today; past days keep their targets" back="/profile" />
      <PlanEditor key={`${String(goals?.calorie_target_kcal ?? "")}-${String(profile?.updated_at ?? "")}`} profile={profile} goals={goals} imperial={imperial} adaptive={adaptive} adaptiveLoading={range.isLoading} />
    </div>
  );
}

function Stepper({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(min, value - 1))} className="tap grid h-9 w-9 place-items-center rounded-full bg-card shadow-sm"><Minus className="h-4 w-4" /></button>
      <span className="num w-8 text-center font-bold" aria-live="polite">{value}</span>
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + 1))} className="tap grid h-9 w-9 place-items-center rounded-full bg-card shadow-sm"><Plus className="h-4 w-4" /></button>
    </div>
  );
}

function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={cn("tap rounded-2xl border px-3 py-2 text-left text-sm font-semibold", on ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}>
      {children}
    </button>
  );
}

function PlanEditor({
  profile,
  goals,
  imperial,
  adaptive,
  adaptiveLoading,
}: {
  profile: Record<string, unknown> | null;
  goals: Record<string, number | string | null> | null;
  imperial: boolean;
  adaptive: ReturnType<typeof adaptiveMaintenance>;
  adaptiveLoading: boolean;
}) {
  const qc = useQueryClient();
  const activity = ((profile?.activity_level as ActivityLevel | null) ?? "moderate") as ActivityLevel;
  const d = ACTIVITY_DEFAULTS[activity];
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  const [f, setF] = useState({
    sex: ((profile?.sex as Sex | null) ?? "male") as Sex,
    birthDate: (profile?.birth_date as string | null) ?? "",
    heightCm: num(profile?.height_cm),
    weightKg: num(profile?.weight_kg),
    bodyFatPct: num(profile?.body_fat_pct),
    movement: ((profile?.daily_movement as Movement | null) ?? d.movement) as Movement,
    workoutsPerWeek: num(profile?.workouts_per_week) ?? d.workoutsPerWeek,
    workoutMinutes: num(profile?.workout_minutes) ?? d.workoutMinutes,
    intensity: ((profile?.workout_intensity as Intensity | null) ?? d.intensity) as Intensity,
    method: ((profile?.maintenance_method as MaintenanceMethod | null) ?? "calculated") as MaintenanceMethod,
    manualKcal: num(profile?.maintenance_kcal),
    goal: (["lose", "maintain", "gain"].includes(profile?.goal_type as string) ? profile?.goal_type : "maintain") as GoalKind,
    rate: Math.abs(num(profile?.weekly_rate_kg) ?? 0.5),
    targetWeightKg: num(profile?.target_weight_kg),
  });
  const [detailsOpen, setDetailsOpen] = useState(f.method === "calculated");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState({
    height: f.heightCm ? String(imperial ? Math.round((f.heightCm / CM_PER_IN) * 10) / 10 : Math.round(f.heightCm)) : "",
    weight: f.weightKg ? String(imperial ? Math.round((f.weightKg / KG_PER_LB) * 10) / 10 : Math.round(f.weightKg * 10) / 10) : "",
    bodyFat: f.bodyFatPct ? String(f.bodyFatPct) : "",
    manual: f.manualKcal ? String(Math.round(f.manualKcal)) : "",
    target: f.targetWeightKg ? String(imperial ? Math.round((f.targetWeightKg / KG_PER_LB) * 10) / 10 : f.targetWeightKg) : "",
  });

  const maintenanceOverride = f.method === "manual" ? f.manualKcal : f.method === "adaptive" && adaptive.ok ? adaptive.kcal : null;
  const input: GoalInput | null = useMemo(() => {
    const gi = goalInputFromProfile({ ...profile, sex: f.sex, birth_date: f.birthDate || null, height_cm: f.heightCm, weight_kg: f.weightKg, activity_level: activity });
    if (!gi) return null;
    return {
      ...gi,
      goal: f.goal,
      weeklyRateKg: f.goal === "lose" ? -f.rate : f.goal === "gain" ? f.rate : 0,
      targetWeightKg: f.targetWeightKg,
      bodyFatPct: f.bodyFatPct,
      movement: f.movement,
      workoutsPerWeek: f.workoutsPerWeek,
      workoutMinutes: f.workoutMinutes,
      workoutIntensity: f.intensity,
      maintenanceOverrideKcal: maintenanceOverride,
    };
  }, [profile, f, activity, maintenanceOverride]);
  const plan = input ? calculateGoals(input) : null;

  const current = goals ? { kcal: Number(goals.calorie_target_kcal), p: Number(goals.protein_g), c: Number(goals.carbs_g), fat: Number(goals.fat_g), fiber: goals.fiber_g === null ? null : Number(goals.fiber_g), sodium: goals.sodium_mg === null ? null : Number(goals.sodium_mg) } : null;
  const [t, setT] = useState(() => ({
    kcal: String(current?.kcal ?? plan?.calorieTargetKcal ?? ""),
    p: String(current?.p ?? plan?.proteinG ?? ""),
    c: String(current?.c ?? plan?.carbsG ?? ""),
    fat: String(current?.fat ?? plan?.fatG ?? ""),
    fiber: current ? (current.fiber === null ? "" : String(current.fiber)) : String(plan?.fiberG ?? ""),
    sodium: String(current?.sodium ?? 2300),
  }));
  const n = (s: string) => Number(s) || 0;
  const differsFromPlan = plan !== null && (n(t.kcal) !== plan.calorieTargetKcal || n(t.p) !== plan.proteinG || n(t.c) !== plan.carbsG || n(t.fat) !== plan.fatG);
  const macroKcal = n(t.p) * 4 + n(t.c) * 4 + n(t.fat) * 9;
  const split = macroEnergySplit(n(t.p), n(t.c), n(t.fat));

  function applyPlan() {
    if (!plan) return;
    setT({ kcal: String(plan.calorieTargetKcal), p: String(plan.proteinG), c: String(plan.carbsG), fat: String(plan.fatG), fiber: String(plan.fiberG), sodium: t.sodium || "2300" });
  }

  const parseHeight = (s: string) => (s.trim() === "" ? null : Number(s) * (imperial ? CM_PER_IN : 1));
  const parseWeight = (s: string) => (s.trim() === "" ? null : Number(s) * (imperial ? KG_PER_LB : 1));

  async function save() {
    if (f.method === "manual" && !(f.manualKcal && f.manualKcal >= 1000 && f.manualKcal <= 6000)) return toast.error("Enter your tracker's maintenance (1,000–6,000 kcal)");
    if (f.method === "adaptive" && !adaptive.ok) return toast.error("Not enough logged data yet — pick Calculated or My tracker");
    if (f.heightCm !== null && !(f.heightCm >= 90 && f.heightCm <= 260)) return toast.error("Check your height");
    if (f.weightKg !== null && !(f.weightKg >= 25 && f.weightKg <= 400)) return toast.error("Check your weight");
    if (f.bodyFatPct !== null && !(f.bodyFatPct >= 3 && f.bodyFatPct <= 60)) return toast.error("Body fat should be 3–60%");
    if (n(t.kcal) < 800) return toast.error("Calorie target must be at least 800 kcal");
    setBusy(true);
    try {
      await api("/api/profile", {
        method: "PATCH",
        json: {
          sex: f.sex,
          birthDate: f.birthDate || null,
          heightCm: f.heightCm,
          weightKg: f.weightKg,
          bodyFatPct: f.bodyFatPct,
          dailyMovement: f.movement,
          workoutsPerWeek: f.workoutsPerWeek,
          workoutMinutes: f.workoutMinutes,
          workoutIntensity: f.intensity,
          maintenanceMethod: f.method,
          maintenanceKcal: maintenanceOverride,
          goalType: f.goal,
          weeklyRateKg: f.goal === "lose" ? -f.rate : f.goal === "gain" ? f.rate : 0,
          targetWeightKg: f.targetWeightKg,
        },
      });
      await api("/api/goals", {
        method: "POST",
        json: { calorieTargetKcal: n(t.kcal), proteinG: n(t.p), carbsG: n(t.c), fatG: n(t.fat), fiberG: t.fiber.trim() ? n(t.fiber) : null, sodiumMg: t.sodium.trim() ? n(t.sodium) : null, method: differsFromPlan ? "custom" : "calculated" },
      });
      toast.success("Plan saved");
      qc.invalidateQueries({ queryKey: ["profile"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["range"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const unitW = imperial ? "lb" : "kg";
  const rateText = (r: number) => (imperial ? `${fmt(r / KG_PER_LB, 1)} lb` : `${r} kg`);
  const dailyDelta = plan ? plan.calorieTargetKcal - plan.tdeeKcal : 0;

  return (
    <div className="space-y-4 px-5 pb-10">
      {/* Maintenance */}
      <section className="rounded-[24px] border border-border/70 bg-card p-5 shadow-card" aria-label="Maintenance calories">
        <p className="text-sm font-medium text-fg-muted">Maintenance (what you burn per day)</p>
        <p className="num mt-1 text-[40px] font-bold leading-none tracking-tight">{plan ? fmt(plan.tdeeKcal) : "—"}<span className="text-base font-semibold text-fg-muted"> kcal</span></p>
        <Segmented
          className="mt-4"
          value={f.method}
          onChange={(m) => { setF({ ...f, method: m }); if (m === "calculated") setDetailsOpen(true); }}
          options={[{ value: "calculated", label: "Calculated" }, { value: "manual", label: "My tracker" }, { value: "adaptive", label: "From logs" }]}
        />

        {f.method === "calculated" && plan && (
          <div className="num mt-4 space-y-1.5 text-sm">
            <p className="flex justify-between"><span className="text-fg-muted">Resting (BMR · {plan.equation === "katch_mcardle" ? "Katch-McArdle" : "Mifflin-St Jeor"})</span><span className="font-semibold">{fmt(plan.breakdown.bmr)}</span></p>
            <p className="flex justify-between"><span className="text-fg-muted">Daily movement · {MOVEMENT_LABELS[f.movement].label.toLowerCase()}</span><span className="font-semibold">+{fmt(plan.breakdown.movement)}</span></p>
            <p className="flex justify-between"><span className="text-fg-muted">Workouts · {f.workoutsPerWeek}×{f.workoutMinutes} min {INTENSITY_LABELS[f.intensity].label.toLowerCase()}</span><span className="font-semibold">+{fmt(plan.breakdown.workouts)}</span></p>
          </div>
        )}
        {f.method === "calculated" && !plan && <p className="mt-3 text-sm text-fg-muted">Fill in your details below to calculate.</p>}

        {f.method === "manual" && (
          <div className="mt-4">
            <Field label="Average daily burn from your tracker (kcal)" hint="Use a 2–4 week average from WHOOP, Apple Watch, Garmin, Oura…">
              <Input inputMode="numeric" className="num text-lg font-semibold" value={text.manual} onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, ""); setText({ ...text, manual: v }); setF({ ...f, manualKcal: v ? Number(v) : null }); }} placeholder="e.g. 2450" />
            </Field>
            <p className="mt-2 flex gap-1.5 text-xs text-fg-muted"><Watch className="h-3.5 w-3.5 shrink-0" />Wearables measure your real day, so this usually beats any formula.</p>
          </div>
        )}

        {f.method === "adaptive" && (
          <div className="mt-4 rounded-2xl bg-muted/60 p-3 text-sm">
            {adaptiveLoading ? <p className="text-fg-muted">Checking your logs…</p> : adaptive.ok ? (
              <>
                <p className="font-semibold">Learned from your last 4 weeks · {adaptive.confidence} confidence</p>
                <p className="num mt-1 text-fg-muted">You averaged {fmt(adaptive.avgIntake)} kcal on {adaptive.loggedDays} logged days while your weight changed {adaptive.weeklyChangeKg > 0 ? "+" : ""}{imperial ? `${fmt(adaptive.weeklyChangeKg / KG_PER_LB, 2)} lb` : `${fmt(adaptive.weeklyChangeKg, 2)} kg`}/week ({adaptive.weighIns} weigh-ins).</p>
                <p className="mt-1 text-xs text-fg-subtle">Only accurate if you log everything you eat.</p>
              </>
            ) : (
              <>
                <p className="font-semibold">Not enough data yet</p>
                <p className="mt-1 text-xs text-fg-subtle">The number above is the calculated estimate until then.</p>
                <p className="mt-1 text-fg-muted">
                  Needs {adaptive.needDays > 0 ? `${adaptive.needDays} more fully-logged day${adaptive.needDays > 1 ? "s" : ""}` : ""}{adaptive.needDays > 0 && adaptive.needWeighIns > 0 ? " and " : ""}{adaptive.needWeighIns > 0 ? `${adaptive.needWeighIns} more weigh-in${adaptive.needWeighIns > 1 ? "s" : ""}` : ""}{adaptive.needDays === 0 && adaptive.needWeighIns === 0 ? "weigh-ins spread over at least 10 days" : ""} in the last 4 weeks.
                </p>
                <Link href="/progress/weight" className="mt-2 inline-block text-xs font-semibold underline underline-offset-4">Log weight</Link>
              </>
            )}
          </div>
        )}
      </section>

      {/* Details */}
      <section className="rounded-[24px] border border-border/70 bg-card shadow-card" aria-label="Your details">
        <button type="button" onClick={() => setDetailsOpen((o) => !o)} aria-expanded={detailsOpen} className="flex w-full items-center justify-between px-5 py-4 text-left">
          <span className="flex items-center gap-2 font-semibold"><Calculator className="h-4 w-4" /> Your details</span>
          <ChevronDown className={cn("h-5 w-5 text-fg-subtle transition-transform", detailsOpen && "rotate-180")} />
        </button>
        {detailsOpen && (
          <div className="space-y-5 border-t border-border/60 px-5 pb-5 pt-4">
            <Segmented value={f.sex} onChange={(sex) => setF({ ...f, sex })} options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Birth date"><Input type="date" value={f.birthDate} max={today()} onChange={(e) => setF({ ...f, birthDate: e.target.value })} /></Field>
              <Field label={`Height (${imperial ? "in" : "cm"})`}><Input inputMode="decimal" className="num" value={text.height} onChange={(e) => { setText({ ...text, height: e.target.value }); setF({ ...f, heightCm: parseHeight(e.target.value) }); }} /></Field>
              <Field label={`Weight (${unitW})`}><Input inputMode="decimal" className="num" value={text.weight} onChange={(e) => { setText({ ...text, weight: e.target.value }); setF({ ...f, weightKg: parseWeight(e.target.value) }); }} /></Field>
              <Field label="Body fat % (optional)" hint="Uses Katch-McArdle when set"><Input inputMode="decimal" className="num" placeholder="e.g. 18" value={text.bodyFat} onChange={(e) => { setText({ ...text, bodyFat: e.target.value }); setF({ ...f, bodyFatPct: e.target.value.trim() ? Number(e.target.value) : null }); }} /></Field>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold">Daily movement <span className="font-normal text-fg-muted">(outside workouts)</span></p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(MOVEMENT_LABELS) as Movement[]).map((m) => (
                  <Chip key={m} on={f.movement === m} onClick={() => setF({ ...f, movement: m })}>
                    <span className="block">{MOVEMENT_LABELS[m].label}</span>
                    <span className={cn("block text-[11px] font-medium", f.movement === m ? "opacity-70" : "text-fg-subtle")}>{MOVEMENT_LABELS[m].hint}</span>
                  </Chip>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Workouts per week</p>
              <Stepper value={f.workoutsPerWeek} min={0} max={14} label="workouts per week" onChange={(v) => setF({ ...f, workoutsPerWeek: v })} />
            </div>
            {f.workoutsPerWeek > 0 && (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold">Typical length</p>
                  <div className="grid grid-cols-4 gap-2">{MINUTES.map((m) => <Chip key={m} on={f.workoutMinutes === m} onClick={() => setF({ ...f, workoutMinutes: m })}><span className="block whitespace-nowrap text-center">{m} min</span></Chip>)}</div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold">Intensity</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(INTENSITY_LABELS) as Intensity[]).map((k) => (
                      <Chip key={k} on={f.intensity === k} onClick={() => setF({ ...f, intensity: k })}>
                        <span className="block">{INTENSITY_LABELS[k].label}</span>
                        <span className={cn("block text-[11px] font-medium", f.intensity === k ? "opacity-70" : "text-fg-subtle")}>{INTENSITY_LABELS[k].hint}</span>
                      </Chip>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Goal */}
      <section className="rounded-[24px] border border-border/70 bg-card p-5 shadow-card" aria-label="Goal">
        <p className="mb-3 flex items-center gap-2 font-semibold"><Activity className="h-4 w-4" /> Goal</p>
        <Segmented value={f.goal} onChange={(g) => setF({ ...f, goal: g, rate: g === "gain" ? Math.min(f.rate, 0.25) || 0.25 : g === "lose" ? (LOSE_RATES.includes(f.rate) ? f.rate : 0.5) : f.rate })} options={[{ value: "lose", label: "Lose" }, { value: "maintain", label: "Maintain" }, { value: "gain", label: "Gain" }]} />
        {f.goal !== "maintain" && (
          <div className="mt-3 flex flex-wrap gap-2">
            {(f.goal === "lose" ? LOSE_RATES : GAIN_RATES).map((r) => <Chip key={r} on={f.rate === r} onClick={() => setF({ ...f, rate: r })} label={`${rateText(r)} per week`}>{rateText(r)}/wk</Chip>)}
          </div>
        )}
        {f.goal !== "maintain" && (
          <Field label={`Target weight (${unitW}, optional)`} className="mt-3"><Input inputMode="decimal" className="num" value={text.target} onChange={(e) => { setText({ ...text, target: e.target.value }); setF({ ...f, targetWeightKg: parseWeight(e.target.value) }); }} /></Field>
        )}
        {plan && (
          <div className="num mt-4 flex items-center justify-between rounded-2xl bg-muted/60 px-4 py-3">
            <div>
              <p className="text-xs text-fg-muted">Suggested daily calories</p>
              <p className="text-2xl font-bold">{fmt(plan.calorieTargetKcal)}</p>
              <p className="text-[11px] text-fg-subtle">{dailyDelta === 0 ? "= maintenance" : `${dailyDelta > 0 ? "+" : "−"}${fmt(Math.abs(dailyDelta))} kcal vs maintenance`}</p>
            </div>
            <Button variant="secondary" onClick={applyPlan}><Sparkles className="h-4 w-4" /> Use</Button>
          </div>
        )}
        {plan?.notes.map((x) => <p key={x} className="mt-2 text-xs text-warn">{x}</p>)}
      </section>

      {/* Targets */}
      <section className="space-y-4 rounded-[24px] border border-border/70 bg-card p-5 shadow-card" aria-label="Daily targets">
        <div className="flex items-center justify-between">
          <p className="font-semibold">Daily targets</p>
          {differsFromPlan && <button type="button" onClick={applyPlan} className="flex items-center gap-1 text-xs font-semibold underline underline-offset-4"><RotateCcw className="h-3.5 w-3.5" /> Reset to plan</button>}
        </div>
        <Field label="Calories (kcal)"><Input inputMode="numeric" className="num text-lg font-semibold" value={t.kcal} onChange={(e) => setT({ ...t, kcal: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={`Protein g · ${Math.round(split.proteinPct * 100)}%`}><Input inputMode="numeric" className="num" value={t.p} onChange={(e) => setT({ ...t, p: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
          <Field label={`Carbs g · ${Math.round(split.carbsPct * 100)}%`}><Input inputMode="numeric" className="num" value={t.c} onChange={(e) => setT({ ...t, c: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
          <Field label={`Fat g · ${Math.round(split.fatPct * 100)}%`}><Input inputMode="numeric" className="num" value={t.fat} onChange={(e) => setT({ ...t, fat: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
        </div>
        {Math.abs(macroKcal - n(t.kcal)) > 50 && <Alert tone="warn">Macros add up to {fmt(macroKcal)} kcal — {fmt(Math.abs(macroKcal - n(t.kcal)))} kcal {macroKcal > n(t.kcal) ? "over" : "under"} your calorie target.</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fiber g"><Input inputMode="numeric" className="num" value={t.fiber} onChange={(e) => setT({ ...t, fiber: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
          <Field label="Sodium limit mg"><Input inputMode="numeric" className="num" value={t.sodium} onChange={(e) => setT({ ...t, sodium: e.target.value.replace(/[^0-9]/g, "") })} /></Field>
        </div>
      </section>

      <Button size="lg" className="w-full" onClick={save} loading={busy}>Save plan</Button>
      <p className="flex gap-1.5 text-[11px] text-fg-subtle"><Info className="h-3.5 w-3.5 shrink-0" />Estimates for general tracking, not medical advice. Formulas can be off by 10% or more for any one person — a wearable or your own logs are more accurate.</p>
    </div>
  );
}
