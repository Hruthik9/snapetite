"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Droplets, Lock, MessageSquare, Scale, Send, Target, UserMinus, Users, Utensils } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { GoalsEditor } from "@/components/app/goals-editor";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Alert, EmptyState, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { MacroInline } from "@/components/nutrition/visuals";
import { api, ApiClientError, errorMessage } from "@/lib/client/api";
import { UNIT_LABELS, type Unit } from "@/lib/nutrition/units";
import { todayIn } from "@/lib/coaching";
import { MEAL_LABELS, MEAL_TYPES, type DiaryEntry, type Goals } from "@/lib/types";
import type { Nutrients } from "@/lib/nutrition/nutrients";
import { cn, fmt, KG_PER_LB } from "@/lib/utils";

interface DayData {
  entries: (DiaryEntry & { imageUrl?: string | null })[];
  totals: Nutrients;
  goals: Goals | null;
  targetKcal: number | null;
  waterMl: number;
  waterGoalMl: number;
  activity: { caloriesBurnedKcal: number | null; steps: number | null };
}
interface WeekDay { date: string; entries: number; nutrients: Nutrients; goal: { kcal: number; protein: number } | null }
interface ClientWeight { currentKg: number | null; targetKg: number | null; change7dKg: number | null; latestDate: string | null; unitSystem: "metric" | "imperial" }
interface ClientView {
  client: { clientId: string; name: string; email: string; timezone: string; canEditGoals: boolean; since: string };
  date: string;
  day: DayData;
  week: { days: WeekDay[]; weights?: { date: string; weightKg: number }[]; summary: { daysLogged: number; avgCalories: number | null; avgProtein: number | null; calorieAdherencePct: number | null; proteinAdherencePct: number | null; weightChangeKg?: number | null } };
  weight?: ClientWeight;
}
interface Note { id: string; kind: "note" | "goals"; body: string; createdAt: string; readAt: string | null }

function WeekBars({ days }: { days: WeekDay[] }) {
  const max = Math.max(1, ...days.map((d) => Math.max(d.nutrients.energy_kcal ?? 0, d.goal?.kcal ?? 0)));
  return (
    <div className="flex h-28 items-end gap-1.5" role="img" aria-label="Calories for the last 7 days">
      {days.map((d) => {
        const k = d.nutrients.energy_kcal ?? 0;
        const over = d.goal && k > d.goal.kcal * 1.1;
        return (
          <div key={d.date} className="relative flex h-full flex-1 flex-col items-center justify-end gap-1">
            {d.goal && <div className="absolute inset-x-0 border-t border-dashed border-fg-subtle" style={{ bottom: `calc(${(d.goal.kcal / max) * 100}% * 0.8 + 18px)` }} />}
            <div className={cn("w-full rounded-t-lg", d.entries ? (over ? "bg-danger" : "bg-fg") : "bg-muted")} style={{ height: `${Math.max(3, (k / max) * 80)}%` }} title={`${fmt(k)} kcal`} />
            <span className="text-[10px] font-semibold text-fg-muted">{format(parseISO(d.date), "EEEEE")}</span>
          </div>
        );
      })}
    </div>
  );
}

function NoteSheet({ clientId, name, open, onOpenChange }: { clientId: string; name: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      const r = await api<{ pushed: boolean }>(`/api/coach/clients/${clientId}/messages`, { method: "POST", json: { body: body.trim() } });
      toast.success(r.pushed ? `Sent — ${name} got a notification` : `Sent — ${name} will see it in the app`);
      setBody("");
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["coach-notes", clientId] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`Note to ${name}`}>
      <div className="space-y-4">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Great job hitting protein today! Try adding a veggie to dinner." maxLength={1000} aria-label="Message" />
        <p className="text-xs text-fg-muted">They get a push notification (if they turned notifications on) and see it in their inbox.</p>
        <Button size="lg" className="w-full" loading={busy} disabled={!body.trim()} onClick={send}><Send className="h-4 w-4" /> Send note</Button>
      </div>
    </Sheet>
  );
}

