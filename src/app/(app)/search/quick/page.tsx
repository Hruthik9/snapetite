"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { mealForNow } from "@/components/food/quantity-sheet";
import { logEntry } from "@/lib/client/sync";
import { errorMessage } from "@/lib/client/api";
import { useInvalidateDiary } from "@/lib/client/hooks";
import { cn, today } from "@/lib/utils";
import { MEAL_LABELS, MEAL_TYPES, type MealType } from "@/lib/types";

/** Quick add: user-entered calories/macros without a saved food (marked "Your entry"). */
export default function QuickAdd() {
  const router = useRouter();
  const invalidate = useInvalidateDiary();
  const [name, setName] = useState("Quick add");
  const [v, setV] = useState({ energy_kcal: "", protein_g: "", carbs_g: "", fat_g: "", fiber_g: "" });
  const [meal, setMeal] = useState<MealType>(mealForNow());
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  async function save() {
    const kcal = num(v.energy_kcal);
    if (kcal === null || !(kcal >= 0)) return toast.error("Enter calories");
    setBusy(true);
    try {
      const nutrients = { energy_kcal: kcal, protein_g: num(v.protein_g), carbs_g: num(v.carbs_g), fat_g: num(v.fat_g), fiber_g: num(v.fiber_g) };
      const r = await logEntry({ date, mealType: meal, quickAdd: { name, nutrients }, quantity: 1, unit: "serving" }, null, name);
      toast.success(r.queued ? "Saved offline" : "Logged");
      invalidate(date);
      router.back();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <PageHeader title="Quick add" subtitle="Log calories without saving a food" back="/search" />
      <div className="space-y-4 px-5">
        <Card><CardContent className="space-y-4">
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Calories (kcal) *"><Input inputMode="decimal" className="num text-lg" value={v.energy_kcal} onChange={(e) => setV({ ...v, energy_kcal: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Protein g"><Input inputMode="decimal" className="num" value={v.protein_g} onChange={(e) => setV({ ...v, protein_g: e.target.value })} /></Field>
            <Field label="Carbs g"><Input inputMode="decimal" className="num" value={v.carbs_g} onChange={(e) => setV({ ...v, carbs_g: e.target.value })} /></Field>
            <Field label="Fat g"><Input inputMode="decimal" className="num" value={v.fat_g} onChange={(e) => setV({ ...v, fat_g: e.target.value })} /></Field>
            <Field label="Fiber g"><Input inputMode="decimal" className="num" value={v.fiber_g} onChange={(e) => setV({ ...v, fiber_g: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {MEAL_TYPES.map((m) => <button key={m} onClick={() => setMeal(m)} className={cn("rounded-2xl border py-2 text-sm font-semibold", meal === m ? "border-fg bg-fg text-bg" : "border-border text-fg-muted")}>{MEAL_LABELS[m]}</button>)}
          </div>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </CardContent></Card>
        <Button size="lg" className="w-full" onClick={save} loading={busy}>Log</Button>
      </div>
    </div>
  );
}
