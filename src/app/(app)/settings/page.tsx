"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Bell, Download, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Segmented, Switch, Alert } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useProfile, useQueue } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { supabaseBrowser } from "@/lib/supabase/client";
import { db } from "@/lib/client/offline-db";
import { syncNow } from "@/lib/client/sync";

export default function SettingsPage() {
  const p = useProfile();
  const qc = useQueryClient();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const queue = useQueue();
  const prefs = (p.data?.preferences ?? {}) as Record<string, unknown>;
  const primaryCoach = isPrimaryCoachEmail(p.data?.email);
  const isCoach = Boolean(p.data?.isCoach || primaryCoach);
  const [pw, setPw] = useState("");
  const [del, setDel] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function setPref(patch: Record<string, unknown>) {
    try {
      await api("/api/preferences", { method: "PATCH", json: patch });
      qc.invalidateQueries({ queryKey: ["profile"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    } catch (e) { toast.error(errorMessage(e)); }
  }
  async function setCoachMode(v: boolean) {
    setBusy("coach");
    try {
      await api("/api/profile", { method: "PATCH", json: { isCoach: v } });
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success(v ? "Coach mode enabled — open Coaching from Profile" : "Coach mode turned off");
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(null); }
  }
  async function changePassword() {
    if (pw.length < 8) return toast.error("Use at least 8 characters");
    setBusy("pw");
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    setBusy(null);
    if (error) toast.error(error.message);
    else { toast.success("Password updated"); setPw(""); }
  }
  async function deleteAccount() {
    setBusy("del");
    try {
      await api("/api/account", { method: "DELETE", json: { confirm: "DELETE" } });
      try { const d = await db(); await Promise.all([d.clear("foods"), d.clear("diary"), d.clear("queue")]); } catch {}
      await supabaseBrowser().auth.signOut().catch(() => {});
      router.replace("/?deleted=1");
    } catch (e) { toast.error(errorMessage(e)); setBusy(null); }
  }

  return (
    <div>
      <PageHeader title="Settings" back="/profile" />
      <div className="space-y-4 px-5">
        <Card>
          <CardHeader><CardTitle>Appearance</CardTitle></CardHeader>
          <CardContent className="space-y-4 pt-3">
            <Segmented value={(theme as "system" | "light" | "dark") ?? "system"} onChange={(t) => { setTheme(t); setPref({ theme: t }); }} options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
            <div className="flex items-center justify-between"><span className="text-sm font-medium">Units</span>
              <Segmented className="w-48" value={(prefs.unit_system as "metric" | "imperial") ?? "metric"} onChange={(u) => setPref({ unitSystem: u })} options={[{ value: "metric", label: "Metric" }, { value: "imperial", label: "Imperial" }]} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Tracking</CardTitle></CardHeader>
          <CardContent className="space-y-4 pt-3">
            <label className="flex items-center justify-between"><span className="text-sm font-medium">Show weekly insights</span><Switch checked={prefs.insights_enabled !== false} onCheckedChange={(v) => setPref({ insightsEnabled: v })} /></label>
            <label className="flex items-center justify-between"><span className="text-sm font-medium">Show micronutrients</span><Switch checked={prefs.show_micros !== false} onCheckedChange={(v) => setPref({ showMicros: v })} /></label>
            <Field label="Daily water goal (ml)">
              <Input
                key={String(prefs.water_goal_ml ?? "")}
                inputMode="numeric"
                defaultValue={String(prefs.water_goal_ml ?? 2500)}
                onBlur={async (e) => {
                  const v = Math.round(Number(e.target.value));
                  if (v >= 250 && v <= 10000) {
                    if (v !== Number(prefs.water_goal_ml ?? 2500)) {
                      await setPref({ waterGoalMl: v });
                      toast.success("Water goal updated");
                    }
                  } else {
                    toast.error("Enter 250–10,000 ml");
                  }
                }}
              />
            </Field>
          </CardContent>
        </Card>
        <Link href="/reminders" className="tap flex items-center gap-3 rounded-[var(--radius)] border border-border/60 bg-card p-4 shadow-card">
          <Bell className="h-5 w-5" />
          <span className="flex-1"><span className="block text-sm font-semibold">Reminders & notifications</span><span className="block text-xs text-fg-muted">Creatine, water, meals, weigh-ins</span></span>
        </Link>
        <Card id="portions" className="scroll-mt-20">
          <CardHeader><CardTitle>Portion accuracy</CardTitle></CardHeader>
          <CardContent className="space-y-4 pt-3">
            <label className="flex items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Test mode</span>
                <span className="block text-xs text-fg-muted">Adds a Portion check to photo meals: an on-device depth estimate (shadow mode) and fields for scale weights.</span>
              </span>
              <Switch checked={Boolean(prefs.portion_test_mode)} onCheckedChange={(v) => setPref({ portionTestMode: v })} aria-label="Portion test mode" />
            </label>
            <div className="grid grid-cols-2 gap-3" key={`${prefs.plate_diameter_cm ?? ""}-${prefs.bowl_diameter_cm ?? ""}`}>
              <Field label="Dinner plate (cm across)" hint="Usually 25–28">
                <Input inputMode="decimal" defaultValue={String(prefs.plate_diameter_cm ?? 26)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 10 && v <= 45) setPref({ plateDiameterCm: v }); else toast.error("Enter 10–45 cm"); }} />
              </Field>
              <Field label="Bowl (cm across)" hint="Measure the rim">
                <Input inputMode="decimal" defaultValue={String(prefs.bowl_diameter_cm ?? 15)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 8 && v <= 35) setPref({ bowlDiameterCm: v }); else toast.error("Enter 8–35 cm"); }} />
              </Field>
            </div>
            <p className="text-xs text-fg-muted">The depth estimate uses these sizes to turn the photo into real centimetres. Measure the plate you usually eat from.</p>
            <Button variant="secondary" className="w-full" asChild><Link href="/progress/accuracy"><Target className="h-4 w-4" /> Open accuracy scoreboard</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Offline & sync</CardTitle></CardHeader>
          <CardContent className="space-y-3 pt-3">
            <p className="text-sm text-fg-muted">{queue.length ? `${queue.length} entr${queue.length === 1 ? "y" : "ies"} waiting to sync.` : "Everything is synced."}</p>
            {queue.some((q) => q.lastError) && <Alert tone="warn">Last sync error: {queue.find((q) => q.lastError)?.lastError}</Alert>}
            <Button variant="secondary" size="sm" onClick={async () => { const r = await syncNow(); toast(r.remaining ? `${r.remaining} still pending` : "All synced"); qc.invalidateQueries({ queryKey: ["diary"] }); }}>Sync now</Button>
          </CardContent>
        </Card>
        <Card id="account" className="scroll-mt-20">
          <CardHeader><CardTitle>Account</CardTitle></CardHeader>
          <CardContent className="space-y-4 pt-3">
            <label className="flex items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Coach mode</span>
                <span className="block text-xs text-fg-muted">
                  {primaryCoach
                    ? "Always active for your account."
                    : "Show Coaching · my clients in Profile so you can invite clients, view their logs, and set targets."}
                </span>
              </span>
              <Switch
                checked={isCoach}
                disabled={primaryCoach || busy === "coach"}
                onCheckedChange={setCoachMode}
                aria-label="Coach mode"
              />
            </label>
            <Field label="New password"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Button variant="secondary" onClick={changePassword} loading={busy === "pw"}>Change password</Button>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild><a href="/api/account/export?format=json"><Download className="h-4 w-4" /> Export JSON</a></Button>
              <Button variant="outline" size="sm" asChild><a href="/api/account/export?format=csv"><Download className="h-4 w-4" /> Export diary CSV</a></Button>
            </div>
            <Button variant="outline" className="w-full text-danger" onClick={() => setDel(true)}><Trash2 className="h-4 w-4" /> Delete account</Button>
          </CardContent>
        </Card>
      </div>
      <Sheet open={del} onOpenChange={setDel} title="Delete account" description="This permanently deletes your foods, diary, photos and profile. It can't be undone.">
        <div className="space-y-4">
          <Alert tone="danger">Consider exporting your data first.</Alert>
          <Field label='Type "DELETE" to confirm'><Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoCapitalize="characters" /></Field>
          <Button variant="danger" size="lg" className="w-full" disabled={confirmText !== "DELETE"} loading={busy === "del"} onClick={deleteAccount}>Delete everything</Button>
        </div>
      </Sheet>
    </div>
  );
}
