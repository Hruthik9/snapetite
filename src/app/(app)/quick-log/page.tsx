"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Droplets, Pin, Search } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/misc";
import { MacroInline } from "@/components/nutrition/visuals";
import { QuantitySheet, loggableFromCandidate, type Loggable } from "@/components/food/quantity-sheet";
import { api, errorMessage } from "@/lib/client/api";
import { logWater } from "@/lib/client/sync";
import { useInvalidateDiary } from "@/lib/client/hooks";
import type { FoodCandidate } from "@/lib/types";
import { fmt, today } from "@/lib/utils";

/**
 * One-tap logging target for reminders and Home Screen shortcuts: /quick-log?term=creatine
 * finds YOUR food for the word (your default first, then your library) and opens it ready to log.
 */
function QuickLog() {
  const sp = useSearchParams();
  const router = useRouter();
  const invalidate = useInvalidateDiary();
  const term = (sp.get("term") ?? "").trim().slice(0, 60);
  const isWater = term.toLowerCase() === "water";
  const [item, setItem] = useState<Loggable | null>(null);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["quick-log", term],
    enabled: Boolean(term) && !isWater,
    queryFn: () => api<{ personal: FoodCandidate[] }>(`/api/foods/search?${new URLSearchParams({ q: term, external: "0" })}`),
  });
  const best = q.data?.personal[0] ?? null;
  // open the logging sheet automatically once the food is known (one tap from the notification)
  if (best && !opened) {
    setOpened(true);
    setItem(loggableFromCandidate(best));
  }

  async function addWater(ml: number) {
    setBusy(true);
    try {
      const r = await logWater(today(), ml);
      toast.success(r.queued ? "Water saved offline" : `Logged ${ml} ml of water`);
      invalidate(today());
      router.push("/home");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title={term ? `Log ${term}` : "Quick log"} back="/home" />
      <div className="space-y-4 px-5">
        {!term && <Alert tone="info">Nothing to log — this link needs a food, like <code>?term=creatine</code>.</Alert>}
        {isWater && (
          <section className="rounded-[22px] border border-border/70 bg-card p-5 shadow-card">
            <p className="flex items-center gap-2 font-semibold"><Droplets className="h-5 w-5 text-water" /> Log water</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[250, 500, 750].map((ml) => <Button key={ml} variant={ml === 250 ? "primary" : "secondary"} loading={busy} onClick={() => addWater(ml)}>{ml} ml</Button>)}
            </div>
          </section>
        )}
        {!isWater && term && q.isLoading && <Skeleton className="h-24 w-full rounded-[22px]" />}
        {!isWater && q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {best && (
          <button onClick={() => setItem(loggableFromCandidate(best))} className="tap w-full rounded-[22px] border border-border/70 bg-card p-4 text-left shadow-card">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">{best.defaultFor?.length ? <><Pin className="h-3.5 w-3.5" /> Your default for “{best.defaultFor[0]}”</> : "Your food"}</p>
            <p className="mt-1 text-lg font-bold">{best.name}</p>
            <p className="num text-sm text-fg-muted">{fmt(best.basis.nutrients.energy_kcal)} kcal per {best.basis.servingLabel || `${best.basis.servingSize} ${best.basis.servingUnit}`}</p>
            <MacroInline n={best.basis.nutrients} className="mt-1" />
          </button>
        )}
        {!isWater && q.data && !best && (
          <Alert tone="info" title={`No saved food for “${term}” yet`}>
            Log it once from search and save it — next time this opens it directly. <Link className="font-semibold underline" href={`/search?q=${encodeURIComponent(term)}`}>Search “{term}”</Link>
          </Alert>
        )}
        {!isWater && term && (
          <Button variant="outline" className="w-full" asChild><Link href={`/search?q=${encodeURIComponent(term)}`}><Search className="h-4 w-4" /> Pick a different food</Link></Button>
        )}
      </div>
      <QuantitySheet open={Boolean(item)} onOpenChange={(o) => !o && setItem(null)} item={item} onLogged={() => router.push("/home")} />
    </div>
  );
}

export default function Page() {
  return <Suspense><QuickLog /></Suspense>;
}
