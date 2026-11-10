"use client";
import { useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, ListChecks, Pencil, RefreshCcw, Trash2 } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { MacroInline, NutrientTable, SourceBadge } from "@/components/nutrition/visuals";
import { api, errorMessage } from "@/lib/client/api";
import { useInvalidateDiary } from "@/lib/client/hooks";
import { availableUnits, mealForNow } from "./quantity-sheet";
import { withTypicalDensity } from "@/lib/nutrition/density";
import { computeForQuantity, convertQuantity, UnitConversionError } from "@/lib/nutrition/engine";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { cn, fmt, today, uuid } from "@/lib/utils";
import { MEAL_LABELS, MEAL_TYPES, type BasisDTO, type DiaryEntry, type MealType } from "@/lib/types";

/** Edit a diary entry: quantity/unit (rescaled from its frozen snapshot), meal, date (move), delete, recalc. */
export function EntrySheet({ entry, onClose }: { entry: DiaryEntry | null; onClose: () => void }) {
  if (!entry) return null;
  return <EntryForm key={entry.id} entry={entry} onClose={onClose} />;
}

function EntryForm({ entry, onClose }: { entry: DiaryEntry; onClose: () => void }) {
  const router = useRouter();
  const invalidate = useInvalidateDiary();
  const [qty, setQty] = useState(String(entry.quantity));
  const [unit, setUnit] = useState(entry.unit);
  const [meal, setMeal] = useState<MealType>(entry.mealType);
  const [date, setDate] = useState(entry.logDate);
  const [busy, setBusy] = useState<string | null>(null);

  // Rescale preview from the entry's own nutrients (linear in quantity for the same unit)
  const q = Number(qty);
  const basis: BasisDTO = withTypicalDensity({ servingSize: entry.quantity, servingUnit: entry.unit, servingSizeG: entry.quantityG, nutrients: entry.nutrients }, entry.displayName);
  let preview = entry.nutrients;
  let previewError: string | null = null;
  try {
    if (q > 0) preview = computeForQuantity(basis, q, unit).nutrients;
  } catch (e) {
    previewError = e instanceof UnitConversionError ? e.message : null;
  }
  const units = Array.from(new Set([entry.unit as Unit, ...availableUnits(basis)]));

  async function save(extra: Record<string, unknown> = {}) {
    if (!entry) return;
    setBusy(extra.recalculate ? "recalc" : "save");
    try {
      await api(`/api/diary/${entry.id}`, { method: "PATCH", json: { quantity: q, unit, mealType: meal, date, ...extra } });
      toast.success(extra.recalculate ? "Recalculated with current food values" : "Entry updated");
      invalidate(entry.logDate);
      if (date !== entry.logDate) invalidate(date);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    if (!entry) return;
    setBusy("delete");
    try {
      await api(`/api/diary/${entry.id}`, { method: "DELETE" });
      toast.success("Entry deleted");
      invalidate(entry.logDate);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function again() {
    setBusy("again");
    try {
      await api(`/api/diary/${entry.id}/again`, { method: "POST", json: { date: today(), mealType: mealForNow(), clientId: uuid() } });
      toast.success("Logged again for today");
      invalidate(today());
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const pending = entry.pending;
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={entry.displayName} description={entry.brand ?? undefined}>
      <div className="space-y-4">
        {pending && <Alert tone="info">This entry is waiting to sync. You can edit it once it&apos;s uploaded.</Alert>}
        <div className="flex items-center justify-between rounded-3xl bg-muted/70 px-5 py-4">
          <div>
            <p className="num text-3xl font-bold">{fmt(preview.energy_kcal)}<span className="text-sm font-semibold text-fg-muted"> kcal</span></p>
            <MacroInline n={preview} className="text-sm" />
          </div>
          <SourceBadge source={entry.sourceCode} verification={entry.verification} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount"><Input inputMode="decimal" className="num" value={qty} onChange={(e) => setQty(e.target.value.replace(",", "."))} disabled={pending} /></Field>
          <Field label="Unit"><NativeSelect value={unit} onChange={(e) => { const to = e.target.value; try { if (q > 0) setQty(String(convertQuantity(basis, q, unit, to))); } catch { /* keep amount */ } setUnit(to); }} disabled={pending}>{units.map((u) => <option key={u} value={u}>{UNIT_LABELS[u] ?? u}</option>)}</NativeSelect></Field>
        </div>
        {previewError && <Alert tone="warn">{previewError}</Alert>}
        <div className="grid grid-cols-4 gap-2">
          {MEAL_TYPES.map((m) => (
            <button key={m} type="button" disabled={pending} onClick={() => setMeal(m)} className={cn("rounded-2xl border py-2 text-sm font-semibold", meal === m ? "border-fg bg-fg text-bg" : "border-border text-fg-muted")}>{MEAL_LABELS[m]}</button>
          ))}
        </div>
        <Field label="Date" hint="Change to move this entry to another day"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={pending} /></Field>
        <Button size="lg" className="w-full" onClick={() => save()} loading={busy === "save"} disabled={pending || !(q > 0) || Boolean(previewError)}>Save</Button>
        {entry.mealId && (
          <Button
            variant="secondary"
            className="w-full"
            disabled={pending}
            onClick={() => {
              onClose();
              const servings = entry.unit === "serving" ? entry.quantity : 1;
              router.push(`/meals/${entry.mealId}?${new URLSearchParams({ entry: entry.id, date: entry.logDate, meal: entry.mealType, servings: String(servings) })}`);
            }}
          >
            <ListChecks className="h-4 w-4" /> Edit ingredients
          </Button>
        )}
        {(entry.recipeId || entry.productId) && !entry.mealId && (
          <div className="rounded-2xl bg-muted/60 p-3">
            <Button variant="secondary" className="w-full" disabled={pending} asChild>
              <Link href={entry.recipeId ? `/recipes/${entry.recipeId}/edit` : `/foods/${entry.productId}/edit`} onClick={onClose}>
                <Pencil className="h-4 w-4" /> {entry.recipeId ? "Edit recipe ingredients" : "Edit food details"}
              </Link>
            </Button>
            <p className="mt-2 text-[11px] text-fg-subtle">After editing, open this entry and tap “Use current values” to update it. Other days keep what they were logged with.</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => save({ recalculate: true })} loading={busy === "recalc"} disabled={pending || !(entry.productId || entry.recipeId || entry.mealId)}><RefreshCcw className="h-4 w-4" /> Use current values</Button>
          <Button variant="outline" className="text-danger" onClick={remove} loading={busy === "delete"} disabled={pending}><Trash2 className="h-4 w-4" /> Delete</Button>
        </div>
        <Button variant="secondary" className="w-full" onClick={again} loading={busy === "again"} disabled={pending}><Copy className="h-4 w-4" /> Log again today</Button>
        <p className="text-xs text-fg-subtle">This entry keeps the nutrition values it was logged with{entry.nutritionVersion ? ` (food version ${entry.nutritionVersion})` : ""}. “Use current values” recalculates it from the food&apos;s latest version.</p>
        <details className="rounded-2xl bg-muted/60 px-4 py-2">
          <summary className="cursor-pointer py-1 text-sm font-semibold">All nutrients</summary>
          <NutrientTable n={entry.nutrients} showUnknown={false} />
        </details>
      </div>
    </Sheet>
  );
}