export default function ClientPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const date = sp.get("date");
  const q = useQuery({ queryKey: ["coach-client", clientId, date], queryFn: () => api<ClientView>(`/api/coach/clients/${clientId}${date ? `?date=${date}` : ""}`), retry: false });
  const v = q.data;
  const notes = useQuery({ queryKey: ["coach-notes", clientId], queryFn: () => api<Note[]>(`/api/coach/clients/${clientId}/messages`), enabled: Boolean(v) });
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const err = q.error instanceof ApiClientError ? q.error : null;
  const isNotFound = err?.status === 404;
  const isCoachOff = err?.status === 403 && err.code === "coach_required";
  const shown = v?.date ?? date ?? "";
  const clientToday = v ? todayIn(v.client.timezone) : "";
  const go = (d: string) => router.replace(`/coach/${clientId}?date=${d}`);
  const name = v?.client.name ?? "Client";
  const headerTitle = isNotFound ? "Client not found" : isCoachOff ? "Coach mode is off" : name;
  const headerSubtitle = v && shown ? format(parseISO(shown), "EEEE, MMMM d") : " ";
  const g = v?.day.goals;
  const t = v?.day.totals;
  const wInfo = v?.weight;
  const imp = wInfo?.unitSystem === "imperial";
  const wu = imp ? "lb" : "kg";
  const wShow = (kg: number | null | undefined) => (kg === null || kg === undefined ? null : imp ? kg / KG_PER_LB : kg);

  async function remove() {
    try {
      await api(`/api/coach/clients/${clientId}`, { method: "DELETE" });
      toast.success(`You no longer have access to ${name}'s logs`);
      qc.invalidateQueries({ queryKey: ["coach-clients"] });
      router.replace("/coach");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div>
      <PageHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        back="/coach"
        action={v && shown ? (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => go(format(addDays(parseISO(shown), -1), "yyyy-MM-dd"))}><ChevronLeft className="h-5 w-5" /></Button>
            <Button variant="ghost" size="sm" onClick={() => go(clientToday)} disabled={!clientToday || shown === clientToday}>Today</Button>
            <Button variant="ghost" size="icon" aria-label="Next day" onClick={() => go(format(addDays(parseISO(shown), 1), "yyyy-MM-dd"))}><ChevronRight className="h-5 w-5" /></Button>
          </div>
        ) : undefined}
      />
      <div className="space-y-4 px-5 pb-10">
        {q.isError && isNotFound && (
          <Card>
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Client not found"
              body={err?.message || "No client was added for this link, or they were removed / stopped sharing."}
              action={<Button size="sm" asChild><Link href="/coach">Back to Clients</Link></Button>}
            />
          </Card>
        )}
        {q.isError && isCoachOff && (
          <Card>
            <EmptyState
              icon={<Lock className="h-5 w-5" />}
              title="Coach mode is off"
              body={err?.message || "Enable Coach mode in Settings → Account to view clients."}
              action={<Button size="sm" asChild><Link href="/settings#account">Open Settings</Link></Button>}
            />
          </Card>
        )}
        {q.isError && !isNotFound && !isCoachOff && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {q.isLoading && <Skeleton className="h-40 w-full rounded-[22px]" />}
        {v && t && (
          <>
            <Card className="grid grid-cols-4 divide-x divide-border p-0 text-center">
              {[
                { l: "kcal", v: t.energy_kcal, t: v.day.targetKcal },
                { l: "Protein", v: t.protein_g, t: g?.proteinG },
                { l: "Carbs", v: t.carbs_g, t: g?.carbsG },
                { l: "Fat", v: t.fat_g, t: g?.fatG },
              ].map((x) => (
                <div key={x.l} className="px-2 py-3.5">
                  <p className="num text-lg font-bold">{fmt(x.v)}</p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{x.l}{x.t ? ` / ${fmt(x.t)}` : ""}</p>
                </div>
              ))}
            </Card>
            <div className="num flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-fg-muted">
              <span>Fiber {fmt(t.fiber_g)}{g?.fiberG ? ` / ${fmt(g.fiberG)}` : ""} g</span>
              <span>Sugar {fmt(t.sugars_g)} g</span>
              <span className="inline-flex items-center gap-1"><Droplets className="h-3 w-3" />{fmt(v.day.waterMl)} / {fmt(v.day.waterGoalMl)} ml</span>
              {v.day.activity.caloriesBurnedKcal ? <span>Burned {fmt(v.day.activity.caloriesBurnedKcal)} kcal</span> : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setGoalsOpen(true)} disabled={!v.client.canEditGoals}>{v.client.canEditGoals ? <Target className="h-4 w-4" /> : <Lock className="h-4 w-4" />} Set targets</Button>
              <Button variant="secondary" onClick={() => setNoteOpen(true)}><MessageSquare className="h-4 w-4" /> Send note</Button>
            </div>
            {!v.client.canEditGoals && <p className="text-xs text-fg-muted">{name} has turned off target changes by coaches. You can still view logs and send notes.</p>}

            {v.day.entries.length === 0 ? (
              <Card><EmptyState icon={<Utensils className="h-5 w-5" />} title="Nothing logged" body={`${name} hasn't logged anything for this day.`} /></Card>
            ) : (
              MEAL_TYPES.map((m) => {
                const es = v.day.entries.filter((e) => e.mealType === m);
                if (!es.length) return null;
                const kcal = es.reduce((s, e) => s + (e.nutrients.energy_kcal ?? 0), 0);
                return (
                  <section key={m} aria-label={MEAL_LABELS[m]}>
                    <div className="mb-2 flex items-baseline justify-between px-1"><p className="font-semibold">{MEAL_LABELS[m]}</p><p className="num text-sm text-fg-muted">{fmt(kcal)} kcal</p></div>
                    <Card className="divide-y divide-border overflow-hidden">
                      {es.map((e) => (
                        <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                          {e.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={e.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-muted"><Utensils className="h-4 w-4 text-fg-muted" /></span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{e.displayName}</p>
                            <p className="truncate text-xs text-fg-muted">{fmt(e.quantity, 1)} {UNIT_LABELS[e.unit as Unit] ?? e.unit}{e.brand ? ` · ${e.brand}` : ""} · {format(new Date(e.loggedAt), "h:mm a")}</p>
                            <MacroInline n={e.nutrients} className="mt-0.5" />
                          </div>
                          <p className="num text-sm font-semibold">{fmt(e.nutrients.energy_kcal)}</p>
                        </div>
                      ))}
                    </Card>
                  </section>
                );
              })
            )}

            {(wInfo?.currentKg != null || wInfo?.targetKg != null) && (
              <Card><CardContent className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-muted"><Scale className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Weight</p>
                  <p className="num text-sm font-semibold">
                    {wInfo.currentKg != null ? `${fmt(wShow(wInfo.currentKg), 1)} ${wu}` : "Not weighed yet"}
                    {wInfo.targetKg != null ? ` · Goal ${fmt(wShow(wInfo.targetKg), 1)} ${wu}` : ""}
                  </p>
                </div>
                {wInfo.change7dKg != null && (
                  <span className="num rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                    {wInfo.change7dKg > 0 ? "+" : ""}{fmt(wShow(wInfo.change7dKg), 1)} {wu} (7d)
                  </span>
                )}
              </CardContent></Card>
            )}

            <Card><CardContent className="space-y-3">
              <div className="flex items-baseline justify-between"><p className="font-semibold">Last 7 days</p><p className="text-xs text-fg-muted">{v.week.summary.daysLogged}/7 days logged</p></div>
              <WeekBars days={v.week.days} />
              <div className="num grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-2xl bg-muted/70 py-2"><p className="font-bold">{fmt(v.week.summary.avgCalories)}</p><p className="text-[11px] text-fg-muted">avg kcal</p></div>
                <div className="rounded-2xl bg-muted/70 py-2"><p className="font-bold">{fmt(v.week.summary.avgProtein)} g</p><p className="text-[11px] text-fg-muted">avg protein</p></div>
                <div className="rounded-2xl bg-muted/70 py-2"><p className="font-bold">{v.week.summary.calorieAdherencePct === null ? "–" : `${Math.round(v.week.summary.calorieAdherencePct * 100)}%`}</p><p className="text-[11px] text-fg-muted">days on target</p></div>
              </div>
            </CardContent></Card>

            {(notes.data?.length ?? 0) > 0 && (
              <section aria-label="Notes you've sent">
                <p className="mb-2 px-1 font-semibold">Your notes</p>
                <Card className="divide-y divide-border overflow-hidden">
                  {notes.data!.slice(0, 10).map((n) => (
                    <div key={n.id} className="px-4 py-3">
                      <p className="text-sm">{n.body}</p>
                      <p className="mt-0.5 text-[11px] text-fg-muted">{n.kind === "goals" ? "Target change · " : ""}{format(new Date(n.createdAt), "MMM d, h:mm a")} · {n.readAt ? "Seen" : "Not seen yet"}</p>
                    </div>
                  ))}
                </Card>
              </section>
            )}

            <p className="px-1 text-[11px] text-fg-subtle">{v.client.email} · connected {format(new Date(v.client.since), "MMM d, yyyy")} · times in {v.client.timezone}</p>
            {confirmRemove ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setConfirmRemove(false)}>Keep</Button>
                <Button variant="danger" onClick={remove}>Remove {name}</Button>
              </div>
            ) : (
              <Button variant="ghost" className="w-full text-danger" onClick={() => setConfirmRemove(true)}><UserMinus className="h-4 w-4" /> Remove client</Button>
            )}
          </>
        )}
      </div>

      <Sheet open={goalsOpen} onOpenChange={setGoalsOpen} title={`Targets for ${name}`}>
        {v && goalsOpen && (
          <GoalsEditor
            input={null}
            current={g ? { calorieTargetKcal: g.calorieTargetKcal, proteinG: g.proteinG, carbsG: g.carbsG, fatG: g.fatG, fiberG: g.fiberG, sodiumMg: g.sodiumMg } : null}
            endpoint={`/api/coach/clients/${clientId}/goals`}
            submitLabel={`Save & notify ${name}`}
            onSaved={() => { setGoalsOpen(false); qc.invalidateQueries({ queryKey: ["coach-client", clientId] }); qc.invalidateQueries({ queryKey: ["coach-notes", clientId] }); qc.invalidateQueries({ queryKey: ["coach-clients"] }); }}
          />
        )}
      </Sheet>
      <NoteSheet clientId={clientId} name={name} open={noteOpen} onOpenChange={setNoteOpen} />
    </div>
  );
}
