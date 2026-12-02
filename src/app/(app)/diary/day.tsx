"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Copy, MoreHorizontal, Plus, CloudUpload, BookOpen } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton, EmptyState, Alert } from "@/components/ui/misc";
import { MacroInline } from "@/components/nutrition/visuals";
import { EntrySheet } from "@/components/food/entry-sheet";
import { ActiveScanBanner } from "@/components/scan/active-scan-banner";
import { DiaryTabs } from "./tabs";
import { totalsOf, useDaily, useDiary, useInvalidateDiary } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { fmt, today } from "@/lib/utils";
import { MEAL_LABELS, MEAL_TYPES, type DiaryEntry, type MealType } from "@/lib/types";

export function DiaryDay() {
  const sp = useSearchParams();
  const router = useRouter();
  const date = sp.get("date") ?? today();
  const diary = useDiary(date);
  const daily = useDaily(date);
  const invalidate = useInvalidateDiary();
  const [edit, setEdit] = useState<DiaryEntry | null>(null);
  const go = (d: string) => router.replace(`/diary?date=${d}`);
  const yesterday = format(addDays(parseISO(date), -1), "yyyy-MM-dd");
  const totals = totalsOf(diary.entries);
  const g = daily.data?.goals;

  async function copy(fromMeal: MealType | null, toMeal: MealType | null) {
    try {
      const r = await api<{ copied: number }>("/api/diary/copy", { method: "POST", json: { fromDate: yesterday, toDate: date, fromMeal, toMeal } });
      toast.success(r.copied ? `Copied ${r.copied} ${r.copied === 1 ? "entry" : "entries"} from yesterday` : "Nothing to copy from yesterday");
      invalidate(date);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div>
      <PageHeader
        title="Diary"
        subtitle={format(parseISO(date), "EEEE, MMMM d")}
        action={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => go(yesterday)}><ChevronLeft className="h-5 w-5" /></Button>
            <Button variant="ghost" size="sm" onClick={() => go(today())} disabled={date === today()}>Today</Button>
            <Button variant="ghost" size="icon" aria-label="Next day" onClick={() => go(format(addDays(parseISO(date), 1), "yyyy-MM-dd"))}><ChevronRight className="h-5 w-5" /></Button>
          </div>
        }
      />
      <DiaryTabs date={date} />
      <div className="space-y-4 px-5">
        <ActiveScanBanner />
        <Card className="grid grid-cols-4 divide-x divide-border p-0 text-center">
          {[
            { l: "kcal", v: totals.energy_kcal, t: g?.calorieTargetKcal },
            { l: "Protein", v: totals.protein_g, t: g?.proteinG },
            { l: "Carbs", v: totals.carbs_g, t: g?.carbsG },
            { l: "Fat", v: totals.fat_g, t: g?.fatG },
          ].map((x) => (
            <div key={x.l} className="px-2 py-3.5">
              <p className="num text-lg font-bold">{fmt(x.v)}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{x.l}{x.t ? ` / ${fmt(x.t)}` : ""}</p>
            </div>
          ))}
        </Card>
        {diary.offline && <Alert tone="info">Offline — showing the last synced copy of this day.</Alert>}
        {diary.isLoading && <Skeleton className="h-40 w-full rounded-3xl" />}
        {!diary.isLoading && diary.entries.length === 0 && (
          <Card>
            <EmptyState icon={<BookOpen className="h-5 w-5" />} title="Nothing logged" body="Scan, search or copy yesterday's meals." action={<Button size="sm" variant="secondary" onClick={() => copy(null, null)}><Copy className="h-4 w-4" /> Copy yesterday</Button>} />
          </Card>
        )}
        {MEAL_TYPES.map((m) => {
          const es = diary.entries.filter((e) => e.mealType === m);
          const t = totalsOf(es);
          return (
            <section key={m} id={m} className="scroll-mt-24">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <h2 className="text-lg font-bold tracking-tight">{MEAL_LABELS[m]} <span className="num ml-1 text-sm font-semibold text-fg-muted">{es.length ? `${fmt(t.energy_kcal)} kcal` : ""}</span></h2>
                <div className="flex items-center gap-1">
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild><Button variant="ghost" size="icon-sm" aria-label={`${MEAL_LABELS[m]} options`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content align="end" className="z-50 min-w-52 rounded-2xl border border-border bg-elevated p-1.5 shadow-xl">
                        <DropdownMenu.Item onSelect={() => copy(m, m)} className="cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-muted">Copy yesterday&apos;s {MEAL_LABELS[m].toLowerCase()}</DropdownMenu.Item>
                        <DropdownMenu.Item onSelect={() => copy(null, null)} className="cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-muted">Copy all of yesterday</DropdownMenu.Item>
                        {MEAL_TYPES.filter((x) => x !== m).map((x) => (
                          <DropdownMenu.Item key={x} onSelect={async () => {
                            try {
                              const r = await api<{ copied: number }>("/api/diary/copy", { method: "POST", json: { fromDate: date, toDate: date, fromMeal: x, toMeal: m } });
                              toast.success(`Copied ${r.copied} from ${MEAL_LABELS[x]}`);
                              invalidate(date);
                            } catch (e) { toast.error(errorMessage(e)); }
                          }} className="cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-muted">Copy today&apos;s {MEAL_LABELS[x].toLowerCase()} here</DropdownMenu.Item>
                        ))}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                  <Button variant="secondary" size="icon-sm" asChild aria-label={`Add to ${MEAL_LABELS[m]}`}><Link href={`/search?meal=${m}&date=${date}`}><Plus className="h-4 w-4" /></Link></Button>
                </div>
              </div>
              <Card className="divide-y divide-border overflow-hidden">
                {es.length === 0 ? (
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/search?meal=${m}&date=${date}`} className="flex-1 px-4 py-3.5 text-sm text-fg-subtle">Add food</Link>
                    <button
                      type="button"
                      onClick={() => copy(m, m)}
                      className="tap mr-3 inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-fg-muted"
                    >
                      <Copy className="h-3 w-3" /> Copy yesterday
                    </button>
                  </div>
                ) : (
                  es.map((e) => (
                    <button key={e.id} onClick={() => setEdit(e)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{e.displayName}{e.pending && <CloudUpload className="ml-1.5 inline h-3.5 w-3.5 text-warn" aria-label="pending sync" />}</p>
                        <p className="num truncate text-xs text-fg-muted">{fmt(e.quantity, 2)} {UNIT_LABELS[e.unit as Unit] ?? e.unit}{e.quantityG && e.unit !== "g" ? ` · ${fmt(e.quantityG)} g` : ""}{e.brand ? ` · ${e.brand}` : ""}</p>
                        <MacroInline n={e.nutrients} />
                      </div>
                      <p className="num font-bold">{fmt(e.nutrients.energy_kcal)}</p>
                    </button>
                  ))
                )}
              </Card>
            </section>
          );
        })}
      </div>
      <EntrySheet entry={edit} onClose={() => setEdit(null)} />
    </div>
  );
}
