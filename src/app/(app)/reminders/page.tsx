"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Copy, Plus, Send, Share, Smartphone, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert, Skeleton, Switch } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { api, errorMessage } from "@/lib/client/api";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/client/push";
import { DAY_LABELS, describeDays, formatTime12, REMINDER_PRESETS } from "@/lib/reminders";
import { cn } from "@/lib/utils";

interface Reminder { id: string; title: string; body: string | null; timeOfDay: string; days: number[]; timezone: string; foodTerm: string | null; skipIfLogged: boolean; enabled: boolean; kind?: "custom" | "daily_tip" }
type Draft = Omit<Reminder, "id" | "timezone">;

const EMPTY: Draft = { title: "", body: "", timeOfDay: "09:00", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: "", skipIfLogged: true, enabled: true };
const TIP_DRAFT: Draft = { title: "Daily motivation", body: null, timeOfDay: "08:30", days: [0, 1, 2, 3, 4, 5, 6], foodTerm: null, skipIfLogged: false, enabled: true, kind: "daily_tip" };
const TIP_BLURB = "A short daily push: motivation, sugar-craving tips, workout nudges and food facts.";

function NotificationCard() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    pushState().then((s) => alive && setState(s)).catch(() => alive && setState({ kind: "unsupported", reason: "browser" }));
    return () => { alive = false; };
  }, []);
  async function run(name: string, fn: () => Promise<unknown>) {
    setBusy(name);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? errorMessage(e) : String(e)); } finally { setBusy(null); }
  }
  return (
    <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Push notifications">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-10 w-10 place-items-center rounded-2xl", state?.kind === "on" ? "bg-fg text-bg" : "bg-muted")}>{state?.kind === "on" ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Notifications</p>
          <p className="text-xs text-fg-muted">
            {state === null ? "Checking…" : state.kind === "on" ? "On for this device" : state.kind === "off" ? "Off on this device" : state.kind === "denied" ? "Blocked in iPhone Settings" : state.reason === "not_installed" ? "Add Snapetite to your Home Screen first" : "Not supported in this browser"}
          </p>
        </div>
        {state?.kind === "off" && <Button size="sm" loading={busy === "on"} onClick={() => run("on", async () => { const s = await enablePush(); setState(s); if (s.kind === "on") toast.success("Notifications on"); })}>Enable</Button>}
        {state?.kind === "on" && <Button size="sm" variant="secondary" loading={busy === "off"} onClick={() => run("off", async () => setState(await disablePush()))}>Turn off</Button>}
      </div>
      {state?.kind === "on" && (
        <Button variant="outline" className="mt-3 w-full" loading={busy === "test"} onClick={() => run("test", async () => { await api("/api/push/test", { method: "POST" }); toast.success("Test sent — check your notifications"); })}>
          <Send className="h-4 w-4" /> Send a test notification
        </Button>
      )}
      {state?.kind === "unsupported" && state.reason === "not_installed" && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-xs text-fg-muted"><Share className="h-4 w-4 shrink-0" />In Safari tap Share → <b>Add to Home Screen</b>, open Snapetite from the new icon, then come back here. iPhones only allow notifications for Home Screen apps (iOS 16.4+).</p>
      )}
      {state?.kind === "denied" && <p className="mt-3 text-xs text-fg-muted">Open iPhone Settings → Notifications → Snapetite and allow notifications, then reopen the app.</p>}
    </section>
  );
}

