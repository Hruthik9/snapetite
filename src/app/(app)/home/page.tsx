"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Droplets, Flame, Minus, Plus, ScanLine, Sparkles, Lightbulb, Drumstick, Wheat, Droplet, CloudUpload, UtensilsCrossed, ArrowDownRight, Dumbbell, MessageSquareText, Leaf, Mail, Bell, X } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/misc";
import { CalorieHero, FiberCard, MacroCard, WeekStrip } from "@/components/nutrition/visuals";
import { QuantitySheet, loggableFromCandidate, mealForNow, type Loggable } from "@/components/food/quantity-sheet";
import { EntrySheet } from "@/components/food/entry-sheet";
import { SwipeRow } from "@/components/food/swipe-row";
import { WeeklyRecap } from "@/components/nutrition/weekly-recap";
import { ActiveScanBanner } from "@/components/scan/active-scan-banner";
import { totalsOf, useDaily, useDiary, useInbox, useInvalidateDiary, useProfile } from "@/lib/client/hooks";
import { pushState } from "@/lib/client/push";
import { logEntry, logWater } from "@/lib/client/sync";
import { api, errorMessage } from "@/lib/client/api";
import { cacheFoods } from "@/lib/client/offline-db";
import { cn, fmt, today, uuid } from "@/lib/utils";
import type { DiaryEntry, FoodCandidate } from "@/lib/types";
import type { Nutrients } from "@/lib/nutrition/nutrients";

interface SavedMeal { id: string; name: string; energyKcal: number | null }

interface WeeklyResponse {
  days: { date: string; entries: number }[];
  insights: { id: string; tone: string; title: string; body: string }[];
}

