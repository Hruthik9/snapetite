"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { format, parseISO, subDays } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Droplets, Flame, Info, Leaf, Plus, Search, Target, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Ring } from "@/components/nutrition/visuals";
import { QuantitySheet, loggableFromCandidate, type Loggable } from "@/components/food/quantity-sheet";
import { useDaily, useDiary, useInvalidateDiary } from "@/lib/client/hooks";
import { useRange } from "../diary/range-hook";
import { api, errorMessage } from "@/lib/client/api";
import { autoFiberGoal, fiberStatus, FIBER_PRESETS, HIGH_FIBER_FOODS, summarizeFiber, topFiberSources, unknownFiberCount } from "@/lib/nutrition/fiber";
import type { FoodCandidate } from "@/lib/types";
import { cn, fmt, today } from "@/lib/utils";

interface Suggestion { productId: string; name: string; brand: string | null; fiberG: number; kcal: number | null; servingLabel: string }

function FiberPage() {
  const sp = useSearchParams();
  const date = sp.get("date") || today();
  const qc = useQueryClient();
  const invalidate = useInvalidateDiary();
  const daily = useDaily(date);
  const diary = useDiary(date);
  const from = format(subDays(parseISO(date), 13), "yyyy-MM-dd");
  const range = useRange(from, date);
  const suggestions = useQuery({ queryKey: ["fiber-suggestions"], queryFn: () => api<Suggestion[]>("/api/fiber/suggestions"), staleTime: 60_000 });
  const [item, setItem] = useState<Loggable | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const goals = daily.data?.goals ?? null;
  const goal = goals?.fiberG ?? null;
  const eaten = diary.entries.reduce((s, e) => s + (e.nutrients.fiber_g ?? 0), 0);
  const st = fiberStatus(eaten, goal);
  const sources = topFiberSources(diary.entries);
  const unknown = unknownFiberCount(diary.entries);
  const auto = autoFiberGoal(goals?.calorieTargetKcal);

  const days = useMemo(
    () => (range.data?.days ?? []).map((d) => ({ date: d.date, entries: d.entries, fiber: d.entries ? d.nutrients.fiber_g ?? 0 : null, goal: d.goal?.fiber ?? goal })),
    [range.data, goal],
  );
  const summary = summarizeFiber(days);
  const chart = days.map((d) => ({ label: format(parseISO(d.date), "EEEEE"), date: d.date, fiber: d.fiber === null ? 0 : Math.round(d.fiber * 10) / 10, hit: d.goal !== null && (d.fiber ?? 0) >= d.goal }));

  const mode: "off" | "auto" | "custom" | number = goal === null ? "off" : goal === auto ? "auto" : (FIBER_PRESETS as readonly number[]).includes(goal) ? goal : "custom";

  async function setGoal(next: number | null) {
    if (!goals) return;
    setSaving(true);
    try {
      await api("/api/goals", {
        method: "POST",
        json: {
          calorieTargetKcal: goals.calorieTargetKcal,
          proteinG: goals.proteinG,
          carbsG: goals.carbsG,
          fatG: goals.fatG,
          fiberG: next,
          sugarsG: goals.sugarsG,
          sodiumMg: goals.sodiumMg,
          method: goals.method === "calculated" ? "calculated" : "custom",
        },
      });
      setCustom(null);
      toast.success(next === null ? "Fiber goal turned off" : `Fiber goal set to ${next} g`);
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["range"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function pickSuggestion(s: Suggestion) {
    try {
      const r = await api<{ product: FoodCandidate }>(`/api/foods/${s.productId}`);
      setItem(loggableFromCandidate(r.product));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const loading = daily.isLoading || diary.isLoading;
  const isToday = date === today();

  return (
    <div>
      <PageHeader title="Fiber" back="/home" />
      <div className="space-y-4 px-5 pb-8">
        {/* Hero */}
        {loading ? (
          <Skeleton className="h-40 w-full rounded-[28px]" />
        ) : (
          <section className="flex items-center justify-between gap-4 rounded-[28px] border border-border/70 bg-card p-6 shadow-card">
            <div className="min-w-0">
              <p className="num text-[44px] font-bold leading-none tracking-tight">{st.goal === null ? fmt(st.eaten) : st.reached ? fmt(st.eaten) : fmt(st.left)}<span className="text-xl font-semibold text-fg-muted">g</span></p>
              <p className="mt-2 text-[15px] font-medium text-fg-muted">{st.goal === null ? `Fiber ${isToday ? "today" : "eaten"}` : st.reached ? "Fiber goal reached" : "Fiber to go"}</p>
              <p className="num mt-3 text-xs text-fg-subtle">{fmt(st.eaten)} g eaten{st.goal !== null ? ` · ${fmt(st.goal)} g goal` : ""}</p>
              {unknown > 0 && <p className="mt-1 text-[11px] text-warn">{unknown} item{unknown > 1 ? "s have" : " has"} no fiber data — your real total may be higher.</p>}
            </div>
            <Ring pct={st.pct} size={104} stroke={10} color="var(--fiber)">
              <Leaf className="h-7 w-7 text-fiber" />
            </Ring>
          </section>
        )}

        {/* Goal controls */}
        <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Fiber goal">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Target className="h-4 w-4" /> Daily fiber goal</p>
          {!goals && !loading ? (
            <p className="mt-2 text-sm text-fg-muted">Set your calorie goals first, then pick a fiber goal. <Link href="/goals" className="font-semibold underline underline-offset-4">Set goals</Link></p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {([["off", "Off"], ["auto", auto ? `Auto · ${auto} g` : "Auto"], ...FIBER_PRESETS.map((p) => [p, `${p} g`] as const), ["custom", "Custom"]] as const).map(([k, label]) => (
                  <button
                    key={String(k)}
                    disabled={saving || !goals}
                    aria-pressed={mode === k || (k === "custom" && custom !== null)}
                    onClick={() => (k === "off" ? setGoal(null) : k === "auto" ? auto && setGoal(auto) : k === "custom" ? setCustom(goal ? String(goal) : "") : setGoal(k as number))}
                    className={cn("tap rounded-full border px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50", (mode === k && custom === null) || (k === "custom" && custom !== null) ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {custom !== null && (
                <div className="mt-3 flex gap-2">
                  <Input aria-label="Custom fiber goal in grams" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} placeholder="g per day" />
                  <Button onClick={() => { const v = Number(custom); if (v >= 5 && v <= 100) setGoal(v); else toast.error("Enter 5–100 g"); }} loading={saving}>Save</Button>
                </div>
              )}
              <p className="mt-2 text-xs text-fg-muted">Auto uses 14 g per 1,000 kcal (Dietary Guidelines). Common targets: about 25 g for women, 38 g for men.</p>
            </>
          )}
        </section>

        {/* Trend */}
        <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Fiber trend">
          <div className="flex items-baseline justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold"><TrendingUp className="h-4 w-4" /> Last 14 days</p>
            <p className="text-xs text-fg-muted">{summary.daysLogged ? `${summary.daysHit}/${summary.daysLogged} days on goal` : "No days logged"}</p>
          </div>
          {range.isLoading ? (
            <Skeleton className="mt-3 h-36 w-full" />
          ) : (
            <div className="mt-3 h-36">
              <ResponsiveContainer>
                <BarChart data={chart} margin={{ left: -24, right: 4, top: 6 }}>
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--fg-subtle)" }} tickLine={false} axisLine={false} interval={0} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--fg-subtle)" }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip cursor={{ fill: "var(--card-muted)" }} contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 14 }} labelFormatter={(_, p) => (p?.[0]?.payload?.date ? format(parseISO(p[0].payload.date), "EEE, MMM d") : "")} formatter={(v) => [`${v} g`, "Fiber"]} />
                  {goal !== null && <ReferenceLine y={goal} stroke="var(--fiber)" strokeDasharray="4 4" />}
                  <Bar dataKey="fiber" radius={[6, 6, 6, 6]}>
                    {chart.map((c) => <Cell key={c.date} fill={c.hit ? "var(--fiber)" : "color-mix(in srgb, var(--fiber) 35%, transparent)"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="num mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-muted/60 py-2"><p className="text-lg font-bold">{fmt(summary.avg)}<span className="text-xs font-semibold text-fg-muted">g</span></p><p className="text-[11px] text-fg-muted">Daily average</p></div>
            <div className="rounded-2xl bg-muted/60 py-2"><p className="text-lg font-bold">{summary.daysHit}</p><p className="text-[11px] text-fg-muted">Days on goal</p></div>
            <div className="rounded-2xl bg-muted/60 py-2"><p className="flex items-center justify-center gap-1 text-lg font-bold"><Flame className={cn("h-4 w-4", summary.streak ? "fill-carbs text-carbs" : "text-fg-subtle")} />{summary.streak}</p><p className="text-[11px] text-fg-muted">Goal streak</p></div>
          </div>
        </section>

        {/* Sources */}
        <section aria-label="Fiber sources">
          <h2 className="mb-2 mt-2 text-lg font-bold tracking-tight">{isToday ? "Today's" : "This day's"} fiber sources</h2>
          {sources.length === 0 ? (
            <p className="rounded-[22px] border border-border/70 bg-card p-4 text-sm text-fg-muted shadow-card">Nothing with fiber logged yet{isToday ? " today" : ""}. Try one of the ideas below.</p>
          ) : (
            <div className="space-y-2">
              {sources.map((s) => (
                <div key={s.entry.id} className="rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-card">
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 truncate font-semibold">{s.entry.displayName}</p>
                    <p className="num shrink-0 text-sm font-bold text-fiber">{fmt(s.fiber, 1)} g</p>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-fiber" style={{ width: `${Math.round(s.share * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Your foods */}
        {suggestions.data && suggestions.data.length > 0 && (
          <section aria-label="High-fiber foods you eat">
            <h2 className="mb-2 mt-2 text-lg font-bold tracking-tight">From your foods</h2>
            <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
              {suggestions.data.map((s) => (
                <button key={s.productId} onClick={() => pickSuggestion(s)} className="tap w-40 shrink-0 rounded-[20px] border border-border/70 bg-card p-3 text-left shadow-card" aria-label={`Log ${s.name}`}>
                  <p className="line-clamp-2 text-sm font-semibold leading-snug">{s.name}</p>
                  <p className="num mt-1 text-xs font-bold text-fiber">{fmt(s.fiberG, 1)} g fiber</p>
                  <p className="num text-[11px] text-fg-muted">{s.servingLabel}{s.kcal !== null ? ` · ${fmt(s.kcal)} kcal` : ""}</p>
                  <span className="mt-2 inline-grid h-7 w-7 place-items-center rounded-full bg-fg text-bg"><Plus className="h-4 w-4" /></span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Ideas */}
        <section aria-label="High-fiber ideas">
          <h2 className="mb-2 mt-2 text-lg font-bold tracking-tight">High-fiber ideas</h2>
          <div className="overflow-hidden rounded-[22px] border border-border/70 bg-card shadow-card">
            {HIGH_FIBER_FOODS.map((f, i) => (
              <Link key={f.name} href={`/search?q=${encodeURIComponent(f.query)}&date=${date}`} className={cn("tap flex items-center gap-3 px-4 py-3", i > 0 && "border-t border-border/60")}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{f.name}</p>
                  <p className="num text-xs text-fg-muted">{f.serving} · ~{f.kcal} kcal</p>
                </div>
                <p className="num shrink-0 text-sm font-bold text-fiber">~{fmt(f.fiberG, 1)} g</p>
                <Search className="h-4 w-4 shrink-0 text-fg-subtle" />
              </Link>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-fg-subtle">Approximate USDA values per serving. Tap to look up exact numbers and log.</p>
        </section>

        <section className="space-y-2 rounded-[22px] bg-muted/60 p-4 text-sm">
          <p className="flex gap-2"><Droplets className="h-4 w-4 shrink-0 text-water" />Raise fiber gradually (a few grams a week) and drink more water as you do.</p>
          <p className="flex gap-2"><Info className="h-4 w-4 shrink-0 text-fg-muted" />General guidance, not medical advice — talk to a clinician if you have a digestive condition.</p>
        </section>
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => { if (!o) { setItem(null); invalidate(date); } }} item={item} date={date} />
    </div>
  );
}

export default function Page() {
  return <Suspense><FiberPage /></Suspense>;
}