function ReminderForm({ initial, onSave, busy }: { initial: Draft; onSave: (d: Draft) => void; busy: boolean }) {
  const [d, setD] = useState<Draft>(initial);
  const toggleDay = (i: number) => setD({ ...d, days: d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i] });
  const tip = d.kind === "daily_tip";
  return (
    <div className="space-y-4">
      {tip ? (
        <p className="flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-sm text-fg-muted"><Sparkles className="mt-0.5 h-4 w-4 shrink-0" />{TIP_BLURB} A different one each day.</p>
      ) : (
        <>
          <Field label="Title"><Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Creatine" maxLength={80} /></Field>
          <Field label="Message (optional)"><Input value={d.body ?? ""} onChange={(e) => setD({ ...d, body: e.target.value })} placeholder="Time for your creatine — tap to log it." maxLength={200} /></Field>
        </>
      )}
      <Field label="Time"><Input type="time" value={d.timeOfDay} onChange={(e) => setD({ ...d, timeOfDay: e.target.value })} /></Field>
      <div>
        <p className="mb-2 text-[13px] font-medium text-fg-muted">Days</p>
        <div className="flex gap-1.5">
          {DAY_LABELS.map((l, i) => (
            <button key={i} type="button" aria-pressed={d.days.includes(i)} aria-label={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]} onClick={() => toggleDay(i)} className={cn("tap grid h-10 flex-1 place-items-center rounded-full border text-sm font-semibold", d.days.includes(i) ? "border-fg bg-fg text-bg" : "border-border text-fg-muted")}>{l}</button>
          ))}
        </div>
      </div>
      {!tip && (
        <Field label="One-tap log (optional)" hint="A food word like “creatine” or “whey protein” — tapping the notification opens it ready to log. Use “water” to log a glass.">
          <Input value={d.foodTerm ?? ""} onChange={(e) => setD({ ...d, foodTerm: e.target.value })} placeholder="creatine" maxLength={60} />
        </Field>
      )}
      {!tip && d.foodTerm && d.foodTerm.trim().toLowerCase() !== "water" && (
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm">Skip if I&apos;ve already logged it that day</span>
          <Switch checked={d.skipIfLogged} onCheckedChange={(v) => setD({ ...d, skipIfLogged: v })} aria-label="Skip if already logged" />
        </label>
      )}
      <Button size="lg" className="w-full" loading={busy} disabled={!d.title.trim() || !d.days.length || !d.timeOfDay} onClick={() => onSave(d)}>Save reminder</Button>
    </div>
  );
}

const SHORTCUTS = [
  { label: "Log creatine", path: "/quick-log?term=creatine" },
  { label: "Log a glass of water", path: "/quick-log?term=water" },
  { label: "Describe a meal", path: "/describe" },
  { label: "Scan food", path: "/scan?mode=meal" },
];

