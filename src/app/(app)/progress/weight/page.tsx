"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/client/api";
import { useProfile } from "@/lib/client/hooks";
import { fmt, today, KG_PER_LB } from "@/lib/utils";

interface W { id: string; date: string; weightKg: number; note: string | null }
const MEAS = [["waistCm", "Waist"], ["hipsCm", "Hips"], ["chestCm", "Chest"], ["armCm", "Arm"], ["thighCm", "Thigh"], ["neckCm", "Neck"]] as const;

export default function WeightPage() {
  const qc = useQueryClient();
  const prof = useProfile();
  const imperial = prof.data?.preferences?.unit_system === "imperial";
  const ws = useQuery({ queryKey: ["weights"], queryFn: () => api<W[]>("/api/weight") });
  const ms = useQuery({ queryKey: ["measurements"], queryFn: () => api<Record<string, number | string | null>[]>("/api/measurements") });
  const [date, setDate] = useState(today());
  const [val, setVal] = useState("");
  const [m, setM] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const show = (kg: number) => (imperial ? kg / KG_PER_LB : kg);
  const unit = imperial ? "lb" : "kg";
  const target = prof.data?.profile?.target_weight_kg as number | undefined;

  async function addWeight() {
    const n = Number(val);
    if (!(n > 0)) return toast.error("Enter your weight");
    setBusy(true);
    try {
      await api("/api/weight", { method: "POST", json: { date, weightKg: imperial ? n * KG_PER_LB : n } });
      setVal("");
      toast.success("Weight logged");
      qc.invalidateQueries({ queryKey: ["weights"] });
      qc.invalidateQueries({ queryKey: ["range"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  async function del(id: string) {
    try {
      await api(`/api/weight?id=${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["weights"] });
    } catch (e) { toast.error(errorMessage(e)); }
  }
  async function addMeasurements() {
    const body: Record<string, unknown> = { date };
    for (const [k] of MEAS) if (m[k]) body[k] = imperial ? Number(m[k]) * 2.54 : Number(m[k]);
    if (m.bodyFatPct) body.bodyFatPct = Number(m.bodyFatPct);
    try {
      await api("/api/measurements", { method: "POST", json: body });
      setM({});
      toast.success("Measurements saved");
      qc.invalidateQueries({ queryKey: ["measurements"] });
    } catch (e) { toast.error(errorMessage(e)); }
  }

  const data = (ws.data ?? []).map((w) => ({ label: format(parseISO(w.date), "MMM d"), v: Math.round(show(w.weightKg) * 10) / 10 }));
  return (
    <div>
      <PageHeader title="Weight" back="/progress" />
      <div className="space-y-4 px-5">
        <Card><CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Weight (${unit})`}><Input inputMode="decimal" className="num text-lg" value={val} onChange={(e) => setVal(e.target.value)} /></Field>
            <Field label="Date"><Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <Button className="w-full" onClick={addWeight} loading={busy}>Log weight</Button>
        </CardContent></Card>
        <Card>
          <CardHeader><CardTitle>Trend</CardTitle>{target && <span className="text-sm text-fg-muted">Goal {fmt(show(target), 1)} {unit}</span>}</CardHeader>
          <CardContent className="h-52 pt-2">
            {ws.isLoading ? <Skeleton className="h-full w-full" /> : data.length < 2 ? <p className="text-sm text-fg-muted">Log at least two weigh-ins to see a trend.</p> : (
              <ResponsiveContainer><LineChart data={data} margin={{ left: -18, right: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--fg-muted)" }} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis tick={{ fontSize: 11, fill: "var(--fg-muted)" }} tickLine={false} axisLine={false} domain={["dataMin - 1", "dataMax + 1"]} />
                <Tooltip contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 14 }} />
                <Line type="monotone" dataKey="v" name={unit} stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart></ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card className="divide-y divide-border overflow-hidden">
          {[...(ws.data ?? [])].reverse().slice(0, 30).map((w) => (
            <div key={w.id} className="flex items-center justify-between px-4 py-3">
              <span className="text-sm">{format(parseISO(w.date), "EEE, MMM d yyyy")}</span>
              <span className="flex items-center gap-2"><b className="num">{fmt(show(w.weightKg), 1)} {unit}</b><button onClick={() => del(w.id)} aria-label="Delete weigh-in" className="p-1 text-fg-subtle"><Trash2 className="h-4 w-4" /></button></span>
            </div>
          ))}
        </Card>
        <Card>
          <CardHeader><CardTitle>Body measurements ({imperial ? "in" : "cm"})</CardTitle></CardHeader>
          <CardContent className="space-y-3 pt-3">
            <div className="grid grid-cols-3 gap-2">
              {MEAS.map(([k, l]) => <Field key={k} label={l}><Input inputMode="decimal" className="num" value={m[k] ?? ""} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></Field>)}
              <Field label="Body fat %"><Input inputMode="decimal" className="num" value={m.bodyFatPct ?? ""} onChange={(e) => setM({ ...m, bodyFatPct: e.target.value })} /></Field>
            </div>
            <Button variant="secondary" className="w-full" onClick={addMeasurements}>Save measurements for {format(parseISO(date), "MMM d")}</Button>
            {(ms.data ?? []).slice(0, 5).map((r) => (
              <p key={String(r.id)} className="num text-xs text-fg-muted">{format(parseISO(String(r.log_date)), "MMM d")}: {MEAS.filter(([k]) => r[k.replace(/Cm$/, "_cm").toLowerCase()] !== null).map(([k, l]) => `${l} ${fmt(Number(r[k.replace(/Cm$/, "_cm").toLowerCase()]) / (imperial ? 2.54 : 1), 1)}`).join(" · ")}{r.body_fat_pct ? ` · BF ${r.body_fat_pct}%` : ""}</p>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
