"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Loader2, ScanLine, RotateCcw, Sparkles, FileScan } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/misc";
import { FoodRow } from "@/components/food/food-search";
import { ProductForm } from "@/components/food/product-form";
import { QuantitySheet, loggableFromCandidate, type Loggable } from "@/components/food/quantity-sheet";
import { clearActiveScan } from "@/components/scan/active-scan-banner";
import { RecipeEditor, type RecipeDraft } from "@/components/food/recipe-editor";
import { useScanJob } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import type { FoodCandidate, MealType } from "@/lib/types";
import type { Nutrients } from "@/lib/nutrition/nutrients";

const STAGES: Record<string, string[]> = {
  product: ["Reading the package", "Checking your foods", "Searching databases"],
  label: ["Reading the label", "Extracting nutrients", "Checking calories vs macros"],
  meal: ["Finding foods on the plate", "Estimating portions", "Matching USDA records", "Calculating nutrition"],
  recipe: ["Reading the recipe", "Matching ingredients", "Calculating totals"],
};

function Processing({ mode, imageUrl }: { mode: string; imageUrl: string | null }) {
  const [i, setI] = useState(0);
  const stages = STAGES[mode] ?? ["Analyzing"];
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, stages.length - 1)), 2200);
    return () => clearInterval(t);
  }, [stages.length]);
  return (
    <Card className="overflow-hidden">
      {imageUrl && (
        <div className="relative aspect-[4/3] w-full bg-muted">
          <Image src={imageUrl} alt="" fill className="object-cover" unoptimized />
          <motion.div className="absolute inset-x-0 h-1 bg-accent shadow-[0_0_20px_var(--accent)]" animate={{ top: ["5%", "95%"] }} transition={{ duration: 1.8, repeat: Infinity, repeatType: "reverse" }} />
        </div>
      )}
      <CardContent className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        <div>
          <p className="font-semibold">{stages[i]}…</p>
          <p className="text-xs text-fg-muted">Usually 5–15 seconds. If you return to Home, your results card will appear there automatically.</p>
        </div>
      </CardContent>
    </Card>
  );
}

interface ProductResult {
  notFood?: boolean;
  identification: { product_name: string | null; brand: string | null; flavor: string | null; confidence: number; category: string | null; package_size: number | null; package_unit: string | null; barcode_digits: string | null };
  personal: (FoodCandidate & { score?: number })[];
  candidates: FoodCandidate[];
  needsLabel: boolean;
  message?: string;
  imageId: string;
}

interface LabelResult {
  notLabel?: boolean;
  warnings: string[];
  ocrUsed: boolean;
  ocrText: string | null;
  imageId: string;
  extraction: { unreadable_fields: string[]; confidence: number; product_name: string | null; brand: string | null };
  draft?: {
    name: string | null; brand: string | null; servingSize: number | null; servingUnit: string | null; servingLabel: string | null;
    servingSizeG: number | null; servingSizeMl: number | null; servingsPerContainer: number | null;
    portions: { unit: string; amount: number; grams?: number }[]; nutrients: Nutrients; derivedFromPer100: string[];
    ingredientsText: string | null; allergens: string[];
  };
}

