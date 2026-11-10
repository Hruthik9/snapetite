"use client";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { MacroInline, SourceBadge } from "@/components/nutrition/visuals";
import { ArrowLeftRight } from "lucide-react";
import { typicalDensity, withTypicalDensity } from "@/lib/nutrition/density";
import { computeForQuantity, convertQuantity, resolveQuantity, roundNutrient, UnitConversionError } from "@/lib/nutrition/engine";
import { UNIT_LABELS, isMass, isVolume, type Unit } from "@/lib/nutrition/units";
import { logEntry } from "@/lib/client/sync";
import { errorMessage } from "@/lib/client/api";
import { useInvalidateDiary, useProfile } from "@/lib/client/hooks";
import { cn, fmt, today } from "@/lib/utils";
import { MEAL_LABELS, MEAL_TYPES, type BasisDTO, type FoodCandidate, type FoodRef, type MealType, type SourceCode, type Verification } from "@/lib/types";

export function mealForNow(d = new Date()): MealType {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 10.5) return "breakfast";
  if (h < 15) return "lunch";
  if (h >= 17 && h < 21.5) return "dinner";
  return "snack";
}

export interface Loggable {
  name: string;
  brand?: string | null;
  basis: BasisDTO;
  ref: FoodRef;
  sourceCode?: SourceCode | null;
  verification?: Verification | null;
  candidate?: FoodCandidate | null;
}

export function loggableFromCandidate(c: FoodCandidate): Loggable {
  const ref: FoodRef =
    c.origin === "personal" && c.productId
      ? { kind: "product", productId: c.productId }
      : c.sourceCode === "usda"
        ? { kind: "usda", fdcId: c.sourceRecordId! }
        : { kind: "off", code: c.sourceRecordId! };
  return { name: c.name, brand: c.brand, basis: withTypicalDensity(c.basis, c.name), ref, sourceCode: c.sourceCode, verification: c.verification, candidate: c };
}

const CANDIDATE_UNITS: Unit[] = ["serving", "g", "oz", "ml", "fl_oz", "cup", "tbsp", "tsp", "piece", "slice", "scoop", "bar", "package", "kg", "lb"];

export function availableUnits(basis: BasisDTO): Unit[] {
  const set = new Set<Unit>([...(basis.servingUnit ? [basis.servingUnit as Unit] : []), ...CANDIDATE_UNITS, ...((basis.portions ?? []).map((p) => p.unit) as Unit[])]);
  return [...set].filter((u) => {
    try {
      resolveQuantity(basis, 1, u);
      return true;
    } catch {
      return false;
    }
  });
}

interface QuantitySheetProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: Loggable | null;
  defaultMeal?: MealType;
  date?: string;
  onLogged?: () => void;
}

/** Remounts the form for every newly opened item so defaults are fresh without effect-driven resets. */
let openCounter = 0;
export function QuantitySheet(props: QuantitySheetProps) {
  const [k, setK] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setK(++openCounter);
  }
  if (!props.item) return null;
  return <QuantityForm key={k} {...props} />;
}

