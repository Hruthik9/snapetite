"use client";
import { Suspense, use, useCallback, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Pencil, Leaf, History, AlertTriangle, Bookmark, ChevronLeft, Flame, HelpCircle, Minus, Plus, Sparkles, Drumstick, Wheat, Droplet, Info, Mic, MicOff, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Alert, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { HealthScoreBar } from "@/components/nutrition/visuals";
import { ItemsEditor, type EditableItem } from "@/components/food/items-editor";
import { mealForNow } from "@/components/food/quantity-sheet";
import { api, ApiClientError, errorMessage } from "@/lib/client/api";
import { logEntry } from "@/lib/client/sync";
import { useDictation } from "@/lib/client/use-dictation";
import { useInvalidateDiary, useProfile } from "@/lib/client/hooks";
import { PortionCheck } from "@/components/food/portion-check";
import { portionKey, usualHint } from "@/lib/nutrition/portion-accuracy";
import type { Box, ContainerType } from "@/lib/nutrition/portion-volume";
import { sumNutrients, scaleNutrients } from "@/lib/nutrition/engine";
import { healthScore } from "@/lib/nutrition/health";
import type { Nutrients } from "@/lib/nutrition/nutrients";
import { cn, fmt, today, uuid } from "@/lib/utils";
import { MEAL_LABELS, MEAL_TYPES, type MealType } from "@/lib/types";

interface MealDetail {
  id: string; name: string; notes: string | null; isSaved: boolean; imageUrl: string | null; totals: Nutrients; totalWeightG: number | null;
  items: Omit<EditableItem, "key">[];
  portionConfidence: string | null; clarifyingQuestion: string | null; referenceObject: string | null; lowConfidence: boolean;
  scanItems: { name?: string | null; range: { low: number; high: number } | null; isInferred: boolean; category?: string | null; box?: Box | null }[];
  container?: { type: ContainerType; box: Box | null } | null;
  usual?: Record<string, { grams: number; samples: number }>;
}

function MealLoader({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["meal", id], queryFn: () => api<MealDetail>(`/api/meals/${id}`), staleTime: Infinity });
  if (q.isError)
    return (
      <div className="pt-safe space-y-4 px-5 pt-6">
        <Link href="/home" aria-label="Back" className="tap -ml-2 grid h-11 w-11 place-items-center rounded-full"><ChevronLeft className="h-5 w-5" /></Link>
        <Alert tone="danger" title="Couldn't open this meal">{errorMessage(q.error)}</Alert>
        <div className="flex gap-2">
          <Button onClick={() => q.refetch()} loading={q.isFetching}>Try again</Button>
          <Button variant="secondary" asChild><Link href="/home">Go home</Link></Button>
        </div>
      </div>
    );
  if (!q.data) return <div className="space-y-3"><Skeleton className="h-[42vh] w-full rounded-none" /><div className="space-y-3 px-5"><Skeleton className="h-24 w-full" /><Skeleton className="h-32 w-full" /></div></div>;
  return <MealResult id={id} d={q.data} />;
}

const MACROS = [
  { k: "protein_g", label: "Protein", Icon: Drumstick, color: "var(--protein)" },
  { k: "carbs_g", label: "Carbs", Icon: Wheat, color: "var(--carbs)" },
  { k: "fat_g", label: "Fats", Icon: Droplet, color: "var(--fat)" },
] as const;

