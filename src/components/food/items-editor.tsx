"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Plus, Replace, Trash2, Loader2, Droplet } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/misc";
import { FoodSearch } from "@/components/food/food-search";
import { MacroInline, SourceBadge } from "@/components/nutrition/visuals";
import { api, errorMessage } from "@/lib/client/api";
import { emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { sumNutrients } from "@/lib/nutrition/engine";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { cn, fmt, uuid } from "@/lib/utils";
import type { FoodCandidate, FoodRef, SourceCode, Verification } from "@/lib/types";

export interface EditableItem {
  key: string;
  id?: string;
  name: string;
  ref: FoodRef | null;
  matchName?: string | null;
  quantity: number;
  unit: string;
  grams?: number | null;
  preparation?: string | null;
  confidence?: number | null;
  nutrients: Nutrients;
  status?: "ok" | "unmatched" | "needs_conversion";
  message?: string;
  portions?: { unit: string; amount: number; grams?: number }[];
  sourceCode?: string | null;
  verification?: string;
  range?: { low: number; high: number };
  isInferred?: boolean;
  originalText?: string;
  /** matched to one of the user's own foods (explicit default or library match) */
  myFood?: "default" | "library";
}

/** Free-typing number field: keeps what you type ("0.", "1.5", empty) and commits valid positive numbers. */
function QtyInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    // external change (e.g. "use usual portion") → show it
    setLast(value);
    if (Number(text.replace(",", ".")) !== value) setText(String(value));
  }
  return (
    <Input
      inputMode="decimal"
      className="num h-10 rounded-xl"
      value={text}
      aria-label="Quantity"
      onChange={(e) => {
        const t = e.target.value.replace(",", ".").replace(/[^0-9.]/g, "");
        setText(t);
        const n = Number(t);
        if (t !== "" && Number.isFinite(n) && n > 0) {
          setLast(n);
          onCommit(n);
        }
      }}
      onBlur={() => { if (!(Number(text) > 0)) setText(String(value)); }}
    />
  );
}

const BASE_UNITS: Unit[] = ["g", "oz", "ml", "cup", "tbsp", "tsp", "piece", "slice", "serving", "kg", "lb"];

export function refFromCandidate(c: FoodCandidate): FoodRef {
  if (c.origin === "personal" && c.productId) return { kind: "product", productId: c.productId };
  if (c.sourceCode === "usda") return { kind: "usda", fdcId: c.sourceRecordId! };
  return { kind: "off", code: c.sourceRecordId! };
}

const QUICK_ADDS = [
  { label: "Olive oil", query: "oil, olive", qty: 1, unit: "tbsp" },
  { label: "Butter", query: "butter, salted", qty: 1, unit: "tbsp" },
  { label: "Mayonnaise", query: "mayonnaise", qty: 1, unit: "tbsp" },
  { label: "Ketchup", query: "ketchup", qty: 1, unit: "tbsp" },
  { label: "Soy sauce", query: "soy sauce", qty: 1, unit: "tbsp" },
  { label: "Ranch", query: "ranch dressing", qty: 2, unit: "tbsp" },
];

/**
 * Editable list of components with server-side (deterministic) recalculation.
 * Every change is debounced and re-resolved by /api/items/resolve, so units, portions and
 * database matches are always computed by the same engine that persists the data.
 */
