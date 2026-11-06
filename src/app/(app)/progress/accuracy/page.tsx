"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Box as BoxIcon, Camera, Scale, Sparkles, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton, Switch } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/client/api";
import { useProfile } from "@/lib/client/hooks";
import { TOTAL_KEY, type MethodStats, type PortionSample, type Scoreboard } from "@/lib/nutrition/portion-accuracy";
import { cn, fmt } from "@/lib/utils";

interface Resp {
  available: boolean;
  samples: (PortionSample & { mealName: string | null })[];
  scoreboard: Scoreboard;
}

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const biasText = (b: number | null) => (b === null ? "—" : Math.abs(b - 1) < 0.03 ? "on target" : `${b > 1 ? "+" : "−"}${Math.round(Math.abs(b - 1) * 100)}% ${b > 1 ? "over" : "under"}`);

const VERDICT: Record<Scoreboard["verdict"], { title: string; body: string }> = {
  need_more: { title: "Keep weighing", body: "Compare needs at least {min} foods that have both an AI and a depth estimate plus a scale weight." },
  depth_better: { title: "Depth is more accurate for you", body: "Depth estimates are clearly closer to your scale than the AI's guesses. It's safe to consider using depth by default." },
  ai_better: { title: "The current AI estimate is better", body: "Depth is less accurate on your meals, so it stays off. Nothing you log has been affected." },
  similar: { title: "About the same", body: "Neither method is clearly better yet. The average of the two is shown below — it's often a little better than either." },
};

function MethodCard({ label, icon: Icon, s, winner }: { label: string; icon: typeof Sparkles; s: MethodStats; winner?: boolean }) {
  return (
    <div className={cn("rounded-[22px] border p-4 shadow-card", winner ? "border-fg bg-fg text-bg" : "border-border/70 bg-card")}>
      <p className={cn("flex items-center gap-1.5 text-xs font-semibold", winner ? "opacity-80" : "text-fg-muted")}><Icon className="h-3.5 w-3.5" />{label}{winner && <Trophy className="ml-auto h-3.5 w-3.5" />}</p>
      <p className="num mt-2 text-[28px] font-bold leading-none">{pct(s.mape)}</p>
      <p className={cn("text-[11px]", winner ? "opacity-70" : "text-fg-subtle")}>average error</p>
      <div className={cn("mt-3 space-y-0.5 text-xs", winner ? "opacity-80" : "text-fg-muted")}>
        <p className="num">Within ±20%: {pct(s.within20)}</p>
        <p className="num">Tendency: {biasText(s.bias)}</p>
      </div>
    </div>
  );
}

