"use client";
import { useMemo, useState } from "react";
import Image from "next/image";
import { useForm, useFieldArray, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertTriangle, ImagePlus, Trash2, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Alert, Badge, Switch } from "@/components/ui/misc";
import { UploadButton } from "@/components/scan/camera";
import { api, ApiClientError, errorMessage, upload } from "@/lib/client/api";
import { checkEnergy } from "@/lib/nutrition/engine";
import { LABEL_KEYS, NUTRIENT_META, normalizeNutrients, type NutrientKey, type Nutrients } from "@/lib/nutrition/nutrients";
import { ALL_UNITS, UNIT_LABELS } from "@/lib/nutrition/units";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import { cn, fmt } from "@/lib/utils";
import type { SourceCode, Verification } from "@/lib/types";

const optNum = z.preprocess((v) => (v === "" || v === null || v === undefined || (typeof v === "number" && Number.isNaN(v)) ? null : Number(v)), z.number().min(0).max(100000).nullable());
const reqNum = z.preprocess((v) => (v === "" || v === null ? undefined : Number(v)), z.number({ message: "Required" }).positive("Must be > 0").max(100000));

const formSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  brand: z.string().max(120).optional(),
  flavor: z.string().max(120).optional(),
  category: z.string().max(120).optional(),
  barcodes: z.array(z.object({ code: z.string().refine((c) => !c || Boolean(normalizeBarcode(c)), "Invalid barcode") })),
  servingSize: reqNum,
  servingUnit: z.string().min(1),
  servingLabel: z.string().max(80).optional(),
  servingSizeG: optNum,
  servingSizeMl: optNum,
  servingsPerContainer: optNum,
  densityGPerMl: optNum,
  portions: z.array(z.object({ unit: z.string().min(1), amount: reqNum, grams: reqNum })),
  nutrients: z.object(Object.fromEntries(LABEL_KEYS.map((k) => [k, optNum])) as Record<NutrientKey, typeof optNum>),
  ingredientsText: z.string().max(5000).optional(),
  allergens: z.string().max(600).optional(),
  changeNote: z.string().max(300).optional(),
  labelChecked: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

export interface ProductDraft {
  name?: string | null;
  brand?: string | null;
  flavor?: string | null;
  category?: string | null;
  barcodes?: string[];
  servingSize?: number | null;
  servingUnit?: string | null;
  servingLabel?: string | null;
  servingSizeG?: number | null;
  servingSizeMl?: number | null;
  servingsPerContainer?: number | null;
  densityGPerMl?: number | null;
  portions?: { unit: string; amount: number; grams?: number }[];
  nutrients?: Partial<Nutrients>;
  ingredientsText?: string | null;
  allergens?: string[];
  imageId?: string | null;
  imageUrl?: string | null;
  ocrText?: string | null;
}