export default function ScanJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sp = useSearchParams();
  const router = useRouter();
  const barcode = sp.get("barcode");
  const meal = (sp.get("meal") as MealType) || undefined;
  const date = sp.get("date") || undefined;
  const job = useScanJob<unknown>(id);
  const [item, setItem] = useState<Loggable | null>(null);
  const data = job.data;

  useEffect(() => {
    if (data?.status === "completed" && data.mode === "meal") {
      const r = data.result as { mealId?: string; notFood?: boolean };
      if (r.mealId) {
        clearActiveScan(id);
        router.replace(`/meals/${r.mealId}?new=1${meal ? `&meal=${meal}` : ""}${date ? `&date=${date}` : ""}`);
      }
    }
  }, [data, router, meal, date, id]);

  const title = data?.mode === "label" ? "Confirm label" : data?.mode === "product" ? "Product" : data?.mode === "recipe" ? "Recipe" : "Analyzing";
  const retryHref = `/scan?mode=${data?.mode === "label" ? "label" : data?.mode === "meal" ? "meal" : "product"}${barcode ? `&barcode=${barcode}` : ""}`;

  return (
    <div>
      <PageHeader title={title} back={data?.mode === "recipe" ? "/recipes/new" : "/scan"} />
      <div className="space-y-4 px-5">
        {job.isError && (
          <Card><CardContent className="space-y-3 text-center">
            <p className="text-lg font-semibold">Analysis didn&apos;t finish</p>
            <p className="text-sm text-fg-muted">{errorMessage(job.error)}</p>
            <div className="flex justify-center gap-2">
              <Button asChild><Link href={retryHref}><RotateCcw className="h-4 w-4" /> Try again</Link></Button>
              <Button variant="secondary" asChild><Link href={`/foods/new${barcode ? `?barcode=${barcode}` : ""}`}>Enter manually</Link></Button>
            </div>
          </CardContent></Card>
        )}
        {!job.isError && (!data || data.status === "processing" || data.status === "pending" || (data.status === "completed" && data.mode === "meal" && (data.result as { mealId?: string })?.mealId)) && (
          <Processing mode={data?.mode ?? "product"} imageUrl={data?.imageUrl ?? null} />
        )}
        {data?.status === "failed" && (
          <Card><CardContent className="space-y-3 text-center">
            <p className="text-lg font-semibold">Analysis didn&apos;t finish</p>
            <p className="text-sm text-fg-muted">{data.error}</p>
            <div className="flex justify-center gap-2">
              <Button asChild><Link href={retryHref}><RotateCcw className="h-4 w-4" /> Try again</Link></Button>
              <Button variant="secondary" asChild><Link href={`/foods/new${barcode ? `?barcode=${barcode}` : ""}`}>Enter manually</Link></Button>
            </div>
          </CardContent></Card>
        )}

        {data?.status === "completed" && data.mode === "product" && <ProductView r={data.result as ProductResult} imageUrl={data.imageUrl} onLog={setItem} barcode={barcode} meal={meal} date={date} />}
        {data?.status === "completed" && data.mode === "label" && <LabelView r={data.result as LabelResult} imageUrl={data.imageUrl} barcode={barcode} meal={meal} date={date} />}
        {data?.status === "completed" && data.mode === "meal" && (data.result as { notFood?: boolean }).notFood && (
          <Alert tone="warn" title="No food found">We couldn&apos;t see food in that photo. <Link className="font-semibold underline" href="/scan?mode=meal">Try again</Link></Alert>
        )}
        {data?.status === "completed" && data.mode === "recipe" && (
          (data.result as { notRecipe?: boolean }).notRecipe
            ? <Alert tone="warn" title="No recipe found">Try a clearer photo, a different URL, or type the ingredients.</Alert>
            : <RecipeEditor draft={data.result as RecipeDraft} />
        )}
        {data?.provider && <p className="text-center text-[11px] text-fg-subtle"><Sparkles className="mr-1 inline h-3 w-3" />Recognized by {data.provider} · nutrition from databases & your foods</p>}
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => { if (!o) { setItem(null); clearActiveScan(id); } }} item={item} defaultMeal={meal} date={date} />
    </div>
  );
}

