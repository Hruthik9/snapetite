"use client";
import { use, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FileScan, Pencil, Plus, ScanLine, AlertTriangle, BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/misc";
import { FoodRow } from "@/components/food/food-search";
import { QuantitySheet, loggableFromCandidate, type Loggable } from "@/components/food/quantity-sheet";
import { MacroInline, SourceBadge } from "@/components/nutrition/visuals";
import { api, ApiClientError, errorMessage } from "@/lib/client/api";
import { cachedFoods } from "@/lib/client/offline-db";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import { NUTRIENT_META } from "@/lib/nutrition/nutrients";
import { fmt } from "@/lib/utils";
import type { BarcodeLookupResult, FoodCandidate, MealType } from "@/lib/types";

export default function BarcodeResultPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const sp = useSearchParams();
  const format = sp.get("format");
  const meal = (sp.get("meal") as MealType) || undefined;
  const date = sp.get("date") || undefined;
  const [picked, setPicked] = useState<Loggable | null>(null);
  const [dismissedAuto, setDismissedAuto] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["barcode", code],
    queryFn: async (): Promise<BarcodeLookupResult & { offline?: boolean }> => {
      try {
        return await api<BarcodeLookupResult>("/api/scan/barcode", { method: "POST", json: { code, format } });
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 0) {
          // offline: match against foods cached on this device
          const nb = normalizeBarcode(code, format);
          const hit = nb ? (await cachedFoods()).find((f) => f.barcode && normalizeBarcode(f.barcode)?.gtin === nb.gtin) : undefined;
          return { gtin: nb?.gtin ?? code, barcode: code, personal: hit ?? null, candidates: [], conflicts: [], needsLabel: !hit, offline: true };
        }
        throw e;
      }
    },
    retry: false,
  });

  // repeat scan of a saved product: jump straight to quantity
  const auto = q.data?.personal && !dismissedAuto ? loggableFromCandidate(q.data.personal) : null;
  const item = picked ?? auto;
  const setItem = (l: Loggable | null) => {
    if (!l) setDismissedAuto(true);
    setPicked(l);
  };

  async function saveToLibrary(c: FoodCandidate) {
    setSaving(c.key);
    try {
      const ref = c.sourceCode === "usda" ? { kind: "usda", fdcId: c.sourceRecordId } : { kind: "off", code: c.sourceRecordId };
      const r = await api<{ productId: string }>("/api/foods/import", { method: "POST", json: { ref, saveToLibrary: true } });
      toast.success("Saved to My Foods — next scan will be instant");
      q.refetch();
      return r.productId;
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  const labelHref = `/scan?mode=label&barcode=${encodeURIComponent(code)}${meal ? `&meal=${meal}` : ""}${date ? `&date=${date}` : ""}`;
  const d = q.data;
  const name = (k: string) => d?.candidates.find((c) => c.key === k);

  return (
    <div>
      <PageHeader title="Product" subtitle={<span className="num">Barcode {code}</span>} back="/scan" />
      <div className="space-y-4 px-5">
        {q.isLoading && (
          <Card><CardContent className="space-y-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-24 w-full" /></CardContent></Card>
        )}
        {q.isError && (
          <Alert tone="danger" title="Lookup failed">{errorMessage(q.error)}</Alert>
        )}
        {d?.offline && <Alert tone="info">You&apos;re offline — checked foods saved on this device only.</Alert>}

        {d?.personal && (
          <Card>
            <CardContent className="flex gap-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-muted">
                {d.personal.imageUrl && <Image src={d.personal.imageUrl} alt="" fill className="object-cover" unoptimized />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-accent"><BadgeCheck className="h-4 w-4" /> In your foods</p>
                <p className="truncate text-lg font-bold">{d.personal.name}</p>
                <p className="truncate text-sm text-fg-muted">{d.personal.brand}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="num font-semibold">{fmt(d.personal.basis.nutrients.energy_kcal)} kcal</span>
                  <MacroInline n={d.personal.basis.nutrients} />
                </div>
              </div>
            </CardContent>
            <div className="flex gap-2 px-5 pb-5">
              <Button className="flex-1" onClick={() => setItem(loggableFromCandidate(d.personal!))}><Plus className="h-4 w-4" /> Log it</Button>
              <Button variant="secondary" asChild><Link href={`/foods/${d.personal.productId}/edit`}><Pencil className="h-4 w-4" /> Edit</Link></Button>
            </div>
          </Card>
        )}

        {d && !d.personal && d.needsLabel && (
          <Card className="overflow-hidden">
            <CardContent className="space-y-3 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent"><FileScan className="h-7 w-7" /></div>
              <p className="text-lg font-bold">Scan the label once</p>
              <p className="text-sm text-fg-muted">{d.message ?? "We couldn't find verified nutrition information for this product. Scan the nutrition facts label once to save it."}</p>
              <Button size="lg" className="w-full" asChild><Link href={labelHref}><ScanLine className="h-5 w-5" /> Scan nutrition label</Link></Button>
              <Link href={`/foods/new?barcode=${code}`} className="block text-sm font-semibold text-accent">Or enter it manually</Link>
            </CardContent>
          </Card>
        )}

        {d && d.conflicts.length > 0 && (
          <Alert tone="warn" title="Sources disagree">
            {d.conflicts.map((c, i) => (
              <p key={i}>
                {name(c.a)?.sourceCode === "usda" ? "USDA" : "Open Food Facts"} vs {name(c.b)?.sourceCode === "usda" ? "USDA" : "Open Food Facts"} (per 100 g):{" "}
                {c.fields.map((f) => `${NUTRIENT_META[f.key as keyof typeof NUTRIENT_META].short} ${fmt(f.a, 1)} vs ${fmt(f.b, 1)}`).join(", ")}. Pick the one matching your package, or scan the label.
              </p>
            ))}
          </Alert>
        )}

        {d && !d.personal && d.candidates.length > 0 && (
          <Card>
            <CardContent className="space-y-1 p-3">
              <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wider text-fg-muted">Found in databases</p>
              {d.candidates.map((c) => (
                <div key={c.key} className="rounded-2xl border border-border/60 p-1">
                  <FoodRow c={c} onClick={() => setItem(loggableFromCandidate(c))} />
                  {c.completeness < 0.5 && <p className="flex items-center gap-1 px-2 pb-1 text-xs text-warn"><AlertTriangle className="h-3.5 w-3.5" /> Incomplete record ({Math.round(c.completeness * 100)}% of label nutrients)</p>}
                  <div className="flex gap-2 px-2 pb-2">
                    <Button size="sm" className="flex-1" onClick={() => setItem(loggableFromCandidate(c))}>Log</Button>
                    <Button size="sm" variant="secondary" className="flex-1" loading={saving === c.key} onClick={() => saveToLibrary(c)}>Save to My Foods</Button>
                  </div>
                </div>
              ))}
              <div className="px-2 pt-2 text-center">
                <Link href={labelHref} className="text-sm font-semibold text-accent">Values don&apos;t match my package? Scan the label</Link>
              </div>
            </CardContent>
          </Card>
        )}
        {d?.personal && <div className="flex items-center justify-center gap-2 text-xs text-fg-muted"><SourceBadge source={d.personal.sourceCode} verification={d.personal.verification} /> v{d.personal.version}</div>}
        <Button variant="ghost" className="w-full" asChild><Link href="/scan"><ScanLine className="h-4 w-4" /> Scan another</Link></Button>
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => !o && setItem(null)} item={item} defaultMeal={meal} date={date} />
    </div>
  );
}
