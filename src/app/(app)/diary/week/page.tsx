"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { addDays, endOfWeek, format, parseISO, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton, StatTileWrap } from "./parts";
import { DiaryTabs } from "../tabs";
import { useRange } from "../range-hook";
import { fmt, today, cn } from "@/lib/utils";

function Week() {
  const sp = useSearchParams();
  const router = useRouter();
  const date = sp.get("date") ?? today();
  const start = format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const end = format(endOfWeek(parseISO(date), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const r = useRange(start, end);
  const max = Math.max(1, ...(r.data?.days.map((d) => Math.max(d.nutrients.energy_kcal ?? 0, d.goal?.kcal ?? 0)) ?? [1]));
  return (
    <div>
      <PageHeader
        title="Week"
        subtitle={`${format(parseISO(start), "MMM d")} – ${format(parseISO(end), "MMM d")}`}
        action={
          <div className="flex">
            <Button variant="ghost" size="icon" aria-label="Previous week" onClick={() => router.replace(`/diary/week?date=${format(addDays(parseISO(start), -7), "yyyy-MM-dd")}`)}><ChevronLeft className="h-5 w-5" /></Button>
            <Button variant="ghost" size="icon" aria-label="Next week" onClick={() => router.replace(`/diary/week?date=${format(addDays(parseISO(start), 7), "yyyy-MM-dd")}`)}><ChevronRight className="h-5 w-5" /></Button>
          </div>
        }
      />
      <DiaryTabs date={date} />
      <div className="space-y-4 px-5">
        {r.isLoading ? <Skeleton /> : r.data && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatTileWrap label="Avg kcal" value={fmt(r.data.summary.avgCalories)} />
              <StatTileWrap label="Avg protein" value={`${fmt(r.data.summary.avgProtein)} g`} />
              <StatTileWrap label="On target" value={r.data.summary.calorieAdherencePct === null ? "—" : `${Math.round(r.data.summary.calorieAdherencePct * 100)}%`} />
              <StatTileWrap label="Days logged" value={`${r.data.summary.daysLogged}/7`} />
            </div>
            <Card>
              <CardContent className="space-y-2">
                {r.data.days.map((d) => {
                  const k = d.nutrients.energy_kcal ?? 0;
                  const over = d.goal && k > d.goal.kcal * 1.1;
                  return (
                    <Link key={d.date} href={`/diary?date=${d.date}`} className="grid grid-cols-[3.2rem_1fr_4.5rem] items-center gap-3 rounded-xl py-1.5 active:bg-muted">
                      <span className="text-sm font-semibold">{format(parseISO(d.date), "EEE")}<span className="block text-xs font-normal text-fg-muted">{format(parseISO(d.date), "d")}</span></span>
                      <span className="relative h-7 overflow-hidden rounded-lg bg-muted">
                        <span className={cn("absolute inset-y-0 left-0 rounded-lg", over ? "bg-fat" : "bg-kcal")} style={{ width: `${(k / max) * 100}%` }} />
                        {d.goal && <span className="absolute inset-y-0 w-0.5 bg-fg/60" style={{ left: `${(d.goal.kcal / max) * 100}%` }} />}
                      </span>
                      <span className="num text-right text-sm"><b>{d.entries ? fmt(k) : "—"}</b><span className="block text-[11px] text-fg-muted">P {fmt(d.nutrients.protein_g)}g</span></span>
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
            <Card><CardContent className="grid grid-cols-3 text-center">
              <div><p className="num text-lg font-bold text-protein">{fmt(r.data.summary.avgProtein)}g</p><p className="text-xs text-fg-muted">avg protein</p></div>
              <div><p className="num text-lg font-bold text-carbs">{fmt(r.data.summary.avgCarbs)}g</p><p className="text-xs text-fg-muted">avg carbs</p></div>
              <div><p className="num text-lg font-bold text-fat">{fmt(r.data.summary.avgFat)}g</p><p className="text-xs text-fg-muted">avg fat</p></div>
            </CardContent></Card>
          </>
        )}
      </div>
    </div>
  );
}
export default function Page() {
  return <Suspense><Week /></Suspense>;
}
