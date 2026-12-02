"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { BarChart3, BookOpen, Home, ScanLine, User, Apple, ChefHat, Settings, Scale, Target, CloudOff, Plus, Barcode, FileText, Search, Bookmark, Zap, Camera, Droplets, ChevronLeft, MessageSquareText, Dumbbell, Leaf, Bell, Inbox, Share2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOnline, useProfile, useQueue } from "@/lib/client/hooks";
import { isPrimaryCoachEmail } from "@/lib/coaching";
import { Sheet } from "@/components/ui/sheet";

const TABS = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/diary", label: "Diary", icon: BookOpen },
  { href: "/progress", label: "Progress", icon: BarChart3 },
  { href: "/profile", label: "Profile", icon: User },
];
const SECONDARY = [
  { href: "/foods", label: "My Foods", icon: Apple },
  { href: "/recipes", label: "Recipes", icon: ChefHat },
  { href: "/fiber", label: "Fiber", icon: Leaf },
  { href: "/exercise", label: "Exercise", icon: Dumbbell },
  { href: "/progress/weight", label: "Weight", icon: Scale },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/reminders", label: "Reminders", icon: Bell },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/sharing", label: "Sharing", icon: Share2 },
  { href: "/coach", label: "Coaching", icon: Users, coachOnly: true },
  { href: "/settings", label: "Settings", icon: Settings },
];
export const ADD_ACTIONS = [
  { href: "/scan?mode=meal", label: "Scan food", hint: "Snap any meal", icon: Camera },
  { href: "/describe", label: "Describe", hint: "Type or say it", icon: MessageSquareText },
  { href: "/exercise", label: "Exercise", hint: "Log a workout", icon: Dumbbell },
  { href: "/scan?mode=barcode", label: "Barcode", hint: "Packaged foods", icon: Barcode },
  { href: "/scan?mode=label", label: "Food label", hint: "Read nutrition facts", icon: FileText },
  { href: "/search", label: "Food database", hint: "Search everything", icon: Search },
  { href: "/foods", label: "Saved foods", hint: "Your library", icon: Bookmark },
  { href: "/search/quick", label: "Quick add", hint: "Just calories", icon: Zap },
  { href: "/recipes/new", label: "Recipe", hint: "Photo, link or text", icon: ChefHat },
  { href: "/home#water", label: "Water", hint: "Log a glass", icon: Droplets },
];

const isActive = (path: string, href: string) => path === href || (href !== "/home" && path.startsWith(href + "/"));

export function AddSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Add to your log">
      <div className="grid grid-cols-2 gap-3">
        {ADD_ACTIONS.map((a) => (
          <button
            key={a.label}
            onClick={() => { onOpenChange(false); router.push(a.href); }}
            className="tap flex flex-col items-start gap-3 rounded-[22px] border border-border bg-card p-4 text-left"
          >
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-muted"><a.icon className="h-5 w-5" /></span>
            <span><span className="block font-semibold">{a.label}</span><span className="text-xs text-fg-muted">{a.hint}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const online = useOnline();
  const queue = useQueue();
  const profile = useProfile();
  const isCoach = Boolean(profile.data?.isCoach || isPrimaryCoachEmail(profile.data?.email));
  const [addOpen, setAddOpen] = useState(false);
  const isScanner = path === "/scan" || path === "/describe" || path.startsWith("/meals/");
  const showFab = ["/home", "/diary", "/progress", "/profile", "/foods", "/recipes", "/fiber", "/exercise"].includes(path);
  const secondary = SECONDARY.filter((n) => !n.coachOnly || isCoach);
  return (
    <div className="min-h-dvh lg:flex">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-elevated px-4 py-6 lg:flex">
        <Link href="/home" className="mb-8 flex items-center gap-2 px-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-fg text-bg"><ScanLine className="h-5 w-5" /></span>
          <span className="text-lg font-bold tracking-tight">Snapetite</span>
        </Link>
        <button onClick={() => setAddOpen(true)} className="tap mb-5 flex items-center justify-center gap-2 rounded-full bg-fg py-3 font-semibold text-bg"><Plus className="h-5 w-5" /> Log food</button>
        <nav className="flex flex-col gap-1">
          {TABS.map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition", isActive(path, n.href) ? "bg-muted text-fg" : "text-fg-muted hover:bg-muted hover:text-fg")}>
              <n.icon className="h-5 w-5" /> {n.label}
            </Link>
          ))}
          <div className="my-3 h-px bg-border" />
          {secondary.map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition", isActive(path, n.href) ? "bg-muted text-fg" : "text-fg-muted hover:bg-muted hover:text-fg")}>
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        {(!online || queue.length > 0) && (
          <div className="pt-safe sticky top-0 z-30 bg-fg text-bg">
            <p className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold">
              <CloudOff className="h-3.5 w-3.5" />
              {!online ? "Offline — entries are saved on this device" : "Syncing"}
              {queue.length > 0 && ` · ${queue.length} pending`}
            </p>
          </div>
        )}
        <main className="pb-nav mx-auto w-full max-w-3xl">{children}</main>
      </div>

      {/* floating add button (Cal AI pattern) */}
      {showFab && (
        <motion.button
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          onClick={() => setAddOpen(true)}
          aria-label="Add food"
          className="tap fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] right-5 z-40 grid h-16 w-16 place-items-center rounded-full bg-fg text-bg shadow-[0_10px_30px_rgba(0,0,0,0.25)] lg:hidden"
        >
          <Plus className="h-8 w-8" strokeWidth={2.4} />
        </motion.button>
      )}

      {!isScanner && (
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-elevated/90 backdrop-blur-xl lg:hidden" aria-label="Primary">
          <ul className="mx-auto grid max-w-md grid-cols-4 px-4 pt-1.5">
            {TABS.map((n) => {
              const on = isActive(path, n.href);
              return (
                <li key={n.href}>
                  <Link href={n.href} className={cn("flex flex-col items-center gap-1 py-1.5 text-[11px] font-semibold transition", on ? "text-fg" : "text-fg-subtle")}>
                    <n.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.5 : 1.9} />
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <AddSheet open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

export function PageHeader({ title, subtitle, action, back }: { title: string; subtitle?: React.ReactNode; action?: React.ReactNode; back?: string }) {
  return (
    <header className="pt-safe sticky top-0 z-20 bg-bg/85 backdrop-blur-xl">
      <div className="flex items-end justify-between gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0">
          {back && (
            <Link href={back} aria-label="Back" className="tap mb-2 grid h-10 w-10 place-items-center rounded-full bg-card shadow-card">
              <ChevronLeft className="h-5 w-5" />
            </Link>
          )}
          <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-fg-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}
