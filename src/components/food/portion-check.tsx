"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Box as BoxIcon, ChevronRight, Info, Loader2, Ruler, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/client/api";
import { depthSupported, estimateDepth, type DepthProgress } from "@/lib/client/depth";
import { estimatePortionsFromDepth, type Box, type ContainerType } from "@/lib/nutrition/portion-volume";
import { TOTAL_KEY } from "@/lib/nutrition/portion-accuracy";
import { cn, fmt } from "@/lib/utils";

export interface ScanItem {
  name: string | null;
  isInferred: boolean;
  category: string | null;
  box: Box | null;
}

interface Sample {
  itemName: string;
  category: string | null;
  aiG: number | null;
  depthG: number | null;
  depthMeta: { reason?: string } | null;
  actualG: number | null;
}

const REASONS: Record<string, string> = {
  no_plate_or_bowl: "no plate",
  implausible_distance: "too close/far",
  no_plate_surface: "no plate",
  hidden_item: "hidden",
  not_measurable: "n/a",
  no_box: "not found",
  not_visible_in_depth: "too flat",
  bad_depth_map: "failed",
};

type DepthState = { s: "idle" } | { s: "loading"; pct: number | null } | { s: "analyzing" } | { s: "done" } | { s: "failed"; msg: string } | { s: "skipped"; msg: string };

/**
 * Accuracy-test panel (shown only in test mode). Runs the depth estimate in the background
 * (shadow mode — never changes what gets logged) and lets the user enter real weights.
 */
