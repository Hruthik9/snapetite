"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, Check, Flame, Wheat, Drumstick, Droplet, TrendingDown, TrendingUp, Minus, SlidersHorizontal, Sparkles, User, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { Ring } from "@/components/nutrition/visuals";
import { GoalsEditor } from "@/components/app/goals-editor";
import { useProfile } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import { ACTIVITY_LABELS, ageFromBirthDate, calculateGoals, type ActivityLevel, type GoalType, type Sex } from "@/lib/nutrition/goals";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { cn, fmt, today, KG_PER_LB, CM_PER_IN } from "@/lib/utils";

type Step = "name" | "sex" | "activity" | "body" | "birth" | "goal" | "target" | "speed" | "coach" | "plan";

export default function Onboarding() {
  const prof = useProfile();
  if (prof.isLoading) return <div className="grid min-h-dvh place-items-center text-sm text-fg-muted">Loading…</div>;
  return (
    <OnboardingFlow
      profile={prof.data?.profile ?? null}
      imperial={prof.data?.preferences?.unit_system === "imperial"}
      initialIsCoach={prof.data?.isCoach ?? (isPrimaryCoachEmail(prof.data?.email) ? true : null)}
    />
  );
}

function initialForm(p: Record<string, unknown> | null, imperial: boolean, initialIsCoach: boolean | null) {
  const h = (p?.height_cm as number | null) ?? null;
  const w = (p?.weight_kg as number | null) ?? null;
  const tw = (p?.target_weight_kg as number | null) ?? null;
  const isCoach: boolean | null = initialIsCoach ? true : p?.onboarded_at ? false : null;
  return {
    displayName: (p?.display_name as string) ?? "",
    birthDate: (p?.birth_date as string) ?? "",
    sex: ((p?.sex as Sex) ?? "") as Sex | "",
    heightCm: h ? String(Math.round(h)) : "",
    heightFt: h ? String(Math.floor(h / CM_PER_IN / 12)) : "",
    heightIn: h ? String(Math.round((h / CM_PER_IN) % 12)) : "",
    weight: w ? String(Math.round((imperial ? w / KG_PER_LB : w) * 10) / 10) : "",
    activity: ((p?.activity_level as ActivityLevel) ?? "") as ActivityLevel | "",
    goal: ((p?.goal_type as GoalType) ?? "") as GoalType | "",
    targetWeight: tw ? String(Math.round((imperial ? tw / KG_PER_LB : tw) * 10) / 10) : "",
    rate: p?.weekly_rate_kg ? String(Math.abs(p.weekly_rate_kg as number)) : "0.5",
    isCoach,
  };
}

function Option({ on, onClick, title, hint, icon }: { on: boolean; onClick: () => void; title: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cn("tap flex w-full items-center gap-4 rounded-[20px] px-5 py-4 text-left transition-colors", on ? "bg-fg text-bg" : "bg-muted text-fg")}>
      {icon && <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", on ? "bg-bg/15" : "bg-card")}>{icon}</span>}
      <span className="flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        {hint && <span className={cn("text-[13px]", on ? "text-bg/70" : "text-fg-muted")}>{hint}</span>}
      </span>
      {on && <Check className="h-5 w-5" />}
    </button>
  );
}

