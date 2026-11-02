"use client";
import { use, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/misc";
import { MacroInline, NutrientTable, SourceBadge } from "@/components/nutrition/visuals";
import { QuantitySheet } from "@/components/food/quantity-sheet";
import { api, errorMessage } from "@/lib/client/api";
import { recipeBasis, scaleNutrients } from "@/lib/nutrition/engine";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { fmt } from "@/lib/utils";
import type { Nutrients } from "@/lib/nutrition/nutrients";
import type { SourceCode, Verification } from "@/lib/types";

export interface RecipeDetail {
  id: string; name: string; description: string | null; servings: number; cookedWeightG: number | null; rawWeightG: number | null;
  sourceUrl: string | null; instructions: string | null; imageUrl: string | null; totals: Nutrients;
  ingredients: { id: string; name: string; quantity: number; unit: string; grams: number | null; preparation: string | null; sourceCode: string | null; sourceRecordId: string | null; productId: string | null; verification: string; nutrients: Nutrients }[];
}

export default function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["recipe", id], queryFn: () => api<RecipeDetail>(`/api/recipes/${id}`) });
  const [log, setLog] = useState(false);
  const r = q.data;
  async function del() {
    if (!confirm("Delete this recipe? Logged entries keep their values.")) return;
    try {
      await api(`/api/recipes/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["recipes"] });
      router.replace("/recipes");
    } catch (e) { toast.error(errorMessage(e)); }
  }
  return (
    <div>
      <PageHeader title={r?.name ?? "Recipe"} subtitle={r ? `${fmt(r.servings, 1)} servings${r.cookedWeightG ? ` · ${fmt(r.cookedWeightG)} g cooked` : ""}` : undefined} back="/recipes" />
      <div className="space-y-4 px-5">
        {q.isLoading && <Skeleton className="h-64 w-full rounded-3xl" />}
        {q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {r && (() => {
          const per = scaleNutrients(r.totals, 1 / r.servings);
          return (
            <>
              {r.imageUrl && <div className="relative aspect-video overflow-hidden rounded-[var(--radius)] bg-muted"><Image src={r.imageUrl} alt="" fill className="object-cover" unoptimized /></div>}
              <Card>
                <CardContent className="flex items-end justify-between">
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Per serving</p><p className="num text-4xl font-bold">{fmt(per.energy_kcal)}<span className="text-base text-fg-muted"> kcal</span></p><MacroInline n={per} className="text-sm" /></div>
                  <div className="text-right text-sm text-fg-muted"><p>Whole recipe</p><p className="num font-semibold text-fg">{fmt(r.totals.energy_kcal)} kcal</p></div>
                </CardContent>
                <div className="grid grid-cols-3 gap-2 px-5 pb-5">
                  <Button className="col-span-2" onClick={() => setLog(true)}><Plus className="h-4 w-4" /> Log serving</Button>
                  <Button variant="secondary" asChild><Link href={`/recipes/${id}/edit`}><Pencil className="h-4 w-4" /> Edit</Link></Button>
                </div>
              </Card>
              <Card>
                <CardHeader><CardTitle>Ingredients</CardTitle></CardHeader>
                <CardContent className="divide-y divide-border pt-2">
                  {r.ingredients.map((i) => (
                    <div key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0"><p className="truncate font-medium">{i.name}</p><p className="num text-xs text-fg-muted">{fmt(i.quantity, 2)} {UNIT_LABELS[i.unit as Unit] ?? i.unit}{i.grams && i.unit !== "g" ? ` · ${fmt(i.grams)} g` : ""}</p>{i.sourceCode && <SourceBadge source={i.sourceCode as SourceCode} verification={i.verification as Verification} />}</div>
                      <p className="num shrink-0 font-semibold">{i.nutrients.energy_kcal === null ? <span className="text-xs text-warn">no match</span> : `${fmt(i.nutrients.energy_kcal)} kcal`}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card><CardHeader><CardTitle>Nutrition per serving</CardTitle></CardHeader><CardContent className="pt-2"><NutrientTable n={per} showUnknown={false} /></CardContent></Card>
              {r.instructions && <Card><CardHeader><CardTitle>Instructions</CardTitle></CardHeader><CardContent className="whitespace-pre-line pt-2 text-sm leading-relaxed">{r.instructions}</CardContent></Card>}
              {r.sourceUrl && <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 text-sm font-semibold text-accent">Original recipe <ExternalLink className="h-3.5 w-3.5" /></a>}
              <Button variant="outline" className="w-full text-danger" onClick={del}><Trash2 className="h-4 w-4" /> Delete recipe</Button>
              <QuantitySheet open={log} onOpenChange={setLog} item={{ name: r.name, basis: { ...recipeBasis({ totals: r.totals, servings: r.servings, cookedWeightG: r.cookedWeightG, rawWeightG: r.rawWeightG }), servingLabel: "1 serving" }, ref: { kind: "recipe", recipeId: id }, sourceCode: "user_entered", verification: "user_entered" }} />
            </>
          );
        })()}
      </div>
    </div>
  );
}
