"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { DiaryTabs } from "../tabs";
import { useRange } from "../range-hook";
import { cn, fmt, today } from "@/lib/utils";

function Month() {
  const sp = useSearchParams();
  const router = useRouter();
  const date = sp.get("date") ?? today();
  const ms = startOfMonth(parseISO(date));
  const me = endOfMonth(ms);
  const from = format(ms, "yyyy-MM-dd");
  const to = format(me, "yyyy-MM-dd");
  const r = useRange(from, to);
  const byDate = new Map(r.data?.days.map((d) => [d.date, d]) ?? []);
  const cells = eachDayOfInterval({ start: startOfWeek(ms, { weekStartsOn: 1 }), end: endOfWeek(me, { weekStartsOn: 1 }) });
  return (
    <div>
      <PageHeader
        title={format(ms, "MMMM yyyy")}
        subtitle="Calories vs target"
        action={
          <div className="flex">
            <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => router.replace(`/diary/month?date=${format(addMonths(ms, -1), "yyyy-MM-dd")}`)}><ChevronLeft className="h-5 w-5" /></Button>
            <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => router.replace(`/diary/month?date=${format(addMonths(ms, 1), "yyyy-MM-dd")}`)}><ChevronRight className="h-5 w-5" /></Button>
          </div>
        }
      />
      <DiaryTabs date={date} />
      <div className="space-y-4 px-5">
        {r.isLoading ? <Skeleton className="h-80 w-full rounded-3xl" /> : (
          <Card>
            <CardContent className="p-3">
              <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-fg-muted">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((c) => {
                  const ds = format(c, "yyyy-MM-dd");
                  const d = byDate.get(ds);
                  const k = d?.nutrients.energy_kcal ?? null;
                  const ratio = d?.goal && k !== null ? k / d.goal.kcal : null;
                  const tone = !d?.entries ? "bg-muted/50" : ratio === null ? "bg-muted" : ratio > 1.1 ? "bg-fat/20 text-fat" : ratio < 0.8 ? "bg-carbs/20 text-carbs" : "bg-kcal/20 text-kcal";
                  return (
                    <Link key={ds} href={`/diary?date=${ds}`} className={cn("flex aspect-square flex-col items-center justify-center rounded-xl text-xs", tone, !isSameMonth(c, ms) && "opacity-30", ds === today() && "ring-2 ring-accent")}>
                      <span className="font-semibold">{format(c, "d")}</span>
                      <span className="num text-[10px]">{d?.entries ? fmt(k) : ""}</span>
                    </Link>
                  );
                })}
              </div>
              <div className="mt-3 flex justify-center gap-3 text-[11px] text-fg-muted">
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-kcal" />within 80–110%</span>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-carbs" />under</span>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-fat" />over</span>
              </div>
            </CardContent>
          </Card>
        )}
        {r.data && (
          <Card><CardContent className="grid grid-cols-3 text-center">
            <div><p className="num text-lg font-bold">{fmt(r.data.summary.avgCalories)}</p><p className="text-xs text-fg-muted">avg kcal</p></div>
            <div><p className="num text-lg font-bold">{r.data.summary.daysLogged}</p><p className="text-xs text-fg-muted">days logged</p></div>
            <div><p className="num text-lg font-bold">{r.data.summary.weightChangeKg === null ? "—" : `${r.data.summary.weightChangeKg > 0 ? "+" : ""}${fmt(r.data.summary.weightChangeKg, 1)} kg`}</p><p className="text-xs text-fg-muted">weight change</p></div>
          </CardContent></Card>
        )}
      </div>
    </div>
  );
}
export default function Page() {
  return <Suspense><Month /></Suspense>;
}
