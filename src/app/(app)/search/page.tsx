"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { FoodSearch } from "@/components/food/food-search";
import { QuantitySheet, loggableFromCandidate, type Loggable } from "@/components/food/quantity-sheet";
import { api, errorMessage } from "@/lib/client/api";
import { recipeBasis } from "@/lib/nutrition/engine";
import { MEAL_LABELS, type MealType } from "@/lib/types";
import { emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";

function Search() {
  const sp = useSearchParams();
  const router = useRouter();
  const meal = (sp.get("meal") as MealType) || undefined;
  const date = sp.get("date") || undefined;
  const [item, setItem] = useState<Loggable | null>(null);

  async function pickRecipe(id: string) {
    try {
      const r = await api<{ id: string; name: string; servings: number; cookedWeightG: number | null; rawWeightG: number | null; totals: Nutrients }>(`/api/recipes/${id}`);
      setItem({ name: r.name, basis: recipeBasis({ totals: r.totals, servings: r.servings, cookedWeightG: r.cookedWeightG, rawWeightG: r.rawWeightG }), ref: { kind: "recipe", recipeId: id }, sourceCode: "user_entered", verification: "user_entered" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  const ctx = new URLSearchParams({ ...(meal ? { meal } : {}), ...(date ? { date } : {}) }).toString();
  return (
    <div>
      <PageHeader title={meal ? `Add to ${MEAL_LABELS[meal]}` : "Search"} back="/diary" />
      <div className="px-5">
        <FoodSearch
          key={sp.get("q") ?? ""}
          initialQuery={sp.get("q") ?? ""}
          onPick={(c) => setItem(loggableFromCandidate(c))}
          onPickRecipe={pickRecipe}
          onPickMeal={(m) => setItem({ name: m.name, basis: { servingSize: 1, servingUnit: "serving", servingLabel: "whole meal", nutrients: { ...emptyNutrients(), energy_kcal: m.energyKcal, protein_g: m.proteinG, carbs_g: m.carbsG, fat_g: m.fatG } }, ref: { kind: "meal", mealId: m.id }, sourceCode: "ai_estimate", verification: "estimated" })} scanHref={`/scan${ctx ? `?${ctx}` : ""}`} />
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => !o && setItem(null)} item={item} defaultMeal={meal} date={date} onLogged={() => meal && router.back()} />
    </div>
  );
}
export default function Page() {
  return <Suspense><Search /></Suspense>;
}
