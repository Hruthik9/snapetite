"use client";
import { motion } from "framer-motion";
import { BadgeCheck, Database, Sparkles, PencilLine, Flame, Drumstick, Wheat, Droplet, HeartPulse, Leaf, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn, fmt } from "@/lib/utils";
import { Badge } from "@/components/ui/misc";
import { LABEL_KEYS, NUTRIENT_META, type Nutrients } from "@/lib/nutrition/nutrients";
import { roundNutrient } from "@/lib/nutrition/engine";
import { SOURCE_LABELS, type SourceCode, type Verification } from "@/lib/types";

export function CalorieRing({ consumed, target, size = 188, stroke = 16 }: { consumed: number; target: number | null; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = target ? Math.min(consumed / target, 1) : 0;
  const over = target !== null && consumed > target;
  const remaining = target !== null ? Math.round(target - consumed) : null;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--card-muted)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={over ? "var(--fat)" : "var(--kcal)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ type: "spring", stiffness: 60, damping: 18 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="num text-[40px] font-bold leading-none tracking-tight">{remaining === null ? fmt(consumed) : fmt(Math.abs(remaining))}</span>
        <span className="mt-1 text-xs font-semibold uppercase tracking-wider text-fg-muted">
          {remaining === null ? "kcal eaten" : over ? "kcal over" : "kcal left"}
        </span>
      </div>
    </div>
  );
}

const MACRO_COLOR = { protein: "var(--protein)", carbs: "var(--carbs)", fat: "var(--fat)", fiber: "var(--fiber)" } as const;

export function MacroBar({ label, value, target, color, unit = "g" }: { label: string; value: number | null; target: number | null; color: keyof typeof MACRO_COLOR; unit?: string }) {
  const pct = target ? Math.min((value ?? 0) / target, 1) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="num text-fg-muted">
          <span className="font-semibold text-fg">{fmt(value)}</span>
          {target ? ` / ${fmt(target)} ${unit}` : ` ${unit}`}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full rounded-full"
          style={{ background: MACRO_COLOR[color] }}
          initial={{ width: 0 }}
          animate={{ width: `${pct * 100}%` }}
          transition={{ type: "spring", stiffness: 70, damping: 18 }}
        />
      </div>
    </div>
  );
}

export function MacroInline({ n, className }: { n: Pick<Nutrients, "protein_g" | "carbs_g" | "fat_g"> & { fiber_g?: number | null }; className?: string }) {
  return (
    <span className={cn("num inline-flex flex-wrap gap-x-2 text-xs text-fg-muted", className)}>
      <span><b className="text-protein">P</b> {fmt(n.protein_g, 1)}</span>
      <span><b className="text-carbs">C</b> {fmt(n.carbs_g, 1)}</span>
      <span><b className="text-fat">F</b> {fmt(n.fat_g, 1)}</span>
      {typeof n.fiber_g === "number" && n.fiber_g > 0 && <span title="Fiber"><b className="text-fiber">Fib</b> {fmt(n.fiber_g, 1)}</span>}
    </span>
  );
}

/** Fiber progress card (Home). Taps through to the Fiber page. */
export function FiberCard({ eaten, goal, href = "/fiber" }: { eaten: number | null; goal: number | null; href?: string }) {
  const e = Math.max(0, eaten ?? 0);
  const pct = goal ? Math.min(e / goal, 1) : 0;
  const reached = goal !== null && e >= goal;
  return (
    <Link href={href} className="tap flex items-center gap-4 rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label={`Fiber: ${fmt(e)} of ${goal ? fmt(goal) : "no"} grams`}>
      <Ring pct={pct} size={56} stroke={6} color="var(--fiber)">
        <Leaf className="h-5 w-5 text-fiber" />
      </Ring>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Fiber</p>
        <p className="num text-xs text-fg-muted">
          {goal === null ? `${fmt(e)} g today · set a goal` : reached ? `${fmt(e)} / ${fmt(goal)} g · goal reached` : `${fmt(e)} / ${fmt(goal)} g · ${fmt(goal - e)} g to go`}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-fiber transition-[width] duration-500" style={{ width: `${pct * 100}%` }} />
        </div>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-fg-subtle" />
    </Link>
  );
}

export function SourceBadge({ source, verification }: { source: SourceCode | null | undefined; verification?: Verification | null }) {
  if (!source) return null;
  if (verification === "verified" || source === "user_verified")
    return <Badge tone="success"><BadgeCheck className="h-3 w-3" /> Verified label</Badge>;
  if (verification === "estimated" || source === "ai_estimate")
    return <Badge tone="warn"><Sparkles className="h-3 w-3" /> Estimate</Badge>;
  if (verification === "user_entered" || source === "user_entered")
    return <Badge><PencilLine className="h-3 w-3" /> Your entry</Badge>;
  return <Badge tone="info"><Database className="h-3 w-3" /> {source === "usda" ? "USDA" : source === "open_food_facts" ? "Open Food Facts" : source === "other_db" ? "PhilFCT" : SOURCE_LABELS[source]}</Badge>;
}

export function NutrientTable({ n, keys = LABEL_KEYS, showUnknown = true }: { n: Nutrients; keys?: (keyof Nutrients)[]; showUnknown?: boolean }) {
  return (
    <dl className="divide-y divide-border">
      {keys
        .filter((k) => showUnknown || n[k] !== null)
        .map((k) => {
          const m = NUTRIENT_META[k];
          return (
            <div key={k} className={cn("flex items-center justify-between py-2 text-sm", m.indent && "pl-4 text-fg-muted")}>
              <dt className={cn(!m.indent && "font-medium")}>{m.label}</dt>
              <dd className="num">{n[k] === null ? <span className="text-fg-subtle">not available</span> : `${roundNutrient(k, n[k])} ${m.unit}`}</dd>
            </div>
          );
        })}
    </dl>
  );
}