export default function RemindersPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reminders"], queryFn: () => api<{ available: boolean; reminders: Reminder[] }>("/api/reminders") });
  const [form, setForm] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // origin is only known in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
  }, []);
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  async function save(d: Draft) {
    setBusy(true);
    try {
      const { kind, ...rest } = d;
      const json = { ...rest, title: d.title.trim(), body: d.body?.trim() || null, foodTerm: d.foodTerm?.trim() || null, timezone: tz, ...(form?.id ? {} : { kind: kind ?? "custom" }) };
      if (form?.id) await api(`/api/reminders/${form.id}`, { method: "PATCH", json });
      else await api("/api/reminders", { method: "POST", json });
      toast.success("Reminder saved");
      setForm(null);
      qc.invalidateQueries({ queryKey: ["reminders"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function patch(r: Reminder, json: Partial<Reminder>) {
    try {
      await api(`/api/reminders/${r.id}`, { method: "PATCH", json: { ...json, timezone: tz } });
      qc.invalidateQueries({ queryKey: ["reminders"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  async function remove(r: Reminder) {
    try {
      await api(`/api/reminders/${r.id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["reminders"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const list = q.data?.reminders ?? [];
  const hasTip = list.some((r) => r.kind === "daily_tip");
  const usedPresets = new Set(list.map((r) => r.title.toLowerCase()));

  return (
    <div>
      <PageHeader title="Reminders" subtitle="Notifications on your Home Screen" back="/profile" action={<Button size="sm" onClick={() => setForm({ id: null, draft: EMPTY })}><Plus className="h-4 w-4" /> New</Button>} />
      <div className="space-y-4 px-5 pb-10">
        <NotificationCard />

        {q.data && !q.data.available && <Alert tone="warn" title="One-time setup needed">Run the push-reminders SQL in Supabase, then reload.</Alert>}
        {q.isLoading && <Skeleton className="h-32 w-full rounded-[22px]" />}

        {list.length > 0 && (
          <section className="space-y-2" aria-label="Your reminders">
            {list.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-[20px] border border-border/70 bg-card p-4 shadow-card">
                <button className="min-w-0 flex-1 text-left" onClick={() => setForm({ id: r.id, draft: { title: r.title, body: r.body, timeOfDay: r.timeOfDay, days: r.days, foodTerm: r.foodTerm, skipIfLogged: r.skipIfLogged, enabled: r.enabled, kind: r.kind } })} aria-label={`Edit ${r.title}`}>
                  <p className={cn("num text-2xl font-bold leading-none", !r.enabled && "text-fg-subtle")}>{formatTime12(r.timeOfDay)}</p>
                  <p className={cn("mt-1 flex items-center gap-1.5 truncate text-sm font-semibold", !r.enabled && "text-fg-subtle")}>{r.kind === "daily_tip" && <Sparkles className="h-3.5 w-3.5" />}{r.title}</p>
                  <p className="truncate text-xs text-fg-muted">{r.kind === "daily_tip" ? "Quotes, craving tips, workouts & food facts" : `${describeDays(r.days)}${r.foodTerm ? ` · one-tap log: ${r.foodTerm}` : ""}`}</p>
                </button>
                <Switch checked={r.enabled} onCheckedChange={(v) => patch(r, { enabled: v })} aria-label={`${r.title} on`} />
                <button onClick={() => remove(r)} aria-label={`Delete ${r.title}`} className="tap grid h-9 w-9 place-items-center rounded-full text-fg-muted"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </section>
        )}

        {q.data?.available && !hasTip && (
          <section className="flex items-center gap-3 rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Daily motivation">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-muted"><Sparkles className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Daily motivation</p>
              <p className="text-xs text-fg-muted">{TIP_BLURB}</p>
            </div>
            <Button size="sm" onClick={() => setForm({ id: null, draft: TIP_DRAFT })}>Add</Button>
          </section>
        )}

        {q.data?.available !== false && (
          <section aria-label="Quick add">
            <p className="mb-2 text-sm font-semibold">Quick add</p>
            <div className="flex flex-wrap gap-2">
              {REMINDER_PRESETS.filter((p) => !usedPresets.has(p.title.toLowerCase())).map((p) => (
                <button key={p.title} onClick={() => setForm({ id: null, draft: { ...EMPTY, ...p } })} className="tap inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-sm font-semibold shadow-card">
                  <Plus className="h-3.5 w-3.5" /> {p.title} <span className="font-normal text-fg-muted">{formatTime12(p.timeOfDay)}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-fg-subtle">Times use your phone&apos;s time zone ({tz}). Reminders arrive within about 5 minutes of the set time.</p>
          </section>
        )}

        <section className="rounded-[22px] border border-border/70 bg-card p-4 shadow-card" aria-label="Home Screen shortcuts">
          <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4" /> Home Screen shortcuts</p>
          <p className="mt-1 text-sm text-fg-muted">iPhone widgets need a native app, but you can get one-tap buttons with the Shortcuts app: New Shortcut → <b>Open URLs</b> → paste a link below → add the <b>Shortcuts</b> widget to your Home Screen.</p>
          <div className="mt-3 space-y-2">
            {SHORTCUTS.map((s) => (
              <div key={s.path} className="flex items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{s.label}</p>
                  <p className="truncate text-[11px] text-fg-muted">{origin}{s.path}</p>
                </div>
                <button
                  aria-label={`Copy link: ${s.label}`}
                  onClick={() => navigator.clipboard?.writeText(`${origin}${s.path}`).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy"))}
                  className="tap grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-fg-subtle">Shortcuts open links in Safari, so sign in there once. <Link href="/quick-log?term=creatine" className="underline">Try one</Link></p>
        </section>
      </div>

      <Sheet open={form !== null} onOpenChange={(o) => !o && setForm(null)} title={form?.draft.kind === "daily_tip" ? "Daily motivation" : form?.id ? "Edit reminder" : "New reminder"}>
        {form && <ReminderForm key={`${form.id ?? "new"}:${form.draft.title}:${form.draft.timeOfDay}`} initial={form.draft} onSave={save} busy={busy} />}
      </Sheet>
    </div>
  );
}