export function PortionCheck({
  mealId,
  imageUrl,
  scanItems,
  container,
  plateCm,
  bowlCm,
}: {
  mealId: string;
  imageUrl: string | null;
  scanItems: ScanItem[];
  container: { type: ContainerType; box: Box | null } | null;
  plateCm: number;
  bowlCm: number;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["portions", mealId], queryFn: () => api<{ available: boolean; samples: Sample[] }>(`/api/meals/${mealId}/portions`) });
  const rows = useMemo(() => {
    const named = scanItems.filter((i): i is ScanItem & { name: string } => Boolean(i.name));
    const seen = new Set<string>();
    return named.filter((i) => (seen.has(i.name) ? false : (seen.add(i.name), true)));
  }, [scanItems]);
  const byName = useMemo(() => new Map((q.data?.samples ?? []).map((s) => [s.itemName, s])), [q.data]);
  const [depth, setDepth] = useState<DepthState>({ s: "idle" });
  const [actual, setActual] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const started = useRef(false);

  const needsDepth = q.data?.available && rows.length > 0 && rows.some((r) => !byName.get(r.name)?.depthG && !byName.get(r.name)?.depthMeta);

  useEffect(() => {
    if (!needsDepth || started.current) return;
    started.current = true;
    void (async () => {
      await Promise.resolve();
      if (!imageUrl) return setDepth({ s: "skipped", msg: "No photo for this meal" });
      if (!container?.box || container.type === "none") return setDepth({ s: "skipped", msg: "No plate or bowl was detected in the photo" });
      if (!depthSupported()) return setDepth({ s: "skipped", msg: "This browser can't run the depth model" });
      try {
        const map = await estimateDepth(imageUrl, (p: DepthProgress) => setDepth(p.stage === "loading" ? { s: "loading", pct: p.pct } : { s: "analyzing" }));
        const res = estimatePortionsFromDepth(
          map,
          rows.map((r) => ({ key: r.name, name: r.name, category: r.category ?? "other", box: r.box, isInferred: r.isInferred, aiGrams: byName.get(r.name)?.aiG ?? null })),
          { container, plateCm, bowlCm },
        );
        const items = res.items.map((it) => ({
          itemName: it.key,
          category: rows.find((r) => r.name === it.key)?.category ?? null,
          depthG: it.grams,
          meta: { ...(it.reason ? { reason: it.reason } : {}), ...(it.outlier ? { outlier: true } : {}), ...(res.meta ?? {}), volumeCm3: it.volumeCm3 },
        }));
        const measurable = items.filter((i) => !i.meta.reason || !["hidden_item", "not_measurable"].includes(i.meta.reason as string));
        const allMeasured = measurable.length > 0 && measurable.every((i) => typeof i.depthG === "number");
        items.push({
          itemName: TOTAL_KEY,
          category: "total",
          depthG: allMeasured ? measurable.reduce((s, i) => s + (i.depthG ?? 0), 0) : null,
          meta: allMeasured ? { ...(res.meta ?? {}), volumeCm3: null } : { reason: res.reason ?? "partial", volumeCm3: null },
        });
        await api(`/api/meals/${mealId}/portions`, { method: "PUT", json: { kind: "depth", items } });
        await qc.invalidateQueries({ queryKey: ["portions", mealId] });
        setDepth({ s: "done" });
      } catch (e) {
        setDepth({ s: "failed", msg: errorMessage(e) });
      }
    })();
  }, [needsDepth, imageUrl, container, rows, byName, mealId, plateCm, bowlCm, qc]);

  if (q.isLoading) return null;
  if (q.data && !q.data.available) {
    return (
      <section className="rounded-[22px] border border-warn/40 bg-warn-soft p-4 text-sm">
        <p className="font-semibold">Portion test isn&apos;t set up yet</p>
        <p className="mt-1 text-fg-muted">Run the portion-accuracy SQL in Supabase, then reopen this meal.</p>
      </section>
    );
  }
  if (!rows.length) return null;

  const val = (name: string) => actual[name] ?? (byName.get(name)?.actualG != null ? String(byName.get(name)!.actualG) : "");
  const total = byName.get(TOTAL_KEY);
  const aiTotal = rows.reduce((s, r) => s + (byName.get(r.name)?.aiG ?? 0), 0);

  async function save() {
    const entries = [...rows.map((r) => r.name), TOTAL_KEY]
      .map((name) => ({ name, raw: val(name).trim() }))
      .filter((e) => e.raw !== "");
    const bad = entries.find((e) => !(Number(e.raw) >= 0 && Number(e.raw) < 10000));
    if (bad) return toast.error(`Check the weight for ${bad.name === TOTAL_KEY ? "the total" : bad.name}`);
    if (!entries.length) return toast.error("Enter at least one weight");
    setSaving(true);
    try {
      await api(`/api/meals/${mealId}/portions`, {
        method: "PUT",
        json: { kind: "actual", items: entries.map((e) => ({ itemName: e.name, category: e.name === TOTAL_KEY ? "total" : rows.find((r) => r.name === e.name)?.category ?? null, actualG: Number(e.raw) })) },
      });
      await qc.invalidateQueries({ queryKey: ["portions", mealId] });
      qc.invalidateQueries({ queryKey: ["portion-accuracy"] });
      setActual({});
      toast.success("Weights saved to the accuracy test");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const depthCell = (name: string) => {
    const s = byName.get(name);
    if (s?.depthG != null) return <span className={cn("num font-semibold", (s.depthMeta as { outlier?: boolean } | null)?.outlier && "text-warn")}>{fmt(s.depthG)} g</span>;
    if (depth.s === "loading" || depth.s === "analyzing") return <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin text-fg-subtle" aria-label="measuring" />;
    const reason = s?.depthMeta?.reason;
    return <span className="block text-[11px] leading-tight text-fg-subtle">{reason ? REASONS[reason] ?? "—" : "—"}</span>;
  };

  return (
    <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Portion check">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 font-semibold"><Scale className="h-4 w-4" /> Portion check</p>
          <p className="mt-0.5 text-xs text-fg-muted">Test mode: depth runs on your phone and never changes what you log. Weigh the food to score both methods.</p>
        </div>
        <Link href="/progress/accuracy" className="tap flex shrink-0 items-center text-xs font-semibold underline underline-offset-4">Scoreboard<ChevronRight className="h-3.5 w-3.5" /></Link>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-muted" aria-live="polite">
        <BoxIcon className="h-3.5 w-3.5" />
        {depth.s === "loading" && (depth.pct === null ? "Preparing depth model…" : `Downloading depth model (one time) · ${depth.pct}%`)}
        {depth.s === "analyzing" && "Measuring depth on your phone…"}
        {depth.s === "done" && "Depth estimate ready"}
        {depth.s === "failed" && <span className="text-warn">Depth unavailable: {depth.msg}</span>}
        {depth.s === "skipped" && <span>{depth.msg}</span>}
        {depth.s === "idle" && (needsDepth ? "Starting depth estimate…" : total?.depthMeta || rows.some((r) => byName.get(r.name)?.depthG != null) ? "Depth estimate saved" : "")}
      </p>

      <div className="mt-3 overflow-hidden rounded-2xl border border-border/70">
        <div className="grid grid-cols-[minmax(0,1fr)_50px_58px_76px] gap-2 bg-muted/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">
          <span>Food</span><span className="text-right">AI</span><span className="text-right">Depth</span><span className="text-right">Scale</span>
        </div>
        {rows.map((r) => (
          <div key={r.name} className="grid grid-cols-[minmax(0,1fr)_50px_58px_76px] items-center gap-2 border-t border-border/60 px-3 py-2 text-sm">
            <span className="line-clamp-2 text-[13px] leading-tight">{r.name}</span>
            <span className="num text-right text-fg-muted">{byName.get(r.name)?.aiG != null ? `${fmt(byName.get(r.name)!.aiG)} g` : "—"}</span>
            <span className="text-right">{depthCell(r.name)}</span>
            <Input aria-label={`Measured grams of ${r.name}`} inputMode="decimal" placeholder="g" value={val(r.name)} onChange={(e) => setActual((a) => ({ ...a, [r.name]: e.target.value.replace(/[^0-9.]/g, "") }))} className="h-9 rounded-xl px-2 text-right" />
          </div>
        ))}
        <div className="grid grid-cols-[minmax(0,1fr)_50px_58px_76px] items-center gap-2 border-t border-border bg-muted/40 px-3 py-2 text-sm font-semibold">
          <span>Whole plate</span>
          <span className="num text-right">{aiTotal ? `${fmt(aiTotal)} g` : "—"}</span>
          <span className="text-right">{depthCell(TOTAL_KEY)}</span>
          <Input aria-label="Measured grams of the whole plate" inputMode="decimal" placeholder="g" value={val(TOTAL_KEY)} onChange={(e) => setActual((a) => ({ ...a, [TOTAL_KEY]: e.target.value.replace(/[^0-9.]/g, "") }))} className="h-9 rounded-xl px-2 text-right" />
        </div>
      </div>

      <p className="mt-2 flex gap-1.5 text-[11px] text-fg-subtle"><Info className="h-3.5 w-3.5 shrink-0" />Tare the scale with the empty plate. Weigh items one by one if you can — or just the whole plate.</p>
      <div className="mt-3 flex gap-2">
        <Button className="flex-1" onClick={save} loading={saving}><Ruler className="h-4 w-4" /> Save weights</Button>
        <Button variant="secondary" asChild><Link href="/settings#portions">Plate size</Link></Button>
      </div>
    </section>
  );
}
