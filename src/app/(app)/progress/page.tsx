"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { format, parseISO, subDays } from "date-fns";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronRight, Download, Flag, Leaf, Scale, Target } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented, Skeleton } from "@/components/ui/misc";
import { StatTile } from "@/components/nutrition/visuals";
import { useRange } from "../diary/range-hook";
import { useProfile } from "@/lib/client/hooks";
import { KG_PER_LB } from "@/lib/utils";
import { fmt, today } from "@/lib/utils";
import { projectGoal } from "@/lib/nutrition/projection";

type Preset = "7" | "30" | "90" | "365" | "custom";
const tick = { fontSize: 11, fill: "var(--fg-muted)" };

export default function Progress() {
  const [preset, setPreset] = useState<Preset>("30");
  const [custom, setCustom] = useState({ from: format(subDays(new Date(), 13), "yyyy-MM-dd"), to: today() });
  const to = preset === "custom" ? custom.to : today();
  const from = preset === "custom" ? custom.from : format(subDays(new Date(), Number(preset) - 1), "yyyy-MM-dd");
  const r = useRange(from, to);
  const prof = useProfile();
  const p = prof.data?.profile;
  const imperial = prof.data?.preferences?.unit_system === "imperial";
  const wShow = (kg?: number | null) => (kg ? (imperial ? kg / KG_PER_LB : kg) : null);
  const wu = imperial ? "lb" : "kg";
  const bmi = p?.weight_kg && p?.height_cm ? (p.weight_kg as number) / ((p.height_cm as number) / 100) ** 2 : null;
  const bmiLabel = bmi === null ? "" : bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy" : bmi < 30 ? "Overweight" : "Obese";
  const s = r.data?.summary;
  const series = useMemo(
    () => (r.data?.days ?? []).map((d) => ({
      date: d.date,
      label: format(parseISO(d.date), preset === "365" ? "MMM" : "MMM d"),
      kcal: d.entries ? Math.round(d.nutrients.energy_kcal ?? 0) : null,
      goal: d.goal?.kcal ?? null,
      protein: d.entries ? Math.round(d.nutrients.protein_g ?? 0) : null,
      carbs: d.entries ? Math.round(d.nutrients.carbs_g ?? 0) : null,
      fat: d.entries ? Math.round(d.nutrients.fat_g ?? 0) : null,
      fiber: d.entries ? Math.round(d.nutrients.fiber_g ?? 0) : null,
      sugar: d.entries ? Math.round(d.nutrients.sugars_g ?? 0) : null,
      sodium: d.entries ? Math.round(d.nutrients.sodium_mg ?? 0) : null,
    })),
    [r.data, preset],
  );
  const goal = series.find((x) => x.goal)?.goal ?? null;
  const pie = s ? [
    { name: "Protein", value: Math.round(s.macroSplit.protein * 100), color: "var(--protein)" },
    { name: "Carbs", value: Math.round(s.macroSplit.carbs * 100), color: "var(--carbs)" },
    { name: "Fat", value: Math.round(s.macroSplit.fat * 100), color: "var(--fat)" },
  ] : [];
  const weights = (r.data?.weights ?? []).map((w) => ({ label: format(parseISO(w.date), "MMM d"), kg: w.weightKg }));
  const trendRange = useRange(format(subDays(new Date(), 41), "yyyy-MM-dd"), today());
  const latestKg = trendRange.data?.weights.at(-1)?.weightKg ?? (p?.weight_kg as number | undefined) ?? null;
  const proj = projectGoal({
    currentKg: latestKg,
    targetKg: p?.target_weight_kg as number | undefined,
    weights: (trendRange.data?.weights ?? []).map((w) => ({ date: w.date, kg: w.weightKg })),
    plannedWeeklyRateKg: p?.weekly_rate_kg as number | undefined,
  });

  return (
    <div>
      <PageHeader title="Progress" action={<Button size="sm" variant="secondary" asChild><Link href="/progress/weight"><Scale className="h-4 w-4" /> Weight</Link></Button>} />
      <div className="space-y-4 px-5">
        <Segmented value={preset} onChange={setPreset} options={[{ value: "7", label: "7D" }, { value: "30", label: "30D" }, { value: "90", label: "90D" }, { value: "365", label: "1Y" }, { value: "custom", label: "Custom" }]} />
        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />
            <Input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-[24px] border border-border/70 bg-card p-5 shadow-card">
            <p className="text-sm font-medium text-fg-muted">Current weight</p>
            <p className="num mt-1 text-[34px] font-bold leading-none">{fmt(wShow(p?.weight_kg as number), 1)}<span className="text-base font-semibold text-fg-muted"> {wu}</span></p>
            <p className="num mt-2 text-sm text-fg-muted">Goal {p?.target_weight_kg ? `${fmt(wShow(p.target_weight_kg as number), 1)} ${wu}` : "not set"}</p>
            <Button className="mt-4 w-full" asChild><Link href="/progress/weight">Log weight</Link></Button>
          </div>
          <div className="rounded-[24px] border border-border/70 bg-card p-5 shadow-card">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-medium text-fg-muted">Your BMI</p>
              {bmi !== null && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{bmiLabel}</span>}
            </div>
            <p className="num mt-1 text-[34px] font-bold leading-none">{fmt(bmi, 1)}</p>
            <div className="relative mt-5 h-2.5 rounded-full" style={{ background: "linear-gradient(90deg, var(--fat) 0%, var(--success) 30%, var(--carbs) 62%, var(--danger) 100%)" }}>
              {bmi !== null && <span className="absolute -top-1.5 h-5 w-1.5 -translate-x-1/2 rounded-full bg-fg ring-2 ring-card" style={{ left: `${Math.min(Math.max((bmi - 15) / 25, 0), 1) * 100}%` }} />}
            </div>
            <div className="mt-2 flex justify-between text-[10px] font-medium text-fg-subtle"><span>Under</span><span>Healthy</span><span>Over</span><span>Obese</span></div>
            <p className="mt-2 text-[11px] text-fg-subtle">BMI is a rough screening measure, not a diagnosis.</p>
          </div>
        </div>
        {proj && (
          <div className="flex items-center gap-4 rounded-[24px] bg-fg p-5 text-bg">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bg/10"><Flag className="h-6 w-6" /></div>
            <div className="min-w-0">
              <p className="text-sm font-medium opacity-70">Projected goal date</p>
              <p className="text-2xl font-bold leading-tight">{format(parseISO(proj.etaDate), "MMM d, yyyy")}</p>
              <p className="num mt-0.5 text-xs opacity-70">
                {proj.method === "trend" ? "At your current pace" : "At your planned pace"} of {fmt(wShow(Math.abs(proj.weeklyRateKg)), 2)} {wu}/week · ~{Math.round(proj.weeksLeft)} weeks
              </p>
            </div>
          </div>
        )}
        <Link href="/progress/accuracy" className="tap flex items-center gap-3 rounded-[24px] border border-border/70 bg-card p-4 shadow-card">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-muted"><Target className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Portion accuracy</span>
            <span className="block text-xs text-fg-muted">Weigh meals to test AI vs depth estimates</span>
          </span>
          <ChevronRight className="h-5 w-5 text-fg-subtle" />
        </Link>
        <Link href="/fiber" className="tap flex items-center gap-3 rounded-[24px] border border-border/70 bg-card p-4 shadow-card">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-muted"><Leaf className="h-5 w-5 text-fiber" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Fiber tracker</span>
            <span className="block text-xs text-fg-muted">14-day chart, goal streak &amp; high-fiber sources</span>
          </span>
          <ChevronRight className="h-5 w-5 text-fg-subtle" />
        </Link>
        {r.isLoading && <Skeleton className="h-64 w-full rounded-3xl" />}
        {s && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatTile className="bg-card shadow-card" label="Avg calories" value={fmt(s.avgCalories)} unit="kcal" />
              <StatTile className="bg-card shadow-card" label="Avg protein" value={fmt(s.avgProtein)} unit="g" />
              <StatTile className="bg-card shadow-card" label="Calorie adherence" value={s.calorieAdherencePct === null ? "—" : `${Math.round(s.calorieAdherencePct * 100)}%`} sub="days within ±10%" />
              <StatTile className="bg-card shadow-card" label="Logged" value={`${s.daysLogged}/${s.totalDays}`} unit="days" sub={s.avgMealsLogged ? `${fmt(s.avgMealsLogged, 1)} meals/day` : undefined} />
            </div>

            <Card>
              <CardHeader><CardTitle>Calories</CardTitle></CardHeader>
              <CardContent className="h-56 pt-2">
                <ResponsiveContainer>
                  <BarChart data={series} margin={{ left: -18, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} minTickGap={16} />
                    <YAxis tick={tick} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 14 }} />
                    {goal && <ReferenceLine y={goal} stroke="var(--fg-muted)" strokeDasharray="4 4" />}
                    <Bar dataKey="kcal" name="kcal" radius={[6, 6, 0, 0]}>
                      {series.map((d) => <Cell key={d.date} fill={d.goal && d.kcal && d.kcal > d.goal * 1.1 ? "var(--danger)" : "var(--fg)"} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Macros (g/day)</CardTitle></CardHeader>
              <CardContent className="h-56 pt-2">
                <ResponsiveContainer>
                  <LineChart data={series} margin={{ left: -18, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} minTickGap={16} />
                    <YAxis tick={tick} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 14 }} />
                    <Line type="monotone" dataKey="protein" stroke="var(--protein)" strokeWidth={2.5} dot={false} connectNulls />
                    <Line type="monotone" dataKey="carbs" stroke="var(--carbs)" strokeWidth={2.5} dot={false} connectNulls />
                    <Line type="monotone" dataKey="fat" stroke="var(--fat)" strokeWidth={2.5} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>Macro distribution</CardTitle></CardHeader>
                <CardContent className="flex items-center gap-4 pt-2">
                  <div className="h-32 w-32">
                    <ResponsiveContainer><PieChart><Pie data={pie} dataKey="value" innerRadius={38} outerRadius={60} strokeWidth={0}>{pie.map((p) => <Cell key={p.name} fill={p.color} />)}</Pie></PieChart></ResponsiveContainer>
                  </div>
                  <div className="space-y-1 text-sm">{pie.map((p) => <p key={p.name}><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.name} <b className="num">{p.value}%</b></p>)}<p className="text-xs text-fg-subtle">of calories from macros</p></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Daily averages</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-3 gap-2 pt-2">
                  <Link href="/fiber" aria-label="Open fiber tracker" className="tap block"><StatTile label="Fiber ›" value={fmt(s.avgFiber)} unit="g" /></Link>
                  <StatTile label="Sugar" value={fmt(s.avgSugar)} unit="g" />
                  <StatTile label="Sodium" value={fmt(s.avgSodium)} unit="mg" />
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle>Weight</CardTitle>{s.weightChangeKg !== null && <span className="num text-sm font-semibold">{s.weightChangeKg > 0 ? "+" : ""}{fmt(s.weightChangeKg, 1)} kg</span>}</CardHeader>
              <CardContent className={weights.length < 2 ? "pt-2" : "h-48 pt-2"}>
                {weights.length < 2 ? <p className="text-sm text-fg-muted">Log your weight at least twice in this period to see a trend. <Link href="/progress/weight" className="font-semibold text-accent">Log weight</Link></p> : (
                  <ResponsiveContainer>
                    <LineChart data={weights} margin={{ left: -18, right: 4 }}>
                      <CartesianGrid vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} minTickGap={16} />
                      <YAxis tick={tick} tickLine={false} axisLine={false} domain={["dataMin - 1", "dataMax + 1"]} />
                      <Tooltip contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 14 }} />
                      <Line type="monotone" dataKey="kg" stroke="var(--fg)" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {r.data!.insights.length > 0 && (
              <Card><CardHeader><CardTitle>Insights</CardTitle></CardHeader><CardContent className="space-y-3 pt-2">
                {r.data!.insights.map((i) => <div key={i.id}><p className="text-sm font-semibold">{i.title}</p><p className="text-sm text-fg-muted">{i.body}</p></div>)}
                <p className="text-[11px] text-fg-subtle">Observations from your logs, not medical advice.</p>
              </CardContent></Card>
            )}

            <Card><CardContent className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Export your data</p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" asChild><a href="/api/account/export?format=csv"><Download className="h-4 w-4" /> Diary CSV</a></Button>
                <Button size="sm" variant="secondary" asChild><a href="/api/account/export?format=json"><Download className="h-4 w-4" /> All data JSON</a></Button>
              </div>
            </CardContent></Card>
          </>
        )}
      </div>
    </div>
  );
}
