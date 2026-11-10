"use client";
import { Suspense, use, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { History, Pencil, Plus, Star, Trash2, ExternalLink, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { NutrientTable, SourceBadge, MacroInline } from "@/components/nutrition/visuals";
import { QuantitySheet, loggableFromCandidate } from "@/components/food/quantity-sheet";
import { DefaultFoodCard } from "@/components/food/default-food";
import { api, errorMessage } from "@/lib/client/api";
import { per100, checkEnergy } from "@/lib/nutrition/engine";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { fmt } from "@/lib/utils";
import { SOURCE_LABELS, type BasisDTO, type FoodCandidate, type MealType, type SourceCode, type Verification } from "@/lib/types";

interface Detail { product: FoodCandidate; barcodes: { gtin: string; raw_value: string; format: string | null }[]; createdAt: string; updatedAt: string }
interface Version { version: number; changeNote: string | null; createdAt: string; basis: BasisDTO; sourceCode: SourceCode; verification: Verification }

function ProductDetail({ id }: { id: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["food", id], queryFn: () => api<Detail>(`/api/foods/${id}`) });
  const versions = useQuery({ queryKey: ["food-versions", id], queryFn: () => api<Version[]>(`/api/foods/${id}/versions`) });
  const [logOpen, setLogOpen] = useState(() => sp.get("log") === "1");
  const [histOpen, setHistOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isLoading) return <div className="space-y-3 px-5"><Skeleton className="h-40 w-full rounded-3xl" /><Skeleton className="h-64 w-full rounded-3xl" /></div>;
  if (q.isError || !q.data) return <div className="px-5"><Alert tone="danger">{errorMessage(q.error)}</Alert></div>;
  const p = q.data.product;
  const b = p.basis;
  const p100 = per100(b);
  const energy = checkEnergy(b.nutrients);

  async function toggleFav() {
    setBusy("fav");
    try {
      await api(`/api/foods/${id}/favorite`, { method: "POST", json: { favorite: !p.isFavorite } });
      qc.invalidateQueries({ queryKey: ["food", id] });
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(null); }
  }
  async function remove() {
    if (!confirm("Delete this food? Diary entries keep their logged values.")) return;
    setBusy("del");
    try {
      await api(`/api/foods/${id}`, { method: "DELETE" });
      toast.success("Food deleted");
      qc.invalidateQueries({ queryKey: ["library"] });
      router.replace("/foods");
    } catch (e) { toast.error(errorMessage(e)); setBusy(null); }
  }
  async function revert(v: number) {
    setBusy(`rev${v}`);
    try {
      const r = await api<{ version: number }>(`/api/foods/${id}/revert`, { method: "POST", json: { version: v } });
      toast.success(`Restored version ${v} as version ${r.version}`);
      qc.invalidateQueries({ queryKey: ["food", id] });
      qc.invalidateQueries({ queryKey: ["food-versions", id] });
      setHistOpen(false);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-4 px-5">
      <Card>
        <CardContent className="flex gap-4">
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-muted">{p.imageUrl && <Image src={p.imageUrl} alt="" fill className="object-cover" unoptimized />}</div>
          <div className="min-w-0 flex-1">
            <p className="text-xl font-bold leading-tight">{p.name}</p>
            <p className="text-sm text-fg-muted">{p.brand}</p>
            <div className="mt-2 flex flex-wrap gap-1.5"><SourceBadge source={p.sourceCode} verification={p.verification} /><Badge>v{p.version}</Badge>{!p.isSaved && <Badge tone="warn">Not in library</Badge>}</div>
          </div>
          <button onClick={toggleFav} disabled={busy === "fav"} aria-label={p.isFavorite ? "Unfavorite" : "Favorite"} className="self-start"><Star className={p.isFavorite ? "h-6 w-6 fill-carbs text-carbs" : "h-6 w-6 text-fg-subtle"} /></button>
        </CardContent>
        <div className="grid grid-cols-3 gap-2 px-5 pb-5">
          <Button className="col-span-2" onClick={() => setLogOpen(true)}><Plus className="h-4 w-4" /> Log</Button>
          <Button variant="secondary" asChild><Link href={`/foods/${id}/edit`}><Pencil className="h-4 w-4" /> Edit</Link></Button>
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Per serving · {b.servingLabel || `${fmt(b.servingSize, 2)} ${UNIT_LABELS[b.servingUnit as Unit] ?? b.servingUnit}`}</CardTitle></CardHeader>
        <CardContent className="pt-2">
          <div className="mb-3 flex items-end justify-between">
            <p className="num text-4xl font-bold">{fmt(b.nutrients.energy_kcal)}<span className="text-base font-semibold text-fg-muted"> kcal</span></p>
            <MacroInline n={b.nutrients} className="text-sm" />
          </div>
          {energy.status === "warn" && <Alert tone="warn" className="mb-2">{energy.message}</Alert>}
          <NutrientTable n={b.nutrients} />
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-fg-muted">
            {b.servingSizeG ? <p>Serving weight: <b className="text-fg">{fmt(b.servingSizeG, 1)} g</b></p> : null}
            {b.servingsPerContainer ? <p>Servings/pkg: <b className="text-fg">{fmt(b.servingsPerContainer, 1)}</b></p> : null}
            {b.portions?.map((po) => <p key={po.unit}>1 {po.unit}: <b className="text-fg">{po.grams ? `${fmt(po.grams / po.amount, 1)} g` : po.ml ? `${fmt(po.ml / po.amount, 1)} ml` : "—"}</b></p>)}
          </div>
        </CardContent>
      </Card>

      {p.productId && <DefaultFoodCard productId={p.productId} productName={p.name} />}

      {p100 && (
        <Card><CardHeader><CardTitle>Per 100 {p100.basis}</CardTitle></CardHeader><CardContent className="pt-2"><NutrientTable n={p100.nutrients} keys={["energy_kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugars_g", "sodium_mg"]} /></CardContent></Card>
      )}

      <Card>
        <CardContent className="space-y-2 text-sm">
          <p><span className="text-fg-muted">Source:</span> {SOURCE_LABELS[p.sourceCode]}{p.sourceUrl && <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="ml-1 text-accent"><ExternalLink className="inline h-3.5 w-3.5" /></a>}</p>
          {p.retrievedAt && <p><span className="text-fg-muted">Retrieved:</span> {format(parseISO(p.retrievedAt), "PPp")}</p>}
          <p><span className="text-fg-muted">Completeness:</span> {Math.round(p.completeness * 100)}% of label nutrients</p>
          {q.data.barcodes.length > 0 && <p><span className="text-fg-muted">Barcodes:</span> <span className="num">{q.data.barcodes.map((x) => x.raw_value).join(", ")}</span></p>}
          {p.ingredientsText && <p><span className="text-fg-muted">Ingredients:</span> {p.ingredientsText}</p>}
          {p.allergens && p.allergens.length > 0 && <p><span className="text-fg-muted">Allergens:</span> {p.allergens.join(", ")}</p>}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => setHistOpen(true)}><History className="h-4 w-4" /> History ({versions.data?.length ?? "…"})</Button>
        <Button variant="outline" className="text-danger" onClick={remove} loading={busy === "del"}><Trash2 className="h-4 w-4" /> Delete</Button>
      </div>

      <QuantitySheet open={logOpen} onOpenChange={setLogOpen} item={loggableFromCandidate(p)} defaultMeal={(sp.get("meal") as MealType) || undefined} date={sp.get("date") || undefined} />
      <Sheet open={histOpen} onOpenChange={setHistOpen} title="Version history" description="Every edit is kept. Past diary entries keep the values they were logged with.">
        <div className="space-y-2">
          {versions.data?.map((v) => (
            <div key={v.version} className="rounded-2xl border border-border p-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold">Version {v.version}{v.version === p.version && <Badge tone="accent" className="ml-2">current</Badge>}</p>
                {v.version !== p.version && <Button size="sm" variant="secondary" loading={busy === `rev${v.version}`} onClick={() => revert(v.version)}><RotateCcw className="h-3.5 w-3.5" /> Restore</Button>}
              </div>
              <p className="text-xs text-fg-muted">{format(parseISO(v.createdAt), "PPp")} · {SOURCE_LABELS[v.sourceCode]}{v.changeNote ? ` · ${v.changeNote}` : ""}</p>
              <p className="num mt-1 text-sm">{fmt(v.basis.nutrients.energy_kcal)} kcal · P {fmt(v.basis.nutrients.protein_g, 1)} · C {fmt(v.basis.nutrients.carbs_g, 1)} · F {fmt(v.basis.nutrients.fat_g, 1)} per {fmt(v.basis.servingSize, 2)} {v.basis.servingUnit}</p>
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div>
      <PageHeader title="Food" back="/foods" />
      <Suspense><ProductDetail id={id} /></Suspense>
    </div>
  );
}
