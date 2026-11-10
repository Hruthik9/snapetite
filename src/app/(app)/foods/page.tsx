"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Apple, Plus, Search, Star } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Segmented, Skeleton } from "@/components/ui/misc";
import { FoodRow } from "@/components/food/food-search";
import { api } from "@/lib/client/api";
import { cacheFoods } from "@/lib/client/offline-db";
import type { FoodCandidate } from "@/lib/types";

export default function MyFoods() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [tab, setTab] = useState<"all" | "fav">("all");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const list = useQuery({
    queryKey: ["library", dq, tab],
    queryFn: () => api<FoodCandidate[]>(`/api/foods?${new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(tab === "fav" ? { favorites: "1" } : {}) })}`),
  });
  const defaults = useQuery({ queryKey: ["food-defaults", "all"], queryFn: () => api<Record<string, string[]>>("/api/food-defaults"), staleTime: 30_000 });
  useEffect(() => {
    if (list.data && !dq && tab === "all") cacheFoods(list.data).catch(() => {});
  }, [list.data, dq, tab]);
  return (
    <div>
      <PageHeader title="My Foods" subtitle="Your personal food memory" action={<Button size="sm" asChild><Link href="/foods/new"><Plus className="h-4 w-4" /> New</Link></Button>} />
      <div className="space-y-3 px-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
          <Input className="pl-11" type="search" placeholder="Search saved foods" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <p className="text-xs text-fg-muted">Tip: open a food and set it as the default for words like “whey protein” or “milk” — meal scans and recipes will use it automatically.</p>
        <Segmented value={tab} onChange={setTab} options={[{ value: "all", label: "All" }, { value: "fav", label: <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5" />Favorites</span> }]} />
        {list.isLoading && <Skeleton className="h-48 w-full rounded-3xl" />}
        {list.data && list.data.length === 0 && (
          <Card><EmptyState icon={<Apple className="h-5 w-5" />} title={dq ? "No matches" : "No saved foods yet"} body="Scan a barcode or a nutrition label once — it's remembered here forever." action={<Button size="sm" asChild><Link href="/scan">Scan a product</Link></Button>} /></Card>
        )}
        {list.data && list.data.length > 0 && (
          <Card className="p-2">{list.data.map((c) => <FoodRow key={c.key} c={{ ...c, defaultFor: c.productId ? defaults.data?.[c.productId] : undefined }} onClick={() => router.push(`/foods/${c.productId}`)} />)}</Card>
        )}
      </div>
    </div>
  );
}