export function StatTile({ label, value, unit, sub, className }: { label: string; value: string; unit?: string; sub?: string; className?: string }) {
  return (
    <div className={cn("rounded-2xl bg-muted/70 px-3.5 py-3", className)}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">{label}</p>
      <p className="num mt-0.5 text-xl font-bold tracking-tight">
        {value}
        {unit && <span className="ml-0.5 text-sm font-semibold text-fg-muted">{unit}</span>}
      </p>
      {sub && <p className="text-xs text-fg-subtle">{sub}</p>}
    </div>
  );
}

// ----------------------------------------------------------------- Cal-AI-style building blocks

/** Generic progress ring with a centered icon/slot. */
export function Ring({ pct, size = 64, stroke = 7, color = "var(--fg)", track = "var(--card-muted)", children, over }: { pct: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode; over?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(pct, 1));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={over ? "var(--danger)" : color} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={{ type: "spring", stiffness: 60, damping: 18 }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** Big "calories left" card: number left, ring with flame on the right. */
export function CalorieHero({ consumed, target, burned, burnedIncluded }: { consumed: number; target: number | null; burned?: number | null; burnedIncluded?: boolean }) {
  const left = target !== null ? Math.round(target - consumed) : null;
  const over = left !== null && left < 0;
  return (
    <div className="flex items-center justify-between rounded-[28px] border border-border/70 bg-card p-6 shadow-card">
      <div>
        <p className="num text-[44px] font-bold leading-none tracking-tight">{left === null ? fmt(consumed) : fmt(Math.abs(left))}</p>
        <p className="mt-2 text-[15px] font-medium text-fg-muted">
          {left === null ? "Calories eaten" : over ? "Calories over" : "Calories left"}
        </p>
        {target !== null && (
          <p className="num mt-3 text-xs text-fg-subtle">{fmt(consumed)} eaten · {fmt(target)} goal{burned ? ` · ${burnedIncluded ? "+" : ""}${fmt(burned)} burned` : ""}</p>
        )}
      </div>
      <Ring pct={target ? consumed / target : 0} size={104} stroke={10} over={over}>
        <Flame className="h-7 w-7" strokeWidth={2.2} />
      </Ring>
    </div>
  );
}

const MACRO = {
  protein: { label: "Protein", color: "var(--protein)", Icon: Drumstick },
  carbs: { label: "Carbs", color: "var(--carbs)", Icon: Wheat },
  fat: { label: "Fats", color: "var(--fat)", Icon: Droplet },
} as const;

export function MacroCard({ kind, value, target }: { kind: keyof typeof MACRO; value: number | null; target: number | null }) {
  const m = MACRO[kind];
  const v = value ?? 0;
  const left = target !== null ? Math.round(target - v) : null;
  const over = left !== null && left < 0;
  return (
    <div className="flex flex-col justify-between gap-3 rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
      <div>
        <p className="num text-[22px] font-bold leading-none">{left === null ? fmt(v) : fmt(Math.abs(left))}<span className="text-sm font-semibold">g</span></p>
        <p className="mt-1 text-[12px] font-medium leading-tight text-fg-muted">{m.label} {left === null ? "eaten" : over ? "over" : "left"}</p>
      </div>
      <div className="self-center">
        <Ring pct={target ? v / target : 0} size={68} stroke={7} color={m.color} over={over}>
          <m.Icon className="h-5 w-5" style={{ color: m.color }} strokeWidth={2.2} />
        </Ring>
      </div>
    </div>
  );
}

/** Horizontal 7-day strip, Cal AI style: dashed ring when nothing logged, solid when logged. */
export function WeekStrip({ selected, onSelect, logged }: { selected: string; onSelect: (d: string) => void; logged?: Set<string> }) {
  const sel = new Date(selected + "T12:00:00");
  const start = new Date(sel);
  start.setDate(sel.getDate() - ((sel.getDay() + 6) % 7)); // Monday
  const todayStr = new Date().toLocaleDateString("en-CA");
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  return (
    <div className="flex justify-between gap-1" role="tablist" aria-label="Choose day">
      {days.map((d) => {
        const ds = d.toLocaleDateString("en-CA");
        const isSel = ds === selected;
        const future = ds > todayStr;
        const has = logged?.has(ds);
        return (
          <button
            key={ds}
            role="tab"
            aria-selected={isSel}
            disabled={future}
            onClick={() => onSelect(ds)}
            className={cn("tap flex w-11 flex-col items-center gap-1.5 rounded-2xl py-2 disabled:opacity-35", isSel && "bg-card shadow-card")}
          >
            <span className="text-[11px] font-medium text-fg-muted">{d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3)}</span>
            <span className={cn("num grid h-8 w-8 place-items-center rounded-full text-[13px] font-semibold", has ? "border-2 border-fg" : "border-2 border-dashed border-fg-subtle/60", isSel && "bg-fg text-bg border-fg")}>
              {d.getDate()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function HealthScoreBar({ score, label }: { score: number; label: string }) {
  const color = score >= 8 ? "var(--success)" : score >= 6 ? "#84cc16" : score >= 4 ? "var(--carbs)" : "var(--danger)";
  return (
    <div className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-muted"><HeartPulse className="h-5 w-5" style={{ color }} /></div>
        <div className="flex-1">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold">Health score</p>
            <p className="num text-sm font-bold">{score}/10</p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${score * 10}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-fg-subtle">{label} · estimate from nutrients, not medical advice</p>
        </div>
      </div>
    </div>
  );
}