function QuantityForm({ open, onOpenChange, item, defaultMeal, date, onLogged }: QuantitySheetProps) {
  const invalidate = useInvalidateDiary();
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState<Unit>("serving");
  const [meal, setMeal] = useState<MealType>(() => defaultMeal ?? mealForNow());
  const [day, setDay] = useState(date ?? today());
  const [busy, setBusy] = useState(false);

  // liquids without a label density get a typical one (same rule the server applies)
  const basis = useMemo(() => (item ? withTypicalDensity(item.basis, item.name) : null), [item]);
  const units = useMemo(() => (basis ? availableUnits(basis) : []), [basis]);

  const q = Number(qty);
  const calc = useMemo(() => {
    if (!basis || !(q > 0)) return null;
    try {
      return { ok: true as const, ...computeForQuantity(basis, q, unit) };
    } catch (e) {
      return { ok: false as const, message: e instanceof UnitConversionError ? e.message : "Can't calculate" };
    }
  }, [basis, q, unit]);
  const imperial = useProfile().data?.preferences?.unit_system === "imperial";
  // drinks & dairy: offer volume and weight side by side, with a one-tap swap
  const isLiquid = Boolean(basis && item) && units.some((u) => isMass(u)) && units.some((u) => isVolume(u)) && (Boolean(basis!.assumedDensity) || isVolume(basis!.servingUnit) || Boolean(basis!.servingSizeMl) || Boolean(typicalDensity(item!.name)));
  const pillUnits = (imperial ? (["fl_oz", "cup", "ml", "oz", "g"] as Unit[]) : (["ml", "cup", "fl_oz", "g", "oz"] as Unit[])).filter((u) => units.includes(u));
  function switchUnit(to: Unit) {
    if (!basis || to === unit) return;
    try {
      if (q > 0) setQty(String(convertQuantity(basis, q, unit, to)));
    } catch {
      /* keep the amount if it can't be converted */
    }
    setUnit(to);
  }
  const swapTarget: Unit | null = !isLiquid
    ? null
    : isMass(unit)
      ? units.includes(imperial || unit === "oz" ? "fl_oz" : "ml") ? (imperial || unit === "oz" ? "fl_oz" : "ml") : null
      : isVolume(unit)
        ? units.includes(imperial || unit === "fl_oz" ? "oz" : "g") ? (imperial || unit === "fl_oz" ? "oz" : "g") : null
        : units.includes(imperial ? "fl_oz" : "ml") ? (imperial ? "fl_oz" : "ml") : null;
  const crossesDensity = Boolean(basis?.assumedDensity) && (isVolume(unit) ? isMass(basis!.servingUnit) || Boolean(basis!.servingSizeG) : isMass(unit) && isVolume(basis!.servingUnit));

  if (!item) return null;
  const servingText = item.basis.servingLabel || `${fmt(item.basis.servingSize, 2)} ${UNIT_LABELS[item.basis.servingUnit as Unit] ?? item.basis.servingUnit}`;
  const chips = unit === "serving" || unit === "package" ? [0.5, 1, 1.5, 2] : unit === "g" || unit === "ml" ? (isLiquid ? [100, 200, 250, 350] : [50, 100, 150, 200]) : unit === "fl_oz" || unit === "oz" ? [4, 8, 12, 16] : unit === "cup" ? [0.5, 1, 1.5, 2] : [0.5, 1, 2, 3];

  async function submit() {
    if (!item || !calc?.ok) return;
    setBusy(true);
    try {
      const r = await logEntry({ date: day, mealType: meal, ref: item.ref, quantity: q, unit }, item.candidate ?? { ...fakeCandidate(item) }, item.name);
      toast.success(r.queued ? "Saved offline — will sync automatically" : `Logged to ${MEAL_LABELS[meal]}`);
      invalidate(day);
      onOpenChange(false);
      onLogged?.();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={item.name} description={[item.brand, `Serving: ${servingText}`].filter(Boolean).join(" · ")}>
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-3xl bg-muted/70 px-5 py-4">
          <div>
            <p className="num text-4xl font-bold tracking-tight">{calc?.ok ? fmt(roundNutrient("energy_kcal", calc.nutrients.energy_kcal)) : "—"}<span className="ml-1 text-base font-semibold text-fg-muted">kcal</span></p>
            {calc?.ok && <MacroInline n={calc.nutrients} className="mt-1 text-sm" />}
            {calc?.ok && calc.grams !== null && unit !== "g" && <p className="mt-0.5 text-xs text-fg-subtle">≈ {fmt(calc.grams)} g</p>}
            {calc?.ok && unit === "g" && calc.ml !== null && basis?.assumedDensity && <p className="mt-0.5 text-xs text-fg-subtle">≈ {fmt(calc.ml)} ml</p>}
          </div>
          <SourceBadge source={item.sourceCode} verification={item.verification} />
        </div>

        <div className="grid grid-cols-[1fr_1.2fr] gap-3">
          <div>
            <Label htmlFor="qty">Amount</Label>
            <Input id="qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(",", "."))} className="num text-lg font-semibold" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="unit">Unit</Label>
              {swapTarget && (
                <button
                  type="button"
                  onClick={() => switchUnit(swapTarget)}
                  aria-label={`Switch to ${UNIT_LABELS[swapTarget] ?? swapTarget}`}
                  className="tap -mt-1 mb-0.5 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-fg-muted"
                >
                  <ArrowLeftRight className="h-3 w-3" />{UNIT_LABELS[swapTarget] ?? swapTarget}
                </button>
              )}
            </div>
            <NativeSelect id="unit" value={unit} onChange={(e) => switchUnit(e.target.value as Unit)}>
              {units.map((u) => (
                <option key={u} value={u}>
                  {u === "serving" ? `serving (${servingText})` : UNIT_LABELS[u] ?? u}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        {isLiquid && pillUnits.length > 1 && (
          <div className="flex gap-1.5" role="group" aria-label="Measure by">
            {pillUnits.map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => switchUnit(u)} className={cn("tap flex-1 rounded-full border py-1.5 text-xs font-semibold", unit === u ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}>
                {UNIT_LABELS[u] ?? u}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => setQty(String(c))} className={cn("num flex-1 rounded-full border py-2 text-sm font-semibold transition", Number(qty) === c ? "border-fg bg-fg text-bg" : "border-border bg-card")}>
              {c}
            </button>
          ))}
        </div>
        {calc && !calc.ok && <Alert tone="warn">{calc.message}</Alert>}
        {calc?.ok && crossesDensity && basis?.assumedDensity && (
          <p className="text-xs text-fg-subtle">Converting with a typical density for {basis.assumedDensity.label} ({basis.assumedDensity.density} g/ml).</p>
        )}

        <div>
          <Label>Meal</Label>
          <div className="grid grid-cols-4 gap-2">
            {MEAL_TYPES.map((m) => (
              <button key={m} type="button" onClick={() => setMeal(m)} className={cn("rounded-2xl border py-2.5 text-sm font-semibold", meal === m ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}>
                {MEAL_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="day">Date</Label>
          <Input id="day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <Button size="lg" className="w-full" onClick={submit} loading={busy} disabled={!calc?.ok}>
          Log {calc?.ok ? `${fmt(roundNutrient("energy_kcal", calc.nutrients.energy_kcal))} kcal` : ""}
        </Button>
      </div>
    </Sheet>
  );
}

function fakeCandidate(i: Loggable): FoodCandidate {
  return {
    key: "tmp",
    origin: i.ref.kind === "product" ? "personal" : "external",
    productId: i.ref.kind === "product" ? i.ref.productId : undefined,
    sourceCode: i.sourceCode ?? "user_entered",
    name: i.name,
    brand: i.brand,
    basis: i.basis,
    verification: i.verification ?? "user_entered",
    completeness: 1,
  };
}