export default function HomePage() {
  const router = useRouter();
  const [date, setDate] = useState(today());
  const profile = useProfile();
  const daily = useDaily(date);
  const inbox = useInbox();
  const latestNote = inbox.data?.unread ? inbox.data.messages.find((m) => !m.read) : undefined;
  const diary = useDiary(date);
  const invalidate = useInvalidateDiary();
  const [item, setItem] = useState<Loggable | null>(null);
  const [edit, setEdit] = useState<DiaryEntry | null>(null);
  const weekly = useQuery({ queryKey: ["weekly", date], queryFn: () => api<WeeklyResponse>(`/api/analytics/weekly?end=${date}`) });
  const streakQ = useQuery({
    queryKey: ["weekly", "streak"],
    queryFn: () => api<WeeklyResponse>(`/api/analytics/range?from=${new Date(Date.now() - 59 * 864e5).toLocaleDateString("en-CA")}&to=${today()}`),
    staleTime: 60_000,
  });
  const recent = useQuery({
    queryKey: ["recent-foods"],
    queryFn: async () => {
      const r = await api<{ personal: FoodCandidate[]; meals?: SavedMeal[] }>("/api/foods/search?q=&external=0");
      cacheFoods(r.personal).catch(() => {});
      return { foods: r.personal.slice(0, 10), meals: r.meals ?? [] };
    },
  });

  useEffect(() => {
    if (profile.data && !profile.data.profile?.onboarded_at) router.replace("/onboarding");
  }, [profile.data, router]);

  const totals = totalsOf(diary.entries);
  const goals = daily.data?.goals ?? null;
  const consumed = totals.energy_kcal ?? 0;
  const waterMl = (daily.data?.waterMl ?? 0) + diary.pendingWaterMl;
  const waterGoal = daily.data?.waterGoalMl ?? 2500;
  const logged = useMemo(() => {
    const s = new Set((weekly.data?.days ?? []).filter((d) => d.entries > 0).map((d) => d.date));
    if (diary.entries.length) s.add(date);
    return s;
  }, [weekly.data, diary.entries.length, date]);
  const streak = useMemo(() => {
    const days = new Map((streakQ.data?.days ?? []).map((d) => [d.date, d.entries]));
    let n = 0;
    const d = new Date();
    if (!days.get(today())) d.setDate(d.getDate() - 1); // today not logged yet doesn't break the streak
    for (;;) {
      if (!days.get(d.toLocaleDateString("en-CA"))) break;
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }, [streakQ.data]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [busyMeal, setBusyMeal] = useState<string | null>(null);
  const [showNudge, setShowNudge] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(false);

  useEffect(() => {
    let alive = true;
    const nudgeDismissed = typeof window !== "undefined" && localStorage.getItem("snapetite.nudge.reminders") === "1";
    const swipeDismissed = typeof window !== "undefined" && localStorage.getItem("snapetite.hint.swipe") === "1";
    if (!swipeDismissed) Promise.resolve().then(() => alive && setShowSwipeHint(true));
    if (!nudgeDismissed) {
      pushState().then((s) => {
        if (alive && s.kind === "off") setShowNudge(true);
      }).catch(() => {});
    }
    return () => { alive = false; };
  }, []);

  const entries = [...diary.entries].filter((e) => !hidden.has(e.id)).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));

  function deleteWithUndo(e: DiaryEntry) {
    setHidden((h) => new Set(h).add(e.id));
    const unhide = () => setHidden((h) => { const n = new Set(h); n.delete(e.id); return n; });
    const timer = setTimeout(async () => {
      try {
        await api(`/api/diary/${e.id}`, { method: "DELETE" });
        invalidate(e.logDate);
      } catch (err) {
        unhide();
        toast.error(errorMessage(err));
      }
    }, 6000);
    toast(`Deleted ${e.displayName}`, { duration: 6000, action: { label: "Undo", onClick: () => { clearTimeout(timer); unhide(); } } });
  }

  async function logAgain(e: DiaryEntry) {
    try {
      await api(`/api/diary/${e.id}/again`, { method: "POST", json: { date: today(), mealType: mealForNow(), clientId: uuid() } });
      toast.success(`Logged ${e.displayName} again`);
      invalidate(today());
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function logSavedMeal(m: SavedMeal) {
    setBusyMeal(m.id);
    try {
      const r = await logEntry({ date, mealType: mealForNow(), ref: { kind: "meal", mealId: m.id }, quantity: 1, unit: "serving" }, null, m.name);
      toast.success(r.queued ? "Saved offline — will sync" : `Logged ${m.name}`);
      invalidate(date);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyMeal(null);
    }
  }

  async function addWater(ml: number) {
    try {
      const r = await logWater(date, ml);
      if (r.queued) toast("Water saved offline");
      invalidate(date);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  async function removeWater() {
    try {
      await api(`/api/water?date=${date}`, { method: "DELETE" });
      invalidate(date);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="pt-safe">
      <header className="flex items-center justify-between px-5 pb-3 pt-4">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-fg text-bg"><ScanLine className="h-5 w-5" /></span>
          <span className="text-[22px] font-bold tracking-tight">Snapetite</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/inbox" aria-label="Inbox" className="tap relative grid h-9 w-9 place-items-center rounded-full bg-card shadow-card">
            <Mail className="h-4 w-4" />
            {(inbox.data?.unread ?? 0) > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-card" />}
          </Link>
          <div className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 shadow-card" aria-label={`${streak} day streak`}>
            <Flame className={cn("h-4 w-4", streak > 0 ? "fill-carbs text-carbs" : "text-fg-subtle")} />
            <span className="num text-sm font-bold">{streak}</span>
          </div>
        </div>
      </header>

      <div className="space-y-4 px-5">
        <ActiveScanBanner />
        {latestNote && (
          <Link href="/inbox" className="tap flex items-center gap-3 rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fg text-bg"><Mail className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-fg-muted">{inbox.data!.unread > 1 ? `${inbox.data!.unread} new notes` : "New note"} from {latestNote.coachName}</span>
              <span className="block truncate text-sm font-semibold">{latestNote.body}</span>
            </span>
          </Link>
        )}
        {showNudge && (
          <div className="flex items-center gap-3 rounded-[22px] border border-border/70 bg-card p-3.5 shadow-card">
            <Link href="/reminders" className="flex min-w-0 flex-1 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-muted"><Bell className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Turn on daily reminders</span>
                <span className="block truncate text-xs text-fg-muted">Morning nutrition tips &amp; one-tap creatine / water alerts</span>
              </span>
            </Link>
            <button
              aria-label="Dismiss reminders tip"
              onClick={() => {
                localStorage.setItem("snapetite.nudge.reminders", "1");
                setShowNudge(false);
              }}
              className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-fg-subtle"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <WeekStrip selected={date} onSelect={setDate} logged={logged} />

        {daily.isLoading && diary.isLoading ? (
          <Skeleton className="h-40 w-full rounded-[28px]" />
        ) : (
          <CalorieHero consumed={consumed} target={daily.data?.targetKcal ?? goals?.calorieTargetKcal ?? null} burned={daily.data?.activity.caloriesBurnedKcal} burnedIncluded={daily.data?.activity.addExerciseToBudget} />
        )}

        <div className="grid grid-cols-3 gap-3">
          <MacroCard kind="protein" value={totals.protein_g} target={goals?.proteinG ?? null} />
          <MacroCard kind="carbs" value={totals.carbs_g} target={goals?.carbsG ?? null} />
          <MacroCard kind="fat" value={totals.fat_g} target={goals?.fatG ?? null} />
        </div>

        <FiberCard eaten={totals.fiber_g} goal={goals?.fiberG ?? null} href={`/fiber?date=${date}`} />

        {!goals && !daily.isLoading && (
          <Link href="/goals" className="tap flex items-center justify-between rounded-[22px] bg-fg p-4 text-bg">
            <span className="text-sm font-semibold">Set your daily goals to see what&apos;s left</span>
            <ArrowDownRight className="h-5 w-5 -rotate-90" />
          </Link>
        )}

        <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5">
          {[
            { l: "Sugar", v: totals.sugars_g, u: "g", t: null },
            { l: "Sodium", v: totals.sodium_mg, u: "mg", t: goals?.sodiumMg },
          ].map((x) => (
            <div key={x.l} className="w-32 shrink-0 rounded-[20px] border border-border/70 bg-card p-3.5 shadow-card">
              <p className="num text-lg font-bold">{fmt(x.v)}<span className="text-xs font-semibold text-fg-muted">{x.u}</span></p>
              <p className="text-[12px] text-fg-muted">{x.l}{x.t ? ` · of ${fmt(x.t)}` : ""}</p>
            </div>
          ))}
          <Link href={`/exercise?date=${date}`} className="tap flex w-40 shrink-0 items-center gap-3 rounded-[20px] border border-border/70 bg-card p-3.5 shadow-card" aria-label="Log exercise">
            <Dumbbell className="h-6 w-6 shrink-0 text-protein" />
            <div className="min-w-0">
              <p className="num text-lg font-bold leading-tight">{fmt(daily.data?.activity.caloriesBurnedKcal ?? 0)}<span className="text-xs font-semibold text-fg-muted"> kcal</span></p>
              <p className="text-[12px] text-fg-muted">{daily.data?.activity.workouts?.length ? `${daily.data.activity.workouts.length} workout${daily.data.activity.workouts.length > 1 ? "s" : ""}` : "Burned · add"}</p>
            </div>
          </Link>
          <div id="water" className="flex w-56 shrink-0 scroll-mt-20 items-center gap-3 rounded-[20px] border border-border/70 bg-card p-3.5 shadow-card">
            <Droplets className="h-6 w-6 shrink-0 text-water" />
            <div className="min-w-0 flex-1">
              <p className="num text-lg font-bold leading-tight">{fmt(waterMl)}<span className="text-xs font-semibold text-fg-muted"> / {fmt(waterGoal)} ml</span></p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><motion.div className="h-full rounded-full bg-water" animate={{ width: `${Math.min(waterMl / waterGoal, 1) * 100}%` }} /></div>
            </div>
            <div className="flex flex-col gap-1">
              <button aria-label="Add 250 ml water" onClick={() => addWater(250)} className="tap grid h-7 w-7 place-items-center rounded-full bg-fg text-bg"><Plus className="h-4 w-4" /></button>
              <button aria-label="Remove last water" onClick={removeWater} disabled={waterMl <= 0} className="tap grid h-7 w-7 place-items-center rounded-full bg-muted disabled:opacity-40"><Minus className="h-4 w-4" /></button>
            </div>
          </div>
        </div>

        <section>
          <div className="mb-3 mt-2 flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight">Recently eaten</h2>
            {showSwipeHint && entries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem("snapetite.hint.swipe", "1");
                  setShowSwipeHint(false);
                }}
                className="text-[11px] text-fg-subtle"
              >
                Swipe left to delete · right to log again ×
              </button>
            )}
          </div>
          {diary.isLoading ? (
            <Skeleton className="h-24 w-full rounded-[22px]" />
          ) : entries.length === 0 ? (
            <div className="rounded-[22px] border border-border/70 bg-card p-6 text-center shadow-card">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-muted"><UtensilsCrossed className="h-5 w-5 text-fg-muted" /></div>
              <p className="font-semibold">You haven&apos;t logged any food</p>
              <p className="mx-auto mt-1 max-w-[240px] text-sm text-fg-muted">Start tracking by snapping a quick photo of your meal — tap the + button.</p>
              <Link href={`/describe?date=${date}`} className="tap mt-4 inline-flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-semibold"><MessageSquareText className="h-4 w-4" /> Or just describe it</Link>
            </div>
          ) : (
            <div className="space-y-3">
              {entries.map((e) => (
                <SwipeRow key={e.id} disabled={e.pending} onDelete={() => deleteWithUndo(e)} onAgain={() => logAgain(e)}>
                  <EntryCard e={e} onClick={() => setEdit(e)} />
                </SwipeRow>
              ))}
            </div>
          )}
        </section>

        {daily.data?.coach && (
          <section className="rounded-[22px] bg-fg p-5 text-bg">
            <p className="flex items-center gap-2 text-sm font-semibold opacity-80"><Sparkles className="h-4 w-4" /> Macro coach</p>
            <p className="mt-1.5 text-[15px] font-medium leading-snug">{daily.data.coach.message}</p>
            {daily.data.coach.suggestions.length > 0 && (
              <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
                {daily.data.coach.suggestions.map((s) => (
                  <button
                    key={s.productId}
                    onClick={async () => {
                      const food = recent.data?.foods.find((r) => r.productId === s.productId) ?? (await api<{ product: FoodCandidate }>(`/api/foods/${s.productId}`)).product;
                      setItem(loggableFromCandidate(food));
                    }}
                    className="tap w-44 shrink-0 rounded-2xl bg-bg/10 p-3 text-left"
                  >
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    <p className="num text-xs opacity-70">{fmt(s.kcal)} kcal · {fmt(s.protein, 1)}g protein</p>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-3 text-[11px] opacity-60">From your own foods. General guidance, not medical advice.</p>
          </section>
        )}

        {recent.data && recent.data.meals.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-bold tracking-tight">Saved meals</h2>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
              {recent.data.meals.map((m) => (
                <button key={m.id} onClick={() => logSavedMeal(m)} disabled={busyMeal === m.id} className="tap flex shrink-0 items-center gap-2 rounded-full border border-border/70 bg-card py-2 pl-4 pr-2 shadow-card disabled:opacity-60" aria-label={`Log ${m.name}`}>
                  <span className="max-w-40 truncate text-sm font-semibold">{m.name}</span>
                  <span className="num text-xs text-fg-muted">{fmt(m.energyKcal)} kcal</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-fg text-bg"><Plus className="h-4 w-4" /></span>
                </button>
              ))}
            </div>
          </section>
        )}

        {recent.data && recent.data.foods.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-bold tracking-tight">Your frequent foods</h2>
            <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
              {recent.data.foods.map((c) => (
                <button key={c.key} onClick={() => setItem(loggableFromCandidate(c))} className="tap w-36 shrink-0 overflow-hidden rounded-[22px] border border-border/70 bg-card text-left shadow-card">
                  <div className="relative h-20 bg-muted">
                    {c.imageUrl ? <Image src={c.imageUrl} alt="" fill sizes="144px" className="object-cover" unoptimized /> : <span className="grid h-full place-items-center text-2xl font-bold text-fg-subtle">{c.name.slice(0, 1)}</span>}
                    <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-fg text-bg"><Plus className="h-4 w-4" /></span>
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-2 text-sm font-semibold leading-snug">{c.name}</p>
                    <p className="num mt-1 flex items-center gap-1 text-xs font-semibold"><Flame className="h-3.5 w-3.5" />{fmt(c.basis.nutrients.energy_kcal)} kcal</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <WeeklyRecap end={date} />

        {weekly.data?.insights && weekly.data.insights.length > 0 && (
          <section className="rounded-[22px] border border-border/70 bg-card p-5 shadow-card">
            <div className="mb-2 flex items-center justify-between">
              <p className="flex items-center gap-2 font-semibold"><Lightbulb className="h-4 w-4 text-carbs" /> This week</p>
              <Link href="/progress" className="text-sm font-semibold underline underline-offset-4">Trends</Link>
            </div>
            <div className="space-y-3">
              {weekly.data.insights.slice(0, 3).map((i) => (
                <div key={i.id}><p className="text-sm font-semibold">{i.title}</p><p className="text-sm text-fg-muted">{i.body}</p></div>
              ))}
            </div>
          </section>
        )}
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => !o && setItem(null)} item={item} date={date} />
      <EntrySheet entry={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function MacroChip({ icon: Icon, v, color }: { icon: typeof Drumstick; v: number | null; color: string }) {
  return (
    <span className="num inline-flex items-center gap-1 text-xs font-medium text-fg-muted">
      <Icon className="h-3.5 w-3.5" style={{ color }} />
      {fmt(v)}g
    </span>
  );
}

function EntryCard({ e, onClick }: { e: DiaryEntry; onClick: () => void }) {
  const n: Nutrients = e.nutrients;
  const time = new Date(e.loggedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <button onClick={onClick} className="tap flex w-full items-stretch gap-3 overflow-hidden rounded-[22px] border border-border/70 bg-card p-2 text-left shadow-card">
      <div className="relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-2xl bg-muted">
        {e.imageUrl ? (
          <Image src={e.imageUrl} alt="" fill sizes="84px" className="object-cover" unoptimized />
        ) : (
          <span className="grid h-full place-items-center text-2xl font-bold text-fg-subtle">{e.displayName.slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 py-1 pr-2">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate font-semibold">
            {e.displayName}
            {e.pending && <CloudUpload className="ml-1.5 inline h-3.5 w-3.5 text-warn" aria-label="pending sync" />}
          </p>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-fg-muted">{time}</span>
        </div>
        <p className="num mt-1 flex items-center gap-1 text-[15px] font-bold"><Flame className="h-4 w-4" />{fmt(n.energy_kcal)} kcal</p>
        <div className="mt-1.5 flex gap-3">
          <MacroChip icon={Drumstick} v={n.protein_g} color="var(--protein)" />
          <MacroChip icon={Wheat} v={n.carbs_g} color="var(--carbs)" />
          <MacroChip icon={Droplet} v={n.fat_g} color="var(--fat)" />
          {(n.fiber_g ?? 0) >= 1 && <MacroChip icon={Leaf} v={n.fiber_g} color="var(--fiber)" />}
        </div>
      </div>
    </button>
  );
}