function ProductView({ r, imageUrl, onLog, barcode, meal, date }: { r: ProductResult; imageUrl: string | null; onLog: (l: Loggable) => void; barcode: string | null; meal?: string; date?: string }) {
  const [saving, setSaving] = useState<string | null>(null);
  const idf = r.identification;
  const labelHref = `/scan?mode=label${barcode ?? idf.barcode_digits ? `&barcode=${barcode ?? idf.barcode_digits}` : ""}&name=${encodeURIComponent(idf.product_name ?? "")}&brand=${encodeURIComponent(idf.brand ?? "")}${meal ? `&meal=${meal}` : ""}${date ? `&date=${date}` : ""}`;
  if (r.notFood) return <Alert tone="warn" title="This doesn't look like a food product">Try photographing the front of the package, or use Barcode mode.</Alert>;
  async function save(c: FoodCandidate) {
    setSaving(c.key);
    try {
      await api("/api/foods/import", { method: "POST", json: { ref: c.sourceCode === "usda" ? { kind: "usda", fdcId: c.sourceRecordId } : { kind: "off", code: c.sourceRecordId }, saveToLibrary: true } });
      toast.success("Saved to My Foods");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  }
  return (
    <>
      <Card>
        <CardContent className="flex gap-4">
          {imageUrl && <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-muted"><Image src={imageUrl} alt="" fill className="object-cover" unoptimized /></div>}
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Identified</p>
            <p className="text-lg font-bold leading-tight">{idf.product_name ?? "Unknown product"}</p>
            <p className="text-sm text-fg-muted">{[idf.brand, idf.flavor, idf.package_size ? `${idf.package_size} ${idf.package_unit ?? ""}` : null].filter(Boolean).join(" · ")}</p>
            <Badge tone={idf.confidence >= 0.75 ? "accent" : "warn"} className="mt-1">{Math.round(idf.confidence * 100)}% confident</Badge>
          </div>
        </CardContent>
      </Card>
      {r.personal.length > 0 && (
        <Card><CardContent className="p-3">
          <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wider text-fg-muted">From your foods</p>
          {r.personal.map((c) => <FoodRow key={c.key} c={c} onClick={() => onLog(loggableFromCandidate(c))} right={c.score ? <p className="text-[10px] text-fg-subtle">{Math.round(c.score * 100)}% match</p> : null} />)}
        </CardContent></Card>
      )}
      {r.candidates.length > 0 && (
        <Card><CardContent className="space-y-2 p-3">
          <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wider text-fg-muted">Possible database matches</p>
          {r.candidates.map((c) => (
            <div key={c.key} className="rounded-2xl border border-border/60 p-1">
              <FoodRow c={c} onClick={() => onLog(loggableFromCandidate(c))} />
              <div className="flex gap-2 px-2 pb-2">
                <Button size="sm" className="flex-1" onClick={() => onLog(loggableFromCandidate(c))}>Log</Button>
                <Button size="sm" variant="secondary" className="flex-1" loading={saving === c.key} onClick={() => save(c)}>Save to My Foods</Button>
              </div>
            </div>
          ))}
        </CardContent></Card>
      )}
      <Card><CardContent className="space-y-3 text-center">
        {r.needsLabel && <p className="text-sm">{r.message}</p>}
        <Button size="lg" variant={r.needsLabel ? "primary" : "secondary"} className="w-full" asChild>
          <Link href={labelHref}><FileScan className="h-5 w-5" /> {r.needsLabel ? "Scan nutrition label" : "Not right? Scan the label"}</Link>
        </Button>
      </CardContent></Card>
    </>
  );
}

function LabelView({ r, imageUrl, barcode, meal, date }: { r: LabelResult; imageUrl: string | null; barcode: string | null; meal?: string; date?: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  if (r.notLabel || !r.draft) {
    return (
      <Alert tone="warn" title="No nutrition label found">
        Fill the frame with the Nutrition Facts panel and avoid glare. <Link className="font-semibold underline" href={`/scan?mode=label${barcode ? `&barcode=${barcode}` : ""}`}>Retake</Link>
      </Alert>
    );
  }
  const d = r.draft;
  return (
    <>
      <Alert tone="info" title="Check every value against the package">
        Values were transcribed from your photo{r.ocrUsed ? " (OCR + AI)" : " (AI vision)"}. Nothing is saved until you confirm.
      </Alert>
      {r.warnings.map((w, i) => <Alert key={i} tone="warn">{w}</Alert>)}
      <ProductForm
        mode="label"
        draft={{
          ...d,
          name: d.name || sp.get("name") || "",
          brand: d.brand || sp.get("brand") || "",
          barcodes: barcode ? [barcode] : [],
          imageId: r.imageId,
          imageUrl,
          ocrText: r.ocrText,
        }}
        highlight={r.extraction.unreadable_fields}
        derived={d.derivedFromPer100}
        submitLabel="Confirm & save"
        onSaved={({ productId }) => router.replace(`/foods/${productId}?log=1${meal ? `&meal=${meal}` : ""}${date ? `&date=${date}` : ""}`)}
      />
      <Link href={`/scan?mode=label${barcode ? `&barcode=${barcode}` : ""}`} className="block pb-4 text-center text-sm font-semibold text-accent"><ScanLine className="mr-1 inline h-4 w-4" />Retake photo</Link>
    </>
  );
}