function OnboardingFlow({ profile, imperial, initialIsCoach }: { profile: Record<string, unknown> | null; imperial: boolean; initialIsCoach: boolean | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [stepIdx, setStepIdx] = useState(0);
  const [units, setUnits] = useState<"metric" | "imperial">(imperial ? "imperial" : "metric");
  const [f, setF] = useState(() => initialForm(profile, imperial, initialIsCoach));
  const [busy, setBusy] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [now] = useState(() => Date.now());

  const steps: Step[] = useMemo(() => {
    const s: Step[] = ["name", "sex", "activity", "body", "birth", "goal"];
    if (f.goal === "lose" || f.goal === "gain") s.push("target", "speed");
    s.push("coach", "plan");
    return s;
  }, [f.goal]);
  const step = steps[Math.min(stepIdx, steps.length - 1)];

  const heightCm = units === "metric" ? Number(f.heightCm) : (Number(f.heightFt) * 12 + Number(f.heightIn)) * CM_PER_IN;
  const weightKg = units === "metric" ? Number(f.weight) : Number(f.weight) * KG_PER_LB;
  const targetKg = f.targetWeight ? (units === "metric" ? Number(f.targetWeight) : Number(f.targetWeight) * KG_PER_LB) : null;
  const age = f.birthDate ? ageFromBirthDate(f.birthDate) : 0;
  const rateKg = f.goal === "lose" ? -Number(f.rate) : f.goal === "gain" ? Number(f.rate) : 0;
  const wUnit = units === "metric" ? "kg" : "lb";

  const valid: Record<Step, boolean> = {
    name: true,
    sex: Boolean(f.sex),
    activity: Boolean(f.activity),
    body: heightCm >= 90 && heightCm <= 260 && weightKg >= 25 && weightKg <= 400,
    birth: age >= 13 && age <= 100,
    goal: Boolean(f.goal),
    target: !targetKg || (targetKg >= 25 && targetKg <= 400 && (f.goal === "lose" ? targetKg < weightKg : targetKg > weightKg)),
    speed: Number(f.rate) > 0,
    coach: f.isCoach !== null,
    plan: true,
  };

  const plan = f.sex && f.activity && valid.body && valid.birth
    ? calculateGoals({ sex: f.sex as Sex, ageYears: age, heightCm, weightKg, activity: f.activity as ActivityLevel, goal: (f.goal || "maintain") as GoalType, weeklyRateKg: rateKg, targetWeightKg: targetKg })
    : null;
  const weeksToGoal = targetKg && rateKg ? Math.ceil(Math.abs(targetKg - weightKg) / Math.abs(rateKg)) : null;
  const goalDate = weeksToGoal ? new Date(now + weeksToGoal * 7 * 864e5).toLocaleDateString(undefined, { month: "long", day: "numeric" }) : null;

  async function saveProfile() {
    await api("/api/profile", {
      method: "PATCH",
      json: {
        displayName: f.displayName || null, birthDate: f.birthDate || null, sex: f.sex || null, heightCm: Math.round(heightCm * 10) / 10, weightKg: Math.round(weightKg * 10) / 10,
        activityLevel: f.activity || null, goalType: f.goal || null, targetWeightKg: targetKg, weeklyRateKg: rateKg, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        isCoach: Boolean(f.isCoach),
      },
    });
    await api("/api/preferences", { method: "PATCH", json: { unitSystem: units } });
    await api("/api/weight", { method: "POST", json: { date: today(), weightKg: Math.round(weightKg * 10) / 10 } }).catch(() => {});
  }

  async function next() {
    if (!valid[step]) return toast.error("Please complete this step");
    if (steps[stepIdx + 1] === "plan") {
      setBusy(true);
      try { await saveProfile(); await qc.invalidateQueries({ queryKey: ["profile"] }); } catch (e) { setBusy(false); return toast.error(errorMessage(e)); }
      setBusy(false);
    }
    setStepIdx((s) => Math.min(s + 1, steps.length - 1));
  }

  async function finish(savePlan: boolean) {
    setBusy(true);
    try {
      if (savePlan && plan) {
        await api("/api/goals", { method: "POST", json: { calorieTargetKcal: plan.calorieTargetKcal, proteinG: plan.proteinG, carbsG: plan.carbsG, fatG: plan.fatG, fiberG: plan.fiberG, sodiumMg: 2300, method: "calculated" } });
      }
      await api("/api/profile", { method: "PATCH", json: { completeOnboarding: true } });
      await qc.invalidateQueries({ queryKey: ["profile"] });
      router.replace("/home");
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  const TITLES: Record<Step, [string, string]> = {
    name: ["What should we call you?", "This will be used to personalize your app."],
    sex: ["Choose your gender", "Used to calibrate your custom plan (Mifflin-St Jeor uses sex at birth)."],
    activity: ["How active are you?", "Include workouts and your daily movement."],
    body: ["Height & weight", "This will be used to calibrate your custom plan."],
    birth: ["When were you born?", "Age changes how much energy your body uses."],
    goal: ["What is your goal?", "This helps us generate a plan for your calorie intake."],
    target: ["What is your desired weight?", "Optional — you can change it any time."],
    speed: ["How fast do you want to reach your goal?", f.goal === "lose" ? "Slower is easier to sustain and protects muscle." : "Slow gains limit fat gain."],
    coach: ["Are you a coach?", "Coaches can invite clients, view their logs, and set daily targets."],
    plan: ["Congratulations, your custom plan is ready!", goalDate && targetKg ? `You could reach ${fmt(units === "metric" ? targetKg : targetKg / KG_PER_LB, 1)} ${wUnit} by ${goalDate}.` : "Here are your daily recommendations."],
  };

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-lg flex-col px-5">
      <div className="flex items-center gap-3 py-4">
        <button onClick={() => setStepIdx((s) => Math.max(0, s - 1))} className={cn("tap grid h-10 w-10 place-items-center rounded-full bg-muted", stepIdx === 0 && "invisible")} aria-label="Back"><ChevronLeft className="h-5 w-5" /></button>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <motion.div className="h-full rounded-full bg-fg" animate={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }} />
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }} className="flex-1">
          <h1 className="mt-4 text-[30px] font-bold leading-[1.1] tracking-tight">{TITLES[step][0]}</h1>
          <p className="mt-2 text-[15px] text-fg-muted">{TITLES[step][1]}</p>
          <div className="mt-8 space-y-3">
            {step === "name" && (
              <>
                <Field label="Name"><Input autoFocus value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} placeholder="Your first name" /></Field>
                <p className="pt-4 text-[13px] font-medium text-fg-muted">Units</p>
                <Segmented value={units} onChange={setUnits} options={[{ value: "metric", label: "Metric" }, { value: "imperial", label: "Imperial" }]} />
              </>
            )}
            {step === "sex" && (["female", "male"] as Sex[]).map((s) => <Option key={s} on={f.sex === s} onClick={() => setF({ ...f, sex: s })} title={s === "male" ? "Male" : "Female"} />)}
            {step === "activity" && (Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((a) => (
              <Option key={a} on={f.activity === a} onClick={() => setF({ ...f, activity: a })} title={ACTIVITY_LABELS[a].label} hint={ACTIVITY_LABELS[a].hint} />
            ))}
            {step === "body" && (
              <div className="space-y-4">
                {units === "metric" ? (
                  <Field label="Height (cm)"><Input inputMode="decimal" className="num text-lg" value={f.heightCm} onChange={(e) => setF({ ...f, heightCm: e.target.value })} /></Field>
                ) : (
                  <div className="grid grid-cols-2 gap-3"><Field label="Height (ft)"><Input inputMode="numeric" className="num text-lg" value={f.heightFt} onChange={(e) => setF({ ...f, heightFt: e.target.value })} /></Field><Field label="(in)"><Input inputMode="numeric" className="num text-lg" value={f.heightIn} onChange={(e) => setF({ ...f, heightIn: e.target.value })} /></Field></div>
                )}
                <Field label={`Weight (${wUnit})`}><Input inputMode="decimal" className="num text-lg" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></Field>
              </div>
            )}
            {step === "birth" && <Field label="Date of birth"><Input type="date" max={today()} value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} /></Field>}
            {step === "goal" && ([["lose", "Lose weight", <TrendingDown key="d" className="h-5 w-5" />], ["maintain", "Maintain", <Minus key="m" className="h-5 w-5" />], ["gain", "Gain weight", <TrendingUp key="u" className="h-5 w-5" />]] as [GoalType, string, React.ReactNode][]).map(([g, l, icon]) => (
              <Option key={g} on={f.goal === g} icon={icon} onClick={() => setF({ ...f, goal: g, rate: g === "gain" ? "0.25" : "0.5" })} title={l} />
            ))}
            {step === "target" && (
              <div className="rounded-[28px] bg-muted p-6 text-center">
                <p className="text-sm font-medium text-fg-muted">{f.goal === "lose" ? "Lose weight" : "Gain weight"}</p>
                <div className="mt-3 flex items-baseline justify-center gap-2">
                  <input aria-label={`Desired weight in ${wUnit}`} inputMode="decimal" value={f.targetWeight} onChange={(e) => setF({ ...f, targetWeight: e.target.value })} placeholder={f.weight || "70"} className="num w-36 bg-transparent text-center text-[52px] font-bold outline-none placeholder:text-fg-subtle" />
                  <span className="text-xl font-semibold text-fg-muted">{wUnit}</span>
                </div>
                {targetKg && valid.target && <p className="num mt-2 text-sm text-fg-muted">{fmt(Math.abs(Number(f.targetWeight) - Number(f.weight)), 1)} {wUnit} to {f.goal === "lose" ? "lose" : "gain"}</p>}
                {targetKg && !valid.target && <p className="mt-2 text-sm text-danger">Must be {f.goal === "lose" ? "below" : "above"} your current weight</p>}
              </div>
            )}
            {step === "speed" && (
              <div className="space-y-3">
                {(f.goal === "lose" ? ["0.25", "0.5", "0.75", "1"] : ["0.1", "0.25", "0.5"]).map((r) => (
                  <Option key={r} on={f.rate === r} onClick={() => setF({ ...f, rate: r })} title={`${units === "metric" ? r : fmt(Number(r) / KG_PER_LB, 1)} ${wUnit} per week`} hint={r === "0.5" || r === "0.25" ? "Recommended" : r === "1" ? "Aggressive — harder to sustain" : undefined} />
                ))}
              </div>
            )}
            {step === "coach" && (
              <div className="space-y-3">
                <Option
                  on={f.isCoach === true}
                  icon={<Users className="h-5 w-5" />}
                  onClick={() => setF({ ...f, isCoach: true })}
                  title="Yes, I'm a coach"
                  hint="Activates Coaching · my clients so you can invite and guide clients"
                />
                <Option
                  on={f.isCoach === false}
                  icon={<User className="h-5 w-5" />}
                  onClick={() => setF({ ...f, isCoach: false })}
                  title="No, just tracking for myself"
                  hint="You can turn Coach mode on later in Settings → Account"
                />
              </div>
            )}
            {step === "plan" && plan && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { l: "Calories", v: plan.calorieTargetKcal, u: "", Icon: Flame, c: "var(--fg)" },
                    { l: "Carbs", v: plan.carbsG, u: "g", Icon: Wheat, c: "var(--carbs)" },
                    { l: "Protein", v: plan.proteinG, u: "g", Icon: Drumstick, c: "var(--protein)" },
                    { l: "Fats", v: plan.fatG, u: "g", Icon: Droplet, c: "var(--fat)" },
                  ].map((x) => (
                    <div key={x.l} className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
                      <p className="flex items-center gap-1.5 text-sm font-medium"><x.Icon className="h-4 w-4" style={{ color: x.c }} />{x.l}</p>
                      <div className="mt-3 flex justify-center">
                        <Ring pct={0.75} size={84} stroke={8} color={x.c}><span className="num text-lg font-bold">{fmt(x.v)}{x.u}</span></Ring>
                      </div>
                    </div>
                  ))}
                </div>
                {plan.notes.map((n) => <p key={n} className="text-xs text-warn">{n}</p>)}
                <p className="flex gap-1.5 text-xs text-fg-subtle"><Sparkles className="h-3.5 w-3.5 shrink-0" />Estimated with the Mifflin-St Jeor equation × your activity level. A starting point for tracking — not medical advice.</p>
                <button onClick={() => setCustomize((c) => !c)} className="flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4"><SlidersHorizontal className="h-4 w-4" />{customize ? "Hide" : "Adjust targets"}</button>
                {customize && (
                  <GoalsEditor
                    input={{ sex: f.sex as Sex, ageYears: age, heightCm, weightKg, activity: f.activity as ActivityLevel, goal: f.goal as GoalType, weeklyRateKg: rateKg, targetWeightKg: targetKg }}
                    submitLabel="Save my targets & start"
                    onSaved={() => finish(false)}
                  />
                )}
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="sticky bottom-0 bg-bg py-5">
        {step === "plan" ? (
          !customize && <Button size="lg" className="w-full" onClick={() => finish(true)} loading={busy}>Let&apos;s get started</Button>
        ) : (
          <Button size="lg" className="w-full" onClick={next} disabled={!valid[step]} loading={busy}>Continue</Button>
        )}
      </div>
    </div>
  );
}
