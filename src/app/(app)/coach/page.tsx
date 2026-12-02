"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Copy, Link2, Share, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert, Badge, EmptyState, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { api, errorMessage } from "@/lib/client/api";
import { useProfile } from "@/lib/client/hooks";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { cn, fmt } from "@/lib/utils";

interface ClientCard {
  clientId: string;
  name: string;
  email: string;
  date: string;
  entries: number;
  consumedKcal: number;
  proteinG: number;
  targetKcal: number | null;
  goals: { proteinG: number } | null;
  lastLoggedAt: string | null;
  status: { label: string; tone: "muted" | "good" | "warn" | "over" };
}
interface Invite { id: string; code: string; label: string | null; url: string; expiresAt: string }

const TONE = { muted: "neutral", good: "success", warn: "warn", over: "danger" } as const;

async function shareInvite(inv: Invite) {
  const text = "Join me on Snapetite so I can coach your nutrition. Open this link and tap Accept:";
  try {
    if (navigator.share) {
      await navigator.share({ title: "Snapetite coaching invite", text, url: inv.url });
      return;
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
  }
  await navigator.clipboard?.writeText(`${text} ${inv.url}`);
  toast.success("Invite link copied");
}

function InviteSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try {
      const inv = await api<Invite>("/api/coach/invites", { method: "POST", json: { label: label.trim() || null } });
      setCreated(inv);
      qc.invalidateQueries({ queryKey: ["coach-invites"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setCreated(null); setLabel(""); } }} title="Invite a client">
      {created ? (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">Send this link to {created.label || "your client"}. When they open it and tap <b>Accept</b>, you&apos;ll see their logs here. It works once and expires in 14 days.</p>
          <div className="flex items-center gap-2 rounded-2xl bg-muted/60 px-3 py-3">
            <Link2 className="h-4 w-4 shrink-0 text-fg-muted" />
            <p className="min-w-0 flex-1 truncate text-sm" data-testid="invite-url">{created.url}</p>
          </div>
          <Button size="lg" className="w-full" onClick={() => shareInvite(created)}><Share className="h-4 w-4" /> Share invite</Button>
          <Button variant="outline" className="w-full" onClick={() => navigator.clipboard?.writeText(created.url).then(() => toast.success("Link copied"))}><Copy className="h-4 w-4" /> Copy link</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">Your client needs a Snapetite account. Once they accept, you can see everything they log, set their calorie and macro targets, and send them notes. They can remove you at any time.</p>
          <Field label="Who is it for? (optional)" hint="Only you see this, to tell invites apart."><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Priya" maxLength={60} /></Field>
          <Button size="lg" className="w-full" loading={busy} onClick={create}><UserPlus className="h-4 w-4" /> Create invite link</Button>
        </div>
      )}
    </Sheet>
  );
}

export default function CoachPage() {
  const qc = useQueryClient();
  const prof = useProfile();
  const isCoach = Boolean(prof.data?.isCoach || isPrimaryCoachEmail(prof.data?.email));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const clients = useQuery({ queryKey: ["coach-clients"], queryFn: () => api<{ available: boolean; clients: ClientCard[] }>("/api/coach/clients"), enabled: isCoach, refetchInterval: 60_000 });
  const invites = useQuery({ queryKey: ["coach-invites"], queryFn: () => api<{ available: boolean; invites: Invite[] }>("/api/coach/invites"), enabled: isCoach });
  const list = clients.data?.clients ?? [];
  const pending = invites.data?.invites ?? [];

  async function enableCoach() {
    setEnabling(true);
    try {
      await api("/api/profile", { method: "PATCH", json: { isCoach: true } });
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Coach mode enabled");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setEnabling(false);
    }
  }

  async function cancel(inv: Invite) {
    try {
      await api(`/api/coach/invites/${inv.id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["coach-invites"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div>
      <PageHeader title="Clients" subtitle="People who share their logs with you" back="/profile" action={isCoach ? <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> Invite</Button> : undefined} />
      <div className="space-y-4 px-5 pb-10">
        {!prof.isLoading && !isCoach && (
          <Card>
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Coach mode is off"
              body="Turn on Coach mode to invite clients, view their nutrition logs, and set targets. You can manage this any time in Settings → Account."
              action={<Button size="sm" loading={enabling} onClick={enableCoach}>Enable Coach mode</Button>}
            />
          </Card>
        )}
        {(prof.isLoading || (isCoach && clients.isLoading)) && <Skeleton className="h-24 w-full rounded-[22px]" />}
        {isCoach && (clients.data?.available === false || invites.data?.available === false) && <Alert tone="warn" title="One-time setup needed">Run the coaching SQL in Supabase, then reload.</Alert>}
        {isCoach && clients.isError && <Alert tone="danger">{errorMessage(clients.error)}</Alert>}

        {isCoach && !clients.isLoading && clients.data?.available !== false && list.length === 0 && (
          <Card>
            <EmptyState icon={<Users className="h-5 w-5" />} title="No clients yet" body="Invite someone. Once they accept, their meals, totals and progress show up here." action={<Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="h-4 w-4" /> Invite a client</Button>} />
          </Card>
        )}

        {list.length > 0 && (
          <section className="space-y-2" aria-label="Your clients">
            {list.map((c) => {
              const pct = c.targetKcal ? Math.min(1, c.consumedKcal / c.targetKcal) : 0;
              return (
                <Link key={c.clientId} href={`/coach/${c.clientId}`} className="tap block rounded-[20px] border border-border/70 bg-card p-4 shadow-card">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-lg font-bold">{c.name.slice(0, 1).toUpperCase()}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.name}</p>
                      <p className="num truncate text-xs text-fg-muted">{fmt(c.consumedKcal)}{c.targetKcal ? ` / ${fmt(c.targetKcal)}` : ""} kcal · {fmt(c.proteinG)}{c.goals ? ` / ${fmt(c.goals.proteinG)}` : ""} g protein</p>
                    </div>
                    <Badge tone={TONE[c.status.tone]}>{c.status.label}</Badge>
                    <ChevronRight className="h-4 w-4 shrink-0 text-fg-subtle" />
                  </div>
                  {c.targetKcal ? (
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className={cn("h-full rounded-full", c.status.tone === "over" ? "bg-danger" : "bg-fg")} style={{ width: `${pct * 100}%` }} />
                    </div>
                  ) : null}
                </Link>
              );
            })}
            <p className="text-[11px] text-fg-subtle">Today is shown in each client&apos;s own time zone.</p>
          </section>
        )}

        {pending.length > 0 && (
          <section aria-label="Open invites">
            <p className="mb-2 text-sm font-semibold">Waiting to accept</p>
            <Card className="divide-y divide-border overflow-hidden">
              {pending.map((inv) => (
                <div key={inv.id} className="flex items-center gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{inv.label || "Invite link"}</p>
                    <p className="text-[11px] text-fg-muted">Expires {new Date(inv.expiresAt).toLocaleDateString()}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => shareInvite(inv)}><Share className="h-4 w-4" /> Share</Button>
                  <button
                    onClick={() => navigator.clipboard?.writeText(inv.url).then(() => toast.success("Invite link copied"))}
                    aria-label={`Copy invite link ${inv.label ?? ""}`}
                    className="tap grid h-9 w-9 place-items-center rounded-full text-fg-muted"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button onClick={() => cancel(inv)} aria-label={`Cancel invite ${inv.label ?? ""}`} className="tap grid h-9 w-9 place-items-center rounded-full text-fg-muted"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </Card>
          </section>
        )}
      </div>
      <InviteSheet open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}
