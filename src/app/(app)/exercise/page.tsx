"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented, Skeleton, Switch } from "@/components/ui/misc";
import { useDaily, useProfile } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import { EXERCISES, INTENSITY_LABELS, exerciseById, exerciseKcal, type Intensity } from "@/lib/nutrition/exercise";
import { cn, fmt, today } from "@/lib/utils";

const DURATIONS = [15, 30, 45, 60, 90];

function Exercise() {
  const sp = useSearchParams();
  const date = sp.get("date") || today();
  const qc = useQueryClient();
  const daily = useDaily(date);
  const profile = useProfile();
  const [activity, setActivity] = useState("walking");
  const [intensity, setIntensity] = useState<Intensity>("moderate");
  const [minutes, setMinutes] = useState(30);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);

  const weight = (profile.data?.profile?.weight_kg as number | null | undefined) ?? null;
  const estimate = exerciseKcal(activity, intensity, minutes, weight);
  const manualKcal = manual.trim() ? Number(manual) : null;
  const kcal = manualKcal ?? estimate;
  const workouts = daily.data?.activity.workouts ?? [];
  const includeInBudget = Boolean(daily.data?.activity.addExerciseToBudget);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["daily"] });
    qc.invalidateQueries({ queryKey: ["profile"] });
  };

  async function log() {
    setBusy(true);
    try {
      const r = await api<{ caloriesBurnedKcal: number }>("/api/activity/workout", {
        method: "POST",
        json: { date, activity, intensity, durationMin: minutes, caloriesBurnedKcal: manualKcal },
      });
      toast.success(`Logged ${exerciseById(activity).label} · ${fmt(r.caloriesBurnedKcal)} kcal`);
      setManual("");
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/activity/workout?id=${id}`, { method: "DELETE" });
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function toggleBudget(v: boolean) {
    try {
      await api("/api/preferences", { method: "PATCH", json: { addExerciseToBudget: v } });
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="pt-safe pb-nav mx-auto max-w-xl px-5">
      <div className="flex items-center gap-2 py-3">
        <Link href="/home" aria-label="Back" className="tap -ml-2 grid h-11 w-11 place-items-center rounded-full"><ChevronLeft className="h-5 w-5" /></Link>
        <h1 className="text-lg font-bold tracking-tight">Log exercise</h1>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {EXERCISES.map((e) => (
          <button
            key={e.id}
            onClick={() => setActivity(e.id)}
            aria-pressed={activity === e.id}
            className={cn("tap flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 text-center", activity === e.id ? "border-fg bg-fg text-bg" : "border-border bg-card")}
          >
            <span className="text-xl" aria-hidden>{e.emoji}</span>
            <span className="text-[11px] font-semibold leading-tight">{e.label}</span>
          </button>
        ))}
      </div>

      <p className="mb-2 mt-6 text-sm font-semibold">Intensity</p>
      <Segmented value={intensity} onChange={setIntensity} options={(Object.keys(INTENSITY_LABELS) as Intensity[]).map((k) => ({ value: k, label: INTENSITY_LABELS[k] }))} />

      <p className="mb-2 mt-6 text-sm font-semibold">Duration <span className="num font-normal text-fg-muted">· {minutes} min</span></p>
      <div className="flex gap-2">
        {DURATIONS.map((d) => (
          <button key={d} onClick={() => setMinutes(d)} className={cn("tap num flex-1 rounded-full border py-2 text-sm font-semibold", minutes === d ? "border-fg bg-fg text-bg" : "border-border bg-card text-fg-muted")}>{d}</button>
        ))}
      </div>
      <input type="range" min={5} max={180} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Duration in minutes" className="mt-4 w-full accent-[var(--fg)]" />

      <div className="mt-6 flex items-center justify-between rounded-[22px] border border-border/70 bg-card p-5 shadow-card">
        <div>
          <p className="text-xs font-medium text-fg-muted">{manualKcal !== null ? "Calories burned" : "Estimated burn"}</p>
          <p className="num text-[34px] font-bold leading-none">{kcal !== null && Number.isFinite(kcal) ? fmt(kcal) : "—"}<span className="text-sm font-semibold text-fg-muted"> kcal</span></p>
          {manualKcal === null && !weight && <p className="mt-1 text-xs text-warn">Add your weight on Progress to estimate</p>}
        </div>
        <label className="w-28 text-right text-xs text-fg-muted">
          From a watch?
          <Input inputMode="numeric" placeholder="kcal" value={manual} onChange={(e) => setManual(e.target.value.replace(/[^0-9]/g, ""))} className="mt-1 h-10 text-right" />
        </label>
      </div>

      <Button size="lg" className="mt-4 w-full" onClick={log} loading={busy} disabled={kcal === null}>Log workout</Button>

      <div className="mt-6 flex items-center justify-between gap-4 rounded-[22px] border border-border/70 bg-card p-4 shadow-card">
        <div>
          <p className="text-sm font-semibold">Add burned calories to my budget</p>
          <p className="text-xs text-fg-muted">Your calorie target grows by what you burn. Off by default — estimates can overstate burn.</p>
        </div>
        <Switch checked={includeInBudget} onCheckedChange={toggleBudget} aria-label="Add burned calories to budget" />
      </div>

      <h2 className="mb-2 mt-8 text-lg font-bold tracking-tight">{date === today() ? "Today" : date}</h2>
      {daily.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : workouts.length === 0 ? (
        <p className="text-sm text-fg-muted">No workouts logged yet.</p>
      ) : (
        <div className="space-y-2">
          {workouts.map((w) => {
            const e = exerciseById(w.activity);
            return (
              <div key={w.id} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-card">
                <span className="text-xl" aria-hidden>{e.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{e.label}</p>
                  <p className="num text-xs text-fg-muted">{w.durationMin ? `${fmt(w.durationMin)} min · ` : ""}{INTENSITY_LABELS[w.intensity as Intensity] ?? ""}</p>
                </div>
                <p className="num text-sm font-bold">{fmt(w.caloriesBurnedKcal)} kcal</p>
                <button onClick={() => remove(w.id)} aria-label={`Delete ${e.label}`} className="tap grid h-9 w-9 place-items-center rounded-full text-fg-muted"><Trash2 className="h-4 w-4" /></button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense><Exercise /></Suspense>;
}