export default function AccuracyPage() {
  const qc = useQueryClient();
  const profile = useProfile();
  const testMode = Boolean(profile.data?.preferences?.portion_test_mode);
  const q = useQuery({ queryKey: ["portion-accuracy"], queryFn: () => api<Resp>("/api/portion-accuracy") });
  const [removing, setRemoving] = useState<string | null>(null);

  const meals = useMemo(() => {
    const m = new Map<string, { mealId: string; name: string; date: string | null; rows: Resp["samples"] }>();
    for (const s of q.data?.samples ?? []) {
      const e = m.get(s.mealId) ?? { mealId: s.mealId, name: s.mealName ?? "Meal", date: s.createdAt ?? null, rows: [] };
      e.rows.push(s);
      m.set(s.mealId, e);
    }
    return [...m.values()].filter((e) => e.rows.some((r) => r.actualG != null));
  }, [q.data]);

  async function setTestMode(v: boolean) {
    try {
      await api("/api/preferences", { method: "PATCH", json: { portionTestMode: v } });
      qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  async function remove(mealId: string) {
    setRemoving(mealId);
    try {
      await api(`/api/portion-accuracy?mealId=${mealId}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["portion-accuracy"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRemoving(null);
    }
  }

  const b = q.data?.scoreboard;
  const v = b ? VERDICT[b.verdict] : null;
  const best = b && b.verdict !== "need_more" ? (b.items.depth.mape! < b.items.ai.mape! ? "depth" : "ai") : null;

  return (
    <div>
      <PageHeader title="Portion accuracy" back="/progress" />
      <div className="space-y-4 px-5 pb-8">
        <div className="flex items-center justify-between gap-4 rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
          <div>
            <p className="text-sm font-semibold">Test mode</p>
            <p className="text-xs text-fg-muted">Shows a Portion check on photo meals so you can enter scale weights.</p>
          </div>
          <Switch checked={testMode} onCheckedChange={setTestMode} aria-label="Portion test mode" />
        </div>

        {q.isLoading && <Skeleton className="h-48 w-full rounded-[22px]" />}
        {q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {q.data && !q.data.available && <Alert tone="warn" title="One-time setup needed">Run the portion-accuracy SQL in Supabase (SQL Editor), then reload this page.</Alert>}

        {b && v && q.data?.available && (
          <>
            <section className={cn("rounded-[22px] p-5", b.verdict === "need_more" ? "border border-border/70 bg-card shadow-card" : "bg-fg text-bg")}>
              <p className="text-lg font-bold">{v.title}</p>
              <p className={cn("mt-1 text-sm", b.verdict === "need_more" ? "text-fg-muted" : "opacity-80")}>{v.body.replace("{min}", String(b.minSamples))}</p>
              {b.verdict === "need_more" && (
                <div className="mt-3">
                  <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-fg transition-all" style={{ width: `${Math.min(1, b.items.paired / b.minSamples) * 100}%` }} /></div>
                  <p className="num mt-1.5 text-xs text-fg-muted">{b.items.paired} of {b.minSamples} foods compared · {b.mealsWeighed} meal{b.mealsWeighed === 1 ? "" : "s"} weighed</p>
                </div>
              )}
            </section>

            {b.items.paired > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <MethodCard label="AI estimate (current)" icon={Sparkles} s={b.items.ai} winner={best === "ai"} />
                  <MethodCard label="Depth estimate" icon={BoxIcon} s={b.items.depth} winner={best === "depth"} />
                </div>
                <div className="flex items-center justify-between rounded-[22px] border border-border/70 bg-card px-4 py-3 text-sm shadow-card">
                  <span className="text-fg-muted">Average of both</span>
                  <span className="num font-bold">{pct(b.items.blend.mape)} error</span>
                </div>
              </>
            )}

            {b.totals.paired > 0 && (
              <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
                <p className="text-sm font-semibold">Whole plates ({b.totals.paired})</p>
                <div className="num mt-2 grid grid-cols-2 gap-2 text-sm">
                  <p>AI: <span className="font-bold">{pct(b.totals.ai.mape)}</span> <span className="text-xs text-fg-muted">{biasText(b.totals.ai.bias)}</span></p>
                  <p>Depth: <span className="font-bold">{pct(b.totals.depth.mape)}</span> <span className="text-xs text-fg-muted">{biasText(b.totals.depth.bias)}</span></p>
                </div>
              </section>
            )}

            {b.byCategory.length > 0 && (
              <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
                <p className="mb-2 text-sm font-semibold">By food type</p>
                <div className="space-y-1.5">
                  {b.byCategory.map((c) => {
                    const depthWins = c.depth.mape !== null && c.ai.mape !== null && c.depth.mape < c.ai.mape;
                    return (
                      <div key={c.category} className="num grid grid-cols-[1fr_auto_auto] items-center gap-3 text-sm">
                        <span className="capitalize">{c.category.replace("_", " ")} <span className="text-xs text-fg-subtle">· {c.ai.n}</span></span>
                        <span className={cn(!depthWins && "font-bold")}>AI {pct(c.ai.mape)}</span>
                        <span className={cn(depthWins && "font-bold")}>Depth {pct(c.depth.mape)}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section>
              <h2 className="mb-2 mt-2 text-lg font-bold tracking-tight">Weighed meals</h2>
              {meals.length === 0 ? (
                <div className="rounded-[22px] border border-border/70 bg-card p-5 text-center shadow-card">
                  <Scale className="mx-auto h-6 w-6 text-fg-muted" />
                  <p className="mt-2 font-semibold">No weighed meals yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-sm text-fg-muted">Turn on test mode, photograph a plate from directly above, then weigh the food and enter it in the Portion check.</p>
                  <Button className="mt-4" asChild><Link href="/scan?mode=meal"><Camera className="h-4 w-4" /> Scan a meal</Link></Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {meals.map((m) => (
                    <div key={m.mealId} className="rounded-2xl border border-border/70 bg-card p-3 shadow-card">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/meals/${m.mealId}`} className="min-w-0">
                          <p className="truncate font-semibold">{m.name}</p>
                          {m.date && <p className="text-xs text-fg-muted">{format(parseISO(m.date), "MMM d, h:mm a")}</p>}
                        </Link>
                        <button onClick={() => remove(m.mealId)} disabled={removing === m.mealId} aria-label={`Remove ${m.name} from the test`} className="tap grid h-9 w-9 shrink-0 place-items-center rounded-full text-fg-muted disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
                      </div>
                      <div className="num mt-2 space-y-0.5 text-xs">
                        {m.rows.filter((r) => r.actualG != null).sort((a, b2) => Number(a.itemName === TOTAL_KEY) - Number(b2.itemName === TOTAL_KEY)).map((r) => (
                          <p key={r.itemName} className="grid grid-cols-[1fr_auto_auto_auto] gap-3">
                            <span className="truncate text-fg-muted">{r.itemName === TOTAL_KEY ? "Whole plate" : r.itemName}</span>
                            <span>AI {r.aiG != null ? fmt(r.aiG) : "—"}</span>
                            <span>Depth {r.depthG != null ? fmt(r.depthG) : "—"}</span>
                            <span className="font-semibold">Scale {fmt(r.actualG)} g</span>
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