export function ItemsEditor({ items, onChange, estimated, onTotals }: { items: EditableItem[]; onChange: (items: EditableItem[]) => void; estimated: boolean; onTotals?: (n: Nutrients, resolving: boolean) => void }) {
  const [picker, setPicker] = useState<{ mode: "add" | "replace"; key?: string; preset?: (typeof QUICK_ADDS)[number] } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  });
  const sig = JSON.stringify(items.map((i) => [i.name, i.ref, i.quantity, i.unit]));

  useEffect(() => {
    const v = ++version.current;
    const t = setTimeout(async () => {
      if (!latest.current.length) return;
      setResolving(true);
      try {
        const r = await api<{ items: (Omit<EditableItem, "key"> & { grams: number | null })[] }>("/api/items/resolve", {
          method: "POST",
          json: { estimated, items: latest.current.map((i) => ({ name: i.name, ref: i.ref, quantity: i.quantity, unit: i.unit, preparation: i.preparation ?? null, confidence: i.confidence ?? null })) },
        });
        if (v !== version.current) return;
        setError(null);
        onChange(latest.current.map((it, idx) => ({ ...it, ...r.items[idx], key: it.key, range: it.range, isInferred: it.isInferred, originalText: it.originalText })));
      } catch (e) {
        if (v === version.current) setError(errorMessage(e));
      } finally {
        if (v === version.current) setResolving(false);
      }
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, estimated]);

  useEffect(() => {
    onTotals?.(sumNutrients(items.map((i) => i.nutrients)).totals, resolving);
  }, [items, resolving, onTotals]);

  const update = (key: string, patch: Partial<EditableItem>) => onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function pick(c: FoodCandidate) {
    if (!picker) return;
    if (picker.mode === "replace" && picker.key) {
      update(picker.key, { ref: refFromCandidate(c), matchName: c.name, status: "ok", myFood: c.origin === "personal" ? "library" : undefined });
    } else {
      onChange([...items, { key: uuid(), name: picker.preset?.label ?? c.name, ref: refFromCandidate(c), matchName: c.name, quantity: picker.preset?.qty ?? 100, unit: picker.preset?.unit ?? "g", nutrients: emptyNutrients(), status: "ok" }]);
    }
    setPicker(null);
  }

  return (
    <div className="space-y-3">
      {items.map((it) => {
        const units = Array.from(new Set([it.unit as Unit, ...BASE_UNITS, ...((it.portions ?? []).map((p) => p.unit) as Unit[])]));
        return (
          <div key={it.key} className={cn("rounded-3xl border bg-card p-4 shadow-card", it.status === "unmatched" || it.status === "needs_conversion" ? "border-warn/60" : "border-border/60")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Input value={it.name} onChange={(e) => update(it.key, { name: e.target.value })} className="h-9 rounded-xl border-transparent bg-transparent px-0 text-base font-semibold focus:border-border focus:px-2" aria-label="Item name" />
                <p className="truncate text-xs text-fg-muted">
                  {it.matchName ? `Matched: ${it.matchName}` : "No database match"}
                  {it.preparation ? ` · ${it.preparation}` : ""}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {it.sourceCode && <SourceBadge source={it.sourceCode as SourceCode} verification={it.verification as Verification} />}
                  {typeof it.confidence === "number" && <Badge tone={it.confidence >= 0.7 ? "neutral" : "warn"}>{Math.round(it.confidence * 100)}% sure</Badge>}
                  {it.isInferred && <Badge tone="warn">likely hidden</Badge>}
                  {(it.myFood || it.ref?.kind === "product") && <Badge tone="success">{it.myFood === "default" ? "Your default" : "Your food"}</Badge>}
                </div>
              </div>
              <div className="text-right">
                <p className="num text-lg font-bold">{fmt(it.nutrients.energy_kcal)}<span className="text-xs font-semibold text-fg-muted"> kcal</span></p>
                <MacroInline n={it.nutrients} />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-[1fr_1.1fr_auto_auto] items-center gap-2">
              <QtyInput value={it.quantity} onCommit={(n) => update(it.key, { quantity: n })} />
              <NativeSelect className="h-10 rounded-xl" value={it.unit} onChange={(e) => update(it.key, { unit: e.target.value })} aria-label="Unit">
                {units.map((u) => <option key={u} value={u}>{UNIT_LABELS[u] ?? u}</option>)}
              </NativeSelect>
              <button type="button" className="grid h-10 w-10 place-items-center rounded-xl bg-muted" onClick={() => setPicker({ mode: "replace", key: it.key })} aria-label="Replace match"><Replace className="h-4 w-4" /></button>
              <button type="button" className="grid h-10 w-10 place-items-center rounded-xl bg-muted text-danger" onClick={() => onChange(items.filter((x) => x.key !== it.key))} aria-label="Remove item"><Trash2 className="h-4 w-4" /></button>
            </div>
            {it.range && it.unit === "g" && <p className="mt-1.5 text-xs text-fg-subtle">Photo estimate {fmt(it.range.low)}–{fmt(it.range.high)} g{it.grams && it.unit !== "g" ? ` · ≈${fmt(it.grams)} g` : ""}</p>}
            {it.originalText && <p className="mt-1.5 text-xs text-fg-subtle">“{it.originalText}”</p>}
            {(it.status === "unmatched" || it.status === "needs_conversion") && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-warn"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{it.message} {it.status === "unmatched" && <button className="font-semibold underline" onClick={() => setPicker({ mode: "replace", key: it.key })}>Find match</button>}</p>
            )}
          </div>
        );
      })}

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex items-center gap-2 text-xs text-fg-muted">{resolving && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Recalculating…</>}</div>

      <button type="button" onClick={() => setPicker({ mode: "add" })} className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-border py-4 font-semibold text-fg-muted">
        <Plus className="h-5 w-5" /> Add ingredient
      </button>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {QUICK_ADDS.map((q) => (
          <button key={q.label} type="button" onClick={() => setPicker({ mode: "add", preset: q })} className="flex shrink-0 items-center gap-1 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold">
            <Droplet className="h-3.5 w-3.5" /> {q.label}
          </button>
        ))}
      </div>

      <Sheet open={Boolean(picker)} onOpenChange={(o) => !o && setPicker(null)} title={picker?.mode === "replace" ? "Replace with…" : picker?.preset ? `Add ${picker.preset.label}` : "Add ingredient"}>
        <FoodSearch key={picker?.preset?.query ?? picker?.key ?? "add"} onPick={pick} generic showActions={false} initialQuery={picker?.preset?.query ?? (picker?.key ? items.find((i) => i.key === picker.key)?.name : "")} />
      </Sheet>
    </div>
  );
}