export function ProductForm({
  mode,
  draft,
  productId,
  expectedVersion,
  origin,
  highlight = [],
  derived = [],
  onSaved,
  submitLabel,
}: {
  mode: "label" | "manual" | "edit";
  draft: ProductDraft;
  productId?: string;
  expectedVersion?: number;
  origin?: { sourceCode: SourceCode; verification: Verification; sourceRecordId?: string | null; sourceUrl?: string | null };
  highlight?: string[];
  derived?: string[];
  onSaved: (r: { productId: string; version: number }) => void;
  submitLabel?: string;
}) {
  const [imageId, setImageId] = useState<string | null>(draft.imageId ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(draft.imageUrl ?? null);
  const [showAdvanced, setShowAdvanced] = useState(Boolean(draft.portions?.length || draft.densityGPerMl));
  const [busy, setBusy] = useState(false);
  const [reassign, setReassign] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema) as Resolver<FormValues>,
    defaultValues: {
      name: draft.name ?? "",
      brand: draft.brand ?? "",
      flavor: draft.flavor ?? "",
      category: draft.category ?? "",
      barcodes: (draft.barcodes?.length ? draft.barcodes : [""]).map((code) => ({ code })),
      servingSize: (draft.servingSize ?? "") as unknown as number,
      servingUnit: draft.servingUnit ?? "g",
      servingLabel: draft.servingLabel ?? "",
      servingSizeG: draft.servingSizeG ?? null,
      servingSizeMl: draft.servingSizeMl ?? null,
      servingsPerContainer: draft.servingsPerContainer ?? null,
      densityGPerMl: draft.densityGPerMl ?? null,
      portions: (draft.portions ?? []).filter((p) => p.grams).map((p) => ({ unit: p.unit, amount: p.amount, grams: p.grams! })),
      nutrients: Object.fromEntries(LABEL_KEYS.map((k) => [k, draft.nutrients?.[k] ?? null])) as FormValues["nutrients"],
      ingredientsText: draft.ingredientsText ?? "",
      allergens: (draft.allergens ?? []).join(", "),
      changeNote: "",
      labelChecked: mode === "label" || origin?.verification === "verified",
    },
  });
  const { register, handleSubmit, formState, control } = form;
  const barcodes = useFieldArray({ control, name: "barcodes" });
  const portions = useFieldArray({ control, name: "portions" });
  const watchedNutrients = useWatch({ control, name: "nutrients" });
  const labelChecked = useWatch({ control, name: "labelChecked" });
  const energy = useMemo(() => checkEnergy(normalizeNutrients(watchedNutrients as Record<string, unknown>)), [watchedNutrients]);

  async function submit(v: FormValues, reassignBarcodes = false) {
    setBusy(true);
    try {
      const verified = v.labelChecked;
      const sourceCode: SourceCode = verified ? "user_verified" : mode === "edit" && origin ? origin.sourceCode : "user_entered";
      const verification: Verification = verified ? "verified" : mode === "edit" && origin ? origin.verification : "user_entered";
      const body = {
        expectedVersion,
        name: v.name,
        brand: v.brand || null,
        flavor: v.flavor || null,
        category: v.category || null,
        ingredientsText: v.ingredientsText || null,
        allergens: v.allergens ? v.allergens.split(",").map((s) => s.trim()).filter(Boolean) : null,
        imageId,
        ocrText: draft.ocrText ?? null,
        barcodes: v.barcodes.map((b) => b.code.trim()).filter(Boolean).map((code) => ({ code })),
        replaceBarcodes: mode === "edit",
        reassignBarcodes,
        saveToLibrary: true,
        nutrition: {
          servingSize: v.servingSize,
          servingUnit: v.servingUnit,
          servingLabel: v.servingLabel || null,
          servingSizeG: v.servingSizeG,
          servingSizeMl: v.servingSizeMl,
          servingsPerContainer: v.servingsPerContainer,
          densityGPerMl: v.densityGPerMl,
          portions: v.portions,
          nutrients: v.nutrients,
          sourceCode,
          sourceRecordId: verified ? null : origin?.sourceRecordId ?? null,
          sourceUrl: verified ? null : origin?.sourceUrl ?? null,
          verification,
          confidence: null,
          changeNote: v.changeNote || (mode === "label" ? "Scanned nutrition label" : mode === "manual" ? "Created manually" : null),
        },
      };
      const r = productId
        ? await api<{ productId: string; version: number }>(`/api/foods/${productId}`, { method: "PATCH", json: body })
        : await api<{ productId: string; version: number }>("/api/foods", { method: "POST", json: body });
      toast.success(productId ? `Saved version ${r.version}` : "Saved to My Foods");
      onSaved(r);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "barcode_in_use") {
        setReassign((e.details as { productId?: string })?.productId ?? "other");
      } else if (e instanceof ApiClientError && e.code === "version_conflict") {
        toast.error("This product was changed elsewhere. Reload to see the latest version before editing.", { duration: 8000 });
      } else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function onImage(files: File[]) {
    const fd = new FormData();
    fd.append("image", files[0]);
    fd.append("kind", "product");
    try {
      const r = await upload<{ imageId: string; url: string | null }>("/api/images", fd);
      setImageId(r.imageId);
      setImageUrl(r.url);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const err = formState.errors;
  const hl = (k: string) => highlight.includes(k);

  return (
    <form onSubmit={handleSubmit((v) => submit(v))} className="space-y-4" noValidate>
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-muted">
              {imageUrl && <Image src={imageUrl} alt="" fill className="object-cover" unoptimized />}
            </div>
            <UploadButton onFile={onImage} className="flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-semibold">
              <ImagePlus className="h-4 w-4" /> {imageUrl ? "Replace photo" : "Add photo"}
            </UploadButton>
          </div>
          <Field label="Product name *" error={err.name?.message}>
            <Input {...register("name")} placeholder="Greek protein yogurt" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Brand"><Input {...register("brand")} /></Field>
            <Field label="Flavor / variant"><Input {...register("flavor")} /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-fg-muted">Barcodes</p>
            <div className="space-y-2">
              {barcodes.fields.map((f, i) => (
                <div key={f.id} className="flex gap-2">
                  <Input inputMode="numeric" className="num" placeholder="EAN / UPC" {...register(`barcodes.${i}.code`)} />
                  <Button type="button" variant="ghost" size="icon" onClick={() => barcodes.remove(i)} aria-label="Remove barcode"><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              {err.barcodes?.some?.((b) => b?.code) && <p className="text-xs text-danger">One of the barcodes is invalid</p>}
              <button type="button" className="text-sm font-semibold text-accent" onClick={() => barcodes.append({ code: "" })}>+ Add barcode</button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Serving</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Serving size *" error={err.servingSize?.message}>
              <Input inputMode="decimal" className={cn("num", hl("serving_size") && "border-warn")} {...register("servingSize")} />
            </Field>
            <Field label="Unit *">
              <NativeSelect {...register("servingUnit")}>
                {ALL_UNITS.filter((u) => u !== "serving").map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <Field label="As printed" hint="e.g. 2/3 cup (55g)"><Input {...register("servingLabel")} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Grams / serving"><Input inputMode="decimal" className="num" {...register("servingSizeG")} /></Field>
            <Field label="ml / serving"><Input inputMode="decimal" className="num" {...register("servingSizeMl")} /></Field>
            <Field label="Servings / pkg"><Input inputMode="decimal" className="num" {...register("servingsPerContainer")} /></Field>
          </div>
          <button type="button" className="text-sm font-semibold text-accent" onClick={() => setShowAdvanced((s) => !s)}>
            {showAdvanced ? "Hide" : "Show"} portions & density
          </button>
          {showAdvanced && (
            <div className="space-y-3 rounded-2xl bg-muted/60 p-3">
              <p className="flex gap-1.5 text-xs text-fg-muted"><Info className="h-4 w-4 shrink-0" /> Portions let you log by scoop, slice, cup… Density (g/ml) is required to convert between weight and volume — the app never guesses it.</p>
              {portions.fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-[1fr_0.8fr_0.9fr_auto] items-end gap-2">
                  <Field label="Unit"><NativeSelect {...register(`portions.${i}.unit`)}>{ALL_UNITS.filter((u) => !["g", "kg", "mg", "lb", "oz", "serving"].includes(u)).map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}</NativeSelect></Field>
                  <Field label="Amount"><Input inputMode="decimal" {...register(`portions.${i}.amount`)} /></Field>
                  <Field label="= grams"><Input inputMode="decimal" {...register(`portions.${i}.grams`)} /></Field>
                  <Button type="button" variant="ghost" size="icon" onClick={() => portions.remove(i)} aria-label="Remove portion"><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <button type="button" className="text-sm font-semibold text-accent" onClick={() => portions.append({ unit: "piece", amount: 1, grams: undefined as unknown as number })}>+ Add portion</button>
              <Field label="Density (g per ml)"><Input inputMode="decimal" className="num" {...register("densityGPerMl")} /></Field>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nutrition per serving</CardTitle>
          {energy.status === "ok" && <Badge tone="accent">Calories check out</Badge>}
        </CardHeader>
        <CardContent className="space-y-1">
          {energy.status === "warn" && <Alert tone="warn" className="mb-3"><span className="flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /> {energy.message}</span></Alert>}
          {LABEL_KEYS.map((k) => {
            const m = NUTRIENT_META[k];
            return (
              <label key={k} className={cn("flex items-center justify-between gap-3 border-b border-border/60 py-1.5", m.indent && "pl-4")}>
                <span className={cn("text-sm", !m.indent && "font-medium", m.indent && "text-fg-muted")}>
                  {m.label}
                  {hl(k) && <Badge tone="warn" className="ml-2">check</Badge>}
                  {derived.includes(k) && <Badge tone="info" className="ml-2">from per-100</Badge>}
                </span>
                <span className="flex items-center gap-1.5">
                  <Input inputMode="decimal" placeholder="—" className={cn("num h-10 w-24 rounded-xl text-right", hl(k) && "border-warn", formState.errors.nutrients?.[k] && "border-danger")} {...register(`nutrients.${k}` as const)} />
                  <span className="w-9 text-xs text-fg-muted">{m.unit}</span>
                </span>
              </label>
            );
          })}
          <p className="pt-2 text-xs text-fg-subtle">Leave blank if not on the label — unknown values are never treated as zero.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <Field label="Ingredients"><Textarea {...register("ingredientsText")} /></Field>
          <Field label="Allergens" hint="Comma separated"><Input {...register("allergens")} /></Field>
          {mode === "edit" && <Field label="What changed?" hint="Shown in version history"><Input {...register("changeNote")} placeholder="New formula, corrected protein…" /></Field>}
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-muted/60 p-3">
            <span className="text-sm"><b>I checked these values against the package label</b><br /><span className="text-fg-muted">Marks this product as verified (top source priority).</span></span>
            <Switch checked={labelChecked} onCheckedChange={(v) => form.setValue("labelChecked", v)} />
          </label>
        </CardContent>
      </Card>

      {reassign && (
        <Alert tone="warn" title="Barcode already used">
          <p>This barcode is linked to another product in your library.</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" type="button" onClick={handleSubmit((v) => { setReassign(null); submit(v, true); })}>Move barcode here</Button>
            <Button size="sm" type="button" variant="secondary" onClick={() => setReassign(null)}>Cancel</Button>
          </div>
        </Alert>
      )}

      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+88px)] z-10 lg:bottom-4">
        <Button type="submit" size="lg" className="w-full shadow-xl" loading={busy}>
          {submitLabel ?? (productId ? "Save changes" : "Save product")}
        </Button>
      </div>
      <p className="pb-4 text-center text-xs text-fg-subtle">{fmt(Object.values(watchedNutrients ?? {}).filter((v) => v !== null && v !== ("" as unknown)).length)} of {LABEL_KEYS.length} nutrients filled</p>
    </form>
  );
}
