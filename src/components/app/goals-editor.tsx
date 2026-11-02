"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Calculator } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/client/api";
import { calculateGoals, macroEnergySplit, ageFromBirthDate, type GoalInput, type GoalResult } from "@/lib/nutrition/goals";
import { fmt } from "@/lib/utils";

export interface GoalValues { calorieTargetKcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number | null; sodiumMg: number | null }

export function profileToGoalInput(p: Record<string, unknown> | null | undefined): GoalInput | null {
  if (!p?.sex || !p.birth_date || !p.height_cm || !p.weight_kg || !p.activity_level) return null;
  return {
    sex: p.sex as GoalInput["sex"],
    ageYears: ageFromBirthDate(p.birth_date as string),
    heightCm: p.height_cm as number,
    weightKg: p.weight_kg as number,
    activity: p.activity_level as GoalInput["activity"],
    goal: (p.goal_type as GoalInput["goal"]) ?? "maintain",
    weeklyRateKg: (p.weekly_rate_kg as number) ?? undefined,
    targetWeightKg: (p.target_weight_kg as number) ?? null,
  };
}

export function GoalsEditor({ input, current, onSaved, submitLabel = "Save targets" }: { input: GoalInput | null; current?: Partial<GoalValues> | null; onSaved?: () => void; submitLabel?: string }) {
  const suggested: GoalResult | null = input ? calculateGoals(input) : null;
  const init = (k: keyof GoalValues, s?: number | null) => String(current?.[k] ?? s ?? "");
  const [v, setV] = useState({
    calorieTargetKcal: init("calorieTargetKcal", suggested?.calorieTargetKcal),
    proteinG: init("proteinG", suggested?.proteinG),
    carbsG: init("carbsG", suggested?.carbsG),
    fatG: init("fatG", suggested?.fatG),
    fiberG: init("fiberG", suggested?.fiberG),
    sodiumMg: init("sodiumMg", 2300),
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!current && suggested && !v.calorieTargetKcal) applySuggested();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggested?.calorieTargetKcal]);
  function applySuggested() {
    if (!suggested) return;
    setV({ calorieTargetKcal: String(suggested.calorieTargetKcal), proteinG: String(suggested.proteinG), carbsG: String(suggested.carbsG), fatG: String(suggested.fatG), fiberG: String(suggested.fiberG), sodiumMg: "2300" });
  }
  const n = (s: string) => Number(s) || 0;
  const macroKcal = n(v.proteinG) * 4 + n(v.carbsG) * 4 + n(v.fatG) * 9;
  const split = macroEnergySplit(n(v.proteinG), n(v.carbsG), n(v.fatG));
  const isCustom = !suggested || n(v.calorieTargetKcal) !== suggested.calorieTargetKcal || n(v.proteinG) !== suggested.proteinG;

  async function save() {
    if (n(v.calorieTargetKcal) < 800) return toast.error("Calorie target must be at least 800 kcal");
    setBusy(true);
    try {
      await api("/api/goals", { method: "POST", json: { calorieTargetKcal: n(v.calorieTargetKcal), proteinG: n(v.proteinG), carbsG: n(v.carbsG), fatG: n(v.fatG), fiberG: v.fiberG ? n(v.fiberG) : null, sodiumMg: v.sodiumMg ? n(v.sodiumMg) : null, method: isCustom ? "custom" : "calculated" } });
      toast.success("Targets saved");
      onSaved?.();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {suggested && (
        <Card><CardContent className="space-y-2">
          <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-semibold"><Calculator className="h-4 w-4 text-accent" /> Estimate</p><Button size="sm" variant="secondary" onClick={applySuggested}>Use estimate</Button></div>
          <div className="num grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-2xl bg-muted/70 py-2"><p className="font-bold">{fmt(suggested.bmrKcal)}</p><p className="text-[11px] text-fg-muted">BMR</p></div>
            <div className="rounded-2xl bg-muted/70 py-2"><p className="font-bold">{fmt(suggested.tdeeKcal)}</p><p className="text-[11px] text-fg-muted">Maintenance</p></div>
            <div className="rounded-2xl bg-accent-soft py-2 text-accent"><p className="font-bold">{fmt(suggested.calorieTargetKcal)}</p><p className="text-[11px]">Target</p></div>
          </div>
          {suggested.notes.map((x) => <p key={x} className="text-xs text-warn">{x}</p>)}
          <p className="text-[11px] text-fg-subtle">Mifflin-St Jeor equation × activity factor. An estimate for general tracking — not a medical prescription. Talk to a professional for medical nutrition needs.</p>
        </CardContent></Card>
      )}
      <Card><CardContent className="space-y-4">
        <Field label="Daily calories (kcal)"><Input inputMode="numeric" className="num text-lg font-semibold" value={v.calorieTargetKcal} onChange={(e) => setV({ ...v, calorieTargetKcal: e.target.value })} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={`Protein g · ${Math.round(split.proteinPct * 100)}%`}><Input inputMode="numeric" className="num" value={v.proteinG} onChange={(e) => setV({ ...v, proteinG: e.target.value })} /></Field>
          <Field label={`Carbs g · ${Math.round(split.carbsPct * 100)}%`}><Input inputMode="numeric" className="num" value={v.carbsG} onChange={(e) => setV({ ...v, carbsG: e.target.value })} /></Field>
          <Field label={`Fat g · ${Math.round(split.fatPct * 100)}%`}><Input inputMode="numeric" className="num" value={v.fatG} onChange={(e) => setV({ ...v, fatG: e.target.value })} /></Field>
        </div>
        {Math.abs(macroKcal - n(v.calorieTargetKcal)) > 50 && (
          <Alert tone="warn">Macros add up to {fmt(macroKcal)} kcal, which differs from your calorie target by {fmt(Math.abs(macroKcal - n(v.calorieTargetKcal)))} kcal.</Alert>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fiber g"><Input inputMode="numeric" className="num" value={v.fiberG} onChange={(e) => setV({ ...v, fiberG: e.target.value })} /></Field>
          <Field label="Sodium limit mg"><Input inputMode="numeric" className="num" value={v.sodiumMg} onChange={(e) => setV({ ...v, sodiumMg: e.target.value })} /></Field>
        </div>
      </CardContent></Card>
      <Button size="lg" className="w-full" onClick={save} loading={busy}>{submitLabel}</Button>
    </div>
  );
}
