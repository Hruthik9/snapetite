"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Apple, ChefHat, ChevronRight, Download, LogOut, Scale, Settings, Shield, Smartphone, Target, User, Bell, Users, Share2, Inbox } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, Skeleton } from "@/components/ui/misc";
import { useProfile } from "@/lib/client/hooks";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { supabaseBrowser } from "@/lib/supabase/client";
import { db } from "@/lib/client/offline-db";
import { fmt } from "@/lib/utils";

const LINKS = [
  { href: "/goals", icon: Target, label: "Your plan · calories & macros" },
  { href: "/reminders", icon: Bell, label: "Reminders & notifications" },
  { href: "/coach", icon: Users, label: "Coaching · my clients" },
  { href: "/sharing", icon: Share2, label: "Sharing · who sees my logs" },
  { href: "/inbox", icon: Inbox, label: "Inbox · notes from my coach" },
  { href: "/foods", icon: Apple, label: "My Foods" },
  { href: "/recipes", icon: ChefHat, label: "Recipes" },
  { href: "/progress/weight", icon: Scale, label: "Weight & measurements" },
  { href: "/onboarding", icon: User, label: "Edit profile details" },
  { href: "/settings", icon: Settings, label: "Settings" },
  { href: "/install", icon: Smartphone, label: "Install on iPhone" },
  { href: "/privacy", icon: Shield, label: "Privacy policy" },
];

export default function ProfilePage() {
  const p = useProfile();
  const router = useRouter();
  const prof = p.data?.profile;
  const g = p.data?.goals as Record<string, number> | null | undefined;
  const isCoach = Boolean(p.data?.isCoach || isPrimaryCoachEmail(p.data?.email));
  const name = (prof?.display_name as string) || p.data?.email?.split("@")[0] || "";
  const links = LINKS.filter((l) => l.href !== "/coach" || isCoach);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    // clear device cache so the next user on this device can't see this account's foods
    try { const d = await db(); await Promise.all([d.clear("foods"), d.clear("diary")]); } catch {}
    router.replace("/login");
  }

  return (
    <div>
      <PageHeader title="Profile" />
      <div className="space-y-4 px-5">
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
        <Card className="divide-y divide-border overflow-hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted">
              <l.icon className="h-5 w-5 text-fg-muted" /><span className="flex-1 font-medium">{l.label}</span><ChevronRight className="h-4 w-4 text-fg-subtle" />
            </Link>
          ))}
          <a href="/api/account/export?format=json" className="flex items-center gap-3 px-4 py-3.5 active:bg-muted"><Download className="h-5 w-5 text-fg-muted" /><span className="flex-1 font-medium">Export my data</span></a>
        </Card>
        <Button variant="outline" className="w-full" onClick={signOut}><LogOut className="h-4 w-4" /> Sign out</Button>
      </div>
    </div>
  );
}
