"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { ItemsEditor, type EditableItem } from "./items-editor";
import { MacroInline } from "@/components/nutrition/visuals";
import { api, ApiClientError, errorMessage } from "@/lib/client/api";
import { scaleNutrients } from "@/lib/nutrition/engine";
import { emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { fmt, uuid } from "@/lib/utils";
import type { FoodRef } from "@/lib/types";

export interface RecipeDraft {
  id?: string;
  name: string;
  servings: number;
  servingsStated?: boolean;
  cookedWeightG?: number | null;
  instructions?: string | null;
  sourceUrl?: string | null;
  imageId?: string | null;
  ingredients: { id?: string; name: string; ref: FoodRef | null; matchName?: string | null; quantity: number; unit: string; grams?: number | null; nutrients: Nutrients; status?: EditableItem["status"]; message?: string; originalText?: string; preparation?: string | null; sourceCode?: string | null; verification?: string; portions?: EditableItem["portions"] }[];
}

export function RecipeEditor({ draft }: { draft: RecipeDraft }) {
  const router = useRouter();
  const [name, setName] = useState(draft.name);
  const [servings, setServings] = useState(String(draft.servings || 1));
  const [cooked, setCooked] = useState(draft.cookedWeightG ? String(draft.cookedWeightG) : "");
  const [instructions, setInstructions] = useState(draft.instructions ?? "");
  const [items, setItems] = useState<EditableItem[]>(() => draft.ingredients.map((i) => ({ ...i, key: uuid() })));
  const [totals, setTotals] = useState<Nutrients>(emptyNutrients());
  const [busy, setBusy] = useState(false);
  const onTotals = useCallback((n: Nutrients) => setTotals(n), []);
  const s = Number(servings) > 0 ? Number(servings) : 1;
  const per = scaleNutrients(totals, 1 / s);
  const unresolved = items.filter((i) => i.status && i.status !== "ok");

  async function save() {
    setBusy(true);
    try {
      const body = {
        name: name.trim() || "Recipe",
        servings: s,
        cookedWeightG: Number(cooked) > 0 ? Number(cooked) : null,
        instructions: instructions || null,
        sourceUrl: draft.sourceUrl ?? null,
        imageId: draft.imageId ?? null,
        ingredients: items.map((i) => ({ name: i.name, ref: i.ref, quantity: i.quantity, unit: i.unit, preparation: i.preparation ?? null })),
      };
      const r = draft.id
        ? await api<{ id: string }>(`/api/recipes/${draft.id}`, { method: "PATCH", json: body })
        : await api<{ id: string }>("/api/recipes", { method: "POST", json: body });
      toast.success("Recipe saved");
      router.push(`/recipes/${r.id}`);
    } catch (e) {
      toast.error(e instanceof ApiClientError && e.code === "needs_conversion" ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4">
          <Field label="Recipe name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Servings" hint={draft.servingsStated === false ? "Not stated — please set" : undefined}><Input inputMode="decimal" className="num" value={servings} onChange={(e) => setServings(e.target.value)} /></Field>
            <Field label="Cooked weight (g)" hint="Optional — lets you log by grams"><Input inputMode="decimal" className="num" value={cooked} onChange={(e) => setCooked(e.target.value)} /></Field>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-fg text-bg">
        <CardContent className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">Per serving</p>
            <p className="num text-3xl font-bold">{fmt(per.energy_kcal)}<span className="text-sm font-semibold opacity-70"> kcal</span></p>
            <MacroInline n={per} className="text-bg/80" />
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">Whole recipe</p>
            <p className="num text-xl font-bold">{fmt(totals.energy_kcal)} kcal</p>
            <p className="num text-xs opacity-70">P {fmt(totals.protein_g)} · C {fmt(totals.carbs_g)} · F {fmt(totals.fat_g)} g</p>
          </div>
        </CardContent>
      </Card>

      {unresolved.length > 0 && <Alert tone="warn">{unresolved.length} ingredient{unresolved.length > 1 ? "s need" : " needs"} attention — totals exclude them until fixed.</Alert>}

      <CardHeader className="px-1 pt-2"><CardTitle>Ingredients</CardTitle></CardHeader>
      <ItemsEditor items={items} onChange={setItems} estimated={false} onTotals={onTotals} />

      <Card><CardContent><Field label="Instructions"><Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} className="min-h-32" /></Field></CardContent></Card>
      <Button size="lg" className="w-full" loading={busy} onClick={save} disabled={!items.length}>Save recipe</Button>
    </div>
  );
}
