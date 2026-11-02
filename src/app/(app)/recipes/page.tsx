"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChefHat, Plus } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { MacroInline } from "@/components/nutrition/visuals";
import { api } from "@/lib/client/api";
import { fmt } from "@/lib/utils";

interface R { id: string; name: string; servings: number; perServing: { energy_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null } }

export default function Recipes() {
  const q = useQuery({ queryKey: ["recipes"], queryFn: () => api<R[]>("/api/recipes") });
  return (
    <div>
      <PageHeader title="Recipes" action={<Button size="sm" asChild><Link href="/recipes/new"><Plus className="h-4 w-4" /> New</Link></Button>} />
      <div className="px-5">
        {q.isLoading && <Skeleton className="h-40 w-full rounded-3xl" />}
        {q.data?.length === 0 && <Card><EmptyState icon={<ChefHat className="h-5 w-5" />} title="No recipes yet" body="Snap a recipe, paste a URL, or type ingredients — we'll compute nutrition per serving." action={<Button size="sm" asChild><Link href="/recipes/new">Analyze a recipe</Link></Button>} /></Card>}
        {q.data && q.data.length > 0 && (
          <Card className="divide-y divide-border overflow-hidden">
            {q.data.map((r) => (
              <Link key={r.id} href={`/recipes/${r.id}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted">
                <div className="grid h-11 w-11 place-items-center rounded-xl bg-muted"><ChefHat className="h-5 w-5 text-fg-muted" /></div>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{r.name}</p><p className="text-xs text-fg-muted">{fmt(r.servings, 1)} servings</p><MacroInline n={r.perServing} /></div>
                <p className="num font-bold">{fmt(r.perServing.energy_kcal)}<span className="block text-[10px] font-semibold uppercase text-fg-subtle">kcal/serv</span></p>
              </Link>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
