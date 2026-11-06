"use client";
import { useMemo } from "react";
import { format, parseISO, subDays } from "date-fns";
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Drumstick, Flame, Target } from "lucide-react";
import { useRange } from "@/app/(app)/diary/range-hook";
import { fmt } from "@/lib/utils";

type Day = { date: string; entries: number; nutrients: { energy_kcal: number | null; protein_g: number | null }; goal: { kcal: number; protein: number } | null };

function stats(days: Day[]) {
  const logged = days.filter((d) => d.entries > 0);
  const avg = logged.length ? logged.reduce((s, d) => s + (d.nutrients.energy_kcal ?? 0), 0) / logged.length : null;
  const withGoal = logged.filter((d) => d.goal);
  const onTarget = withGoal.filter((d) => Math.abs((d.nutrients.energy_kcal ?? 0) - d.goal!.kcal) <= d.goal!.kcal * 0.1).length;
  const proteinHit = withGoal.filter((d) => (d.nutrients.protein_g ?? 0) >= d.goal!.protein * 0.9).length;
  return { daysLogged: logged.length, avg, onTarget, proteinHit, withGoal: withGoal.length };
}

/** Last 7 days vs the 7 before — one glanceable card, computed from /api/analytics/range. */
export function WeeklyRecap({ end }: { end: string }) {
  const from = format(subDays(parseISO(end), 13), "yyyy-MM-dd");
  const r = useRange(from, end);
  const data = useMemo(() => {
    const days = (r.data?.days ?? []) as Day[];
    if (days.length < 14) return null;
    return { prev: stats(days.slice(0, 7)), cur: stats(days.slice(7)) };
  }, [r.data]);
  if (!data || data.cur.daysLogged === 0) return null;
  const { cur, prev } = data;
  const delta = cur.avg !== null && prev.avg !== null ? cur.avg - prev.avg : null;

  const tiles = [
    { Icon: Flame, label: "Avg calories", value: fmt(cur.avg), sub: delta !== null && Math.abs(delta) >= 1 ? `${delta > 0 ? "+" : "−"}${fmt(Math.abs(delta))} vs last wk` : "—", trend: delta },
    { Icon: CalendarCheck, label: "Days logged", value: `${cur.daysLogged}/7`, sub: `${prev.daysLogged}/7 last wk` },
    { Icon: Target, label: "On target", value: cur.withGoal ? `${cur.onTarget}/${cur.withGoal}` : "—", sub: "within ±10%" },
    { Icon: Drumstick, label: "Protein goal", value: cur.withGoal ? `${cur.proteinHit}/${cur.withGoal}` : "—", sub: "days ≥ 90%" },
  ];

  return (
    <section className="rounded-[22px] border border-border/70 bg-card p-5 shadow-card" aria-label="Weekly recap">
      <div className="mb-3 flex items-baseline justify-between">
        <p className="font-semibold">Your week</p>
        <p className="text-xs text-fg-muted">{format(subDays(parseISO(end), 6), "MMM d")} – {format(parseISO(end), "MMM d")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-muted/60 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><t.Icon className="h-3.5 w-3.5" />{t.label}</p>
            <p className="num mt-1 text-xl font-bold">{t.value}</p>
            <p className="num flex items-center gap-0.5 text-[11px] text-fg-subtle">
              {t.trend !== undefined && t.trend !== null && Math.abs(t.trend) >= 1 && (t.trend > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />)}
              {t.sub}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
