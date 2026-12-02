"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Apple, Bell, ChefHat, ChevronRight, Download, Dumbbell, Inbox, Leaf, LogOut,
  Scale, Settings, Share2, Shield, Smartphone, Target, User, Users,
} from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, Skeleton } from "@/components/ui/misc";
import { useInbox, useProfile } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { pushState, type PushState } from "@/lib/client/push";
import { supabaseBrowser } from "@/lib/supabase/client";
import { db } from "@/lib/client/offline-db";
import { fmt } from "@/lib/utils";

interface RowItem {
  href: string;
  icon: typeof Target;
  label: string;
  badge?: React.ReactNode;
}

function LinkGroup({ title, items, extra }: { title: string; items: RowItem[]; extra?: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <p className="px-1 text-xs font-bold uppercase tracking-wider text-fg-muted">{title}</p>
      <Card className="divide-y divide-border overflow-hidden">
        {items.map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted">
            <l.icon className="h-5 w-5 text-fg-muted" />
            <span className="flex-1 font-medium">{l.label}</span>
            {l.badge}
            <ChevronRight className="h-4 w-4 text-fg-subtle" />
          </Link>
        ))}
        {extra}
      </Card>
    </section>
  );
}

export default function ProfilePage() {
  const p = useProfile();
  const inbox = useInbox();
  const router = useRouter();
  const prof = p.data?.profile;
  const g = p.data?.goals as Record<string, number> | null | undefined;
  const isCoach = Boolean(p.data?.isCoach || isPrimaryCoachEmail(p.data?.email));
  const name = (prof?.display_name as string) || p.data?.email?.split("@")[0] || "";

  const clientsQ = useQuery({
    queryKey: ["coach-clients"],
    queryFn: () => api<{ available: boolean; clients: unknown[] }>("/api/coach/clients"),
    enabled: isCoach,
    staleTime: 60_000,
    retry: false,
  });
  const sharingQ = useQuery({
    queryKey: ["sharing"],
    queryFn: () => api<{ available: boolean; coaches: unknown[] }>("/api/sharing"),
    staleTime: 60_000,
    retry: false,
  });
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    let alive = true;
    pushState().then((s) => alive && setPush(s)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const unread = inbox.data?.unread ?? 0;
  const clientCount = clientsQ.data?.clients?.length ?? 0;
  const coachCount = sharingQ.data?.coaches?.length ?? 0;

  const coachingGroup: RowItem[] = [
    ...(isCoach
      ? [{
          href: "/coach",
          icon: Users,
          label: "Coaching · my clients",
          badge: clientCount > 0 ? <Badge tone="neutral">{clientCount}</Badge> : undefined,
        }]
      : []),
    {
      href: "/sharing",
      icon: Share2,
      label: "Sharing · who sees my logs",
      badge: coachCount > 0 ? <Badge tone="accent">{coachCount} active</Badge> : undefined,
    },
    {
      href: "/inbox",
      icon: Inbox,
      label: "Inbox · notes from my coach",
      badge: unread > 0 ? <Badge tone="accent">{unread} new</Badge> : undefined,
    },
  ];

  const nutritionGroup: RowItem[] = [
    { href: "/goals", icon: Target, label: "Your plan · calories & macros" },
    { href: "/fiber", icon: Leaf, label: "Fiber tracker" },
    { href: "/exercise", icon: Dumbbell, label: "Exercise" },
    { href: "/foods", icon: Apple, label: "My Foods" },
    { href: "/recipes", icon: ChefHat, label: "Recipes" },
    { href: "/progress/weight", icon: Scale, label: "Weight & measurements" },
  ];

  const appGroup: RowItem[] = [
    {
      href: "/reminders",
      icon: Bell,
      label: "Reminders & notifications",
      badge: push?.kind === "on"
        ? <Badge tone="success">On</Badge>
        : push?.kind === "off"
          ? <Badge tone="neutral">Off</Badge>
          : push?.kind === "denied"
            ? <Badge tone="warn">Blocked</Badge>
            : undefined,
    },
    { href: "/profile/edit", icon: User, label: "Edit profile details" },
    { href: "/settings", icon: Settings, label: "Settings" },
    { href: "/install", icon: Smartphone, label: "Install on iPhone" },
    { href: "/privacy", icon: Shield, label: "Privacy policy" },
  ];

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    // clear device cache so the next user on this device can't see this account's foods
    try { const d = await db(); await Promise.all([d.clear("foods"), d.clear("diary")]); } catch {}
    router.replace("/login");
  }

  return (
    <div>
      <PageHeader title="Profile" />
      <div className="space-y-5 px-5 pb-6">
        <Card className="flex items-center gap-4 p-5">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-accent text-2xl font-bold text-accent-fg">{name.slice(0, 1).toUpperCase() || "?"}</div>
          <div className="min-w-0 flex-1">
            {p.isLoading ? <Skeleton className="h-6 w-32" /> : <p className="truncate text-xl font-bold">{name}</p>}
            <p className="truncate text-sm text-fg-muted">{p.data?.email}</p>
            {p.data && !p.data.emailVerified && <Badge tone="warn" className="mt-1">Email not verified</Badge>}
          </div>
        </Card>
        {g && (
          <Card className="grid grid-cols-4 divide-x divide-border text-center">
            {[["kcal", g.calorie_target_kcal], ["Protein", g.protein_g], ["Carbs", g.carbs_g], ["Fat", g.fat_g]].map(([l, v]) => (
              <div key={l as string} className="py-3"><p className="num font-bold">{fmt(v as number)}</p><p className="text-[11px] font-semibold uppercase text-fg-muted">{l}</p></div>
            ))}
          </Card>
        )}

        <LinkGroup title="Coaching & inbox" items={coachingGroup} />
        <LinkGroup title="Plan & food library" items={nutritionGroup} />
        <LinkGroup
          title="App & account"
          items={appGroup}
          extra={
            <a href="/api/account/export?format=json" className="flex items-center gap-3 px-4 py-3.5 active:bg-muted">
              <Download className="h-5 w-5 text-fg-muted" /><span className="flex-1 font-medium">Export my data</span>
            </a>
          }
        />

        <Button variant="outline" className="w-full" onClick={signOut}><LogOut className="h-4 w-4" /> Sign out</Button>
      </div>
    </div>
  );
}