function MealResult({ id, d }: { id: string; d: MealDetail }) {
  const sp = useSearchParams();
  const router = useRouter();
  const invalidate = useInvalidateDiary();
  const qc = useQueryClient();
  const [items, setItems] = useState<EditableItem[]>(() => d.items.map((i, idx) => ({ ...i, key: uuid(), range: d.scanItems[idx]?.range ?? undefined, isInferred: d.scanItems[idx]?.isInferred })));
  const [name, setName] = useState(d.name);
  // edit mode: opened from a logged diary entry (?entry=<id>&servings=<n>)
  const entryId = sp.get("entry");
  const [servings, setServings] = useState(() => {
    const v = Number(sp.get("servings"));
    return Number.isFinite(v) && v > 0 ? v : 1;
  });
  const [saved, setSaved] = useState(d.isSaved);
  const [fixOpen, setFixOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meal, setMeal] = useState<MealType>(() => (sp.get("meal") as MealType) || mealForNow());
  const [correction, setCorrection] = useState("");
  const [refining, setRefining] = useState(false);
  const [question, setQuestion] = useState(d.clarifyingQuestion);
  const dict = useDictation(setCorrection);

  async function refine() {
    if (correction.trim().length < 2) return;
    dict.stop();
    setRefining(true);
    try {
      const r = await api<{ items: Omit<EditableItem, "key">[]; clarifyingQuestion: string | null; name: string }>(`/api/meals/${id}/refine`, {
        method: "POST",
        json: { correction: correction.trim(), name, items: items.map((i) => ({ name: i.name, ref: i.ref, quantity: i.quantity, unit: i.unit, preparation: i.preparation ?? null, confidence: i.confidence ?? null })) },
      });
      setItems(r.items.map((i) => ({ ...i, key: uuid() })));
      setQuestion(r.clarifyingQuestion);
      setCorrection("");
      toast.success("Updated");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRefining(false);
    }
  }
  const date = sp.get("date") || today();
  const onTotals = useCallback((_n: Nutrients, r: boolean) => setResolving(r), []);

  const plate = useMemo(() => sumNutrients(items.map((i) => i.nutrients)).totals, [items]);
  const shown = scaleNutrients(plate, servings);
  const score = healthScore(plate);
  const unresolved = items.filter((i) => i.status && i.status !== "ok");
  const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const prefs = useProfile().data?.preferences;
  const testMode = Boolean(prefs?.portion_test_mode);

  async function persist(save = saved, remember = false) {
    await api(`/api/meals/${id}`, {
      method: "PATCH",
      json: { name: name.trim() || "Meal", save, remember, items: items.map((i) => ({ name: i.name, ref: i.ref, quantity: i.quantity, unit: i.unit, preparation: i.preparation ?? null, confidence: i.confidence ?? null })) },
    });
  }

  async function done() {
    if (!items.length) return toast.error("Add at least one item");
    setBusy(true);
    try {
      await persist(saved, true);
      qc.invalidateQueries({ queryKey: ["meal", id] });
      if (entryId) {
        // update the existing diary entry from the edited ingredients (no duplicate log)
        await api(`/api/diary/${entryId}`, { method: "PATCH", json: { recalculate: true, quantity: servings, unit: "serving", mealType: meal, date } });
        toast.success("Logged meal updated");
        invalidate(date);
        router.back();
        return;
      }
      const r = await logEntry({ date, mealType: meal, ref: { kind: "meal", mealId: id }, quantity: servings, unit: "serving" }, null, name);
      toast.success(r.queued ? "Saved offline — will sync automatically" : `Logged to ${MEAL_LABELS[meal]}`);
      invalidate(date);
      router.push("/home");
    } catch (e) {
      toast.error(e instanceof ApiClientError && e.code === "needs_conversion" ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleSave() {
    try {
      await persist(!saved);
      setSaved(!saved);
      toast.success(!saved ? "Saved — find it in search" : "Removed from saved meals");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="min-h-dvh pb-36">
      <div className="relative h-[42vh] min-h-64 w-full overflow-hidden bg-muted">
        {d.imageUrl && <Image src={d.imageUrl} alt="Meal photo" fill priority className="object-cover" unoptimized />}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent" />
        <div className="pt-safe absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-3">
          <Link href="/home" aria-label="Back" className="tap grid h-11 w-11 place-items-center rounded-full bg-black/40 text-white backdrop-blur"><ChevronLeft className="h-5 w-5" /></Link>
          <p className="text-sm font-semibold text-white drop-shadow">Nutrition</p>
          <button onClick={toggleSave} aria-label={saved ? "Unsave meal" : "Save meal"} className="tap grid h-11 w-11 place-items-center rounded-full bg-black/40 text-white backdrop-blur">
            <Bookmark className={cn("h-5 w-5", saved && "fill-white")} />
          </button>
        </div>
      </div>

      <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="relative -mt-8 space-y-4 rounded-t-[32px] bg-bg px-5 pt-6">
        {entryId && (
          <Alert tone="info"><span className="flex gap-2"><Pencil className="h-4 w-4 shrink-0" />Editing a logged meal. Change ingredients or servings, then tap Update log — this diary entry is recalculated.</span></Alert>
        )}
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-card px-3 py-1 text-xs font-semibold text-fg-muted shadow-card">{time}</span>
          <div className="flex items-center gap-1 rounded-full bg-card p-1 shadow-card">
            <button aria-label="Fewer servings" onClick={() => setServings((s) => Math.max(0.5, s - 0.5))} className="tap grid h-8 w-8 place-items-center rounded-full bg-muted"><Minus className="h-4 w-4" /></button>
            <span className="num w-10 text-center text-sm font-bold" aria-live="polite">{servings}</span>
            <button aria-label="More servings" onClick={() => setServings((s) => Math.min(10, s + 0.5))} className="tap grid h-8 w-8 place-items-center rounded-full bg-muted"><Plus className="h-4 w-4" /></button>
          </div>
        </div>
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Meal name" className="h-auto border-transparent bg-transparent px-0 py-0 text-[26px] font-bold leading-tight tracking-tight focus:border-border focus:px-2" />

        <div className="flex items-center gap-4 rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-muted"><Flame className="h-6 w-6" /></div>
          <div>
            <p className="text-xs font-medium text-fg-muted">Calories</p>
            <p className="num text-[30px] font-bold leading-none">{resolving ? "…" : fmt(shown.energy_kcal)}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {MACROS.map((m) => (
            <div key={m.k} className="rounded-[20px] border border-border/70 bg-card p-3.5 shadow-card">
              <p className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><m.Icon className="h-3.5 w-3.5" style={{ color: m.color }} />{m.label}</p>
              <p className="num mt-1 text-lg font-bold">{fmt(shown[m.k])}g</p>
            </div>
          ))}
        </div>
        {shown.fiber_g !== null && (
          <p className="num flex items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-sm shadow-card" aria-label={`Fiber ${fmt(shown.fiber_g, 1)} grams`}>
            <Leaf className="h-4 w-4 text-fiber" /><span className="font-semibold">{fmt(shown.fiber_g, 1)} g fiber</span>
            {(shown.sugars_g ?? null) !== null && <span className="ml-auto text-xs text-fg-muted">{fmt(shown.sugars_g, 1)} g sugar</span>}
          </p>
        )}
        {score && <HealthScoreBar score={score.score} label={score.reasons[0] ?? score.label} />}

        {(d.lowConfidence || d.portionConfidence === "low") && (
          <Alert tone="warn"><span className="flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0" />Low confidence in portion sizes{d.referenceObject ? "" : " — no reference object was visible"}. Tap Fix results to adjust.</span></Alert>
        )}
        {question && (
          <button onClick={() => setFixOpen(true)} className="block w-full text-left">
            <Alert tone="info"><span className="flex gap-2"><HelpCircle className="h-4 w-4 shrink-0" /><span>{question} <span className="font-semibold underline underline-offset-2">Answer</span></span></span></Alert>
          </button>
        )}
        {unresolved.length > 0 && <Alert tone="warn">{unresolved.length} item{unresolved.length > 1 ? "s have" : " has"} no nutrition match yet and {unresolved.length > 1 ? "are" : "is"} excluded from totals.</Alert>}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight">Ingredients</h2>
            <button onClick={() => setFixOpen(true)} className="text-sm font-semibold underline underline-offset-4">+ Add more</button>
          </div>
          <div className="space-y-2">
            {items.map((i) => (
              <button key={i.key} onClick={() => setFixOpen(true)} className="tap flex w-full items-center justify-between rounded-2xl border border-border/70 bg-card px-4 py-3 text-left shadow-card">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{i.name}</span>
                  <span className="num text-xs text-fg-muted">{fmt(i.quantity * servings, 1)} {i.unit}{i.ref?.kind === "product" ? " · your food" : ""}{i.isInferred ? " · likely hidden" : ""}{typeof i.confidence === "number" && i.confidence < 0.6 ? " · unsure" : ""}</span>
                </span>
                <span className={cn("num shrink-0 text-sm font-bold", i.status && i.status !== "ok" && "text-warn")}>
                  {i.status && i.status !== "ok" ? "fix" : `${fmt((i.nutrients.energy_kcal ?? 0) * servings)} kcal`}
                </span>
              </button>
            )).flatMap((el, idx) => {
              const it = items[idx];
              const hint = it.unit === "g" ? usualHint(d.usual?.[portionKey(it.name)], it.quantity) : null;
              if (hint === null) return [el];
              return [
                el,
                <button
                  key={`${it.key}-usual`}
                  onClick={() => setItems((all) => all.map((x) => (x.key === it.key ? { ...x, quantity: hint } : x)))}
                  className="tap -mt-1 ml-4 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold"
                  aria-label={`Use your usual ${hint} grams of ${it.name}`}
                >
                  <History className="h-3.5 w-3.5" /> You usually have {fmt(hint)} g · Use
                </button>,
              ];
            })}
          </div>
          <p className="mt-3 flex gap-1.5 text-xs text-fg-subtle"><Info className="h-3.5 w-3.5 shrink-0" />Portions are estimated from one photo and can&apos;t see hidden oil or fillings. Nutrition comes from USDA records, calculated — not guessed by AI.</p>
        </section>

        {testMode && d.imageUrl && (
          <PortionCheck
            mealId={id}
            imageUrl={d.imageUrl}
            scanItems={d.scanItems.map((s) => ({ name: s.name ?? null, isInferred: s.isInferred, category: s.category ?? null, box: s.box ?? null }))}
            container={d.container ?? null}
            plateCm={Number(prefs?.plate_diameter_cm) || 26}
            bowlCm={Number(prefs?.bowl_diameter_cm) || 15}
          />
        )}

        <div className="grid grid-cols-4 gap-2">
          {MEAL_TYPES.map((m) => (
            <button key={m} onClick={() => setMeal(m)} className={cn("tap rounded-2xl border py-2 text-xs font-semibold", meal === m ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}>{MEAL_LABELS[m]}</button>
          ))}
        </div>
      </motion.div>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-elevated/95 px-5 pt-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl gap-3 pb-3">
          <Button variant="outline" size="lg" className="flex-1" onClick={() => setFixOpen(true)}><Sparkles className="h-5 w-5" /> Fix results</Button>
          <Button size="lg" className="flex-1" onClick={done} loading={busy} disabled={resolving || !items.length}>{entryId ? "Update log" : "Done"}</Button>
        </div>
      </div>

      <Sheet open={fixOpen} onOpenChange={setFixOpen} title="Fix results" description="Tell AI what's off, or edit items directly.">
        <div className="mb-5 rounded-[22px] border border-border bg-muted/50 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Wand2 className="h-4 w-4" /> Fix with AI</p>
          {question && <p className="mb-2 text-xs text-fg-muted">{question}</p>}
          <div className="relative">
            <Textarea
              aria-label="Describe the correction"
              value={correction}
              onChange={(e) => setCorrection(e.target.value)}
              placeholder="e.g. it was 2 eggs, not 3, and there was no butter"
              className="min-h-20 pr-12"
              maxLength={500}
            />
            {dict.supported && (
              <button type="button" onClick={dict.toggle} aria-label={dict.listening ? "Stop dictation" : "Dictate correction"} className={cn("tap absolute bottom-2.5 right-2.5 grid h-9 w-9 place-items-center rounded-full", dict.listening ? "bg-danger text-white" : "bg-fg text-bg")}>
                {dict.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
          </div>
          <Button className="mt-2 w-full" onClick={refine} loading={refining} disabled={correction.trim().length < 2 || resolving}>Apply correction</Button>
        </div>
        <ItemsEditor items={items} onChange={setItems} estimated onTotals={onTotals} />
        <Button size="lg" className="mt-4 w-full" onClick={() => setFixOpen(false)} disabled={resolving}>{resolving ? "Recalculating…" : "Update"}</Button>
      </Sheet>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><MealLoader id={id} /></Suspense>;
}
