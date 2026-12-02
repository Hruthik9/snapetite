"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Apple, BookmarkCheck, Plus, Search, Star, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, EmptyState, Segmented, Skeleton } from "@/components/ui/misc";
import { FoodRow } from "@/components/food/food-search";
import { api, errorMessage } from "@/lib/client/api";
import { cacheFoods } from "@/lib/client/offline-db";
import type { FoodCandidate } from "@/lib/types";

export default function MyFoods() {
  const router = useRouter();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [tab, setTab] = useState<"all" | "fav" | "def">("all");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const list = useQuery({
    queryKey: ["library", dq, tab === "fav" ? "fav" : "all"],
    queryFn: () => api<FoodCandidate[]>(`/api/foods?${new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(tab === "fav" ? { favorites: "1" } : {}) })}`),
  });
  const defaults = useQuery({ queryKey: ["food-defaults", "all"], queryFn: () => api<Record<string, string[]>>("/api/food-defaults"), staleTime: 30_000 });
  useEffect(() => {
    if (list.data && !dq && tab === "all") cacheFoods(list.data).catch(() => {});
  }, [list.data, dq, tab]);

  const defaultEntries = useMemo(() => {
    const map = defaults.data ?? {};
    const foods = new Map((list.data ?? []).filter((c) => c.productId).map((c) => [c.productId!, c]));
    const rows: { term: string; productId: string; food: FoodCandidate | null }[] = [];
    for (const [productId, terms] of Object.entries(map)) {
      const food = foods.get(productId) ?? null;
      for (const term of terms) {
        if (!dq || term.toLowerCase().includes(dq.toLowerCase()) || food?.name.toLowerCase().includes(dq.toLowerCase())) {
          rows.push({ term, productId, food });
        }
      }
    }
    return rows.sort((a, b) => a.term.localeCompare(b.term));
  }, [defaults.data, list.data, dq]);

  const allDefaultTerms = useMemo(() => Object.values(defaults.data ?? {}).flat(), [defaults.data]);

  async function removeDefault(productId: string, term: string) {
    try {
      await api(`/api/foods/${productId}/defaults?${new URLSearchParams({ term })}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["food-defaults"] });
      toast.success(`Removed default for “${term}”`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const displayedFoods = useMemo(() => {
    const rows = list.data ?? [];
    if (tab !== "def") return rows;
    const ids = new Set(Object.keys(defaults.data ?? {}));
    return rows.filter((c) => c.productId && ids.has(c.productId));
  }, [list.data, tab, defaults.data]);

  return (
    <div>
      <PageHeader title="My Foods" subtitle="Your personal food memory" action={<Button size="sm" asChild><Link href="/foods/new"><Plus className="h-4 w-4" /> New</Link></Button>} />
      <div className="space-y-3 px-5 pb-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
          <Input className="pl-11" type="search" placeholder="Search saved foods" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {tab !== "def" && allDefaultTerms.length > 0 ? (
          <button
            type="button"
            onClick={() => setTab("def")}
            className="tap flex w-full items-center gap-2 rounded-2xl bg-muted/60 px-3.5 py-2.5 text-left text-xs"
          >
            <BookmarkCheck className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate text-fg-muted">
              <b className="text-fg">Defaults ({allDefaultTerms.length}):</b> {allDefaultTerms.join(" · ")}
            </span>
            <span className="font-semibold underline">Manage</span>
          </button>
        ) : (
          <p className="text-xs text-fg-muted">Tip: open a food and set it as the default for words like “whey protein” or “milk” — meal scans and recipes will use it automatically.</p>
        )}
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: "All" },
            { value: "fav", label: <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5" />Favorites</span> },
            { value: "def", label: <span className="inline-flex items-center gap-1"><BookmarkCheck className="h-3.5 w-3.5" />Defaults{allDefaultTerms.length ? ` (${allDefaultTerms.length})` : ""}</span> },
          ]}
        />
        {tab === "def" && defaultEntries.length > 0 && (
          <Card className="divide-y divide-border overflow-hidden">
            {defaultEntries.map(({ term, productId, food }) => (
              <div key={`${productId}-${term}`} className="flex items-center gap-3 px-4 py-3">
                <Link href={`/foods/${productId}`} className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Badge tone="accent">“{term}”</Badge>
                    <span className="truncate text-sm font-semibold">{food?.name ?? "Saved food"}</span>
                  </div>
                  {food?.brand && <p className="mt-0.5 truncate text-xs text-fg-muted">{food.brand}</p>}
                </Link>
                <button
                  type="button"
                  aria-label={`Remove default ${term}`}
                  onClick={() => removeDefault(productId, term)}
                  className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-fg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </Card>
        )}
        {list.isLoading && <Skeleton className="h-48 w-full rounded-3xl" />}
        {list.data && displayedFoods.length === 0 && !(tab === "def" && defaultEntries.length > 0) && (
          <Card>
            <EmptyState
              icon={<Apple className="h-5 w-5" />}
              title={dq ? "No matches" : tab === "def" ? "No default foods yet" : "No saved foods yet"}
              body={tab === "def" ? "Open any saved food and tap “Use by default for…” (for example whey protein, milk, or creatine)." : "Scan a barcode or a nutrition label once — it's remembered here forever."}
              action={tab === "def" ? <Button size="sm" variant="secondary" onClick={() => setTab("all")}>Browse My Foods</Button> : <Button size="sm" asChild><Link href="/scan">Scan a product</Link></Button>}
            />
          </Card>
        )}
        {tab !== "def" && displayedFoods.length > 0 && (
          <Card className="p-2">{displayedFoods.map((c) => <FoodRow key={c.key} c={{ ...c, defaultFor: c.productId ? defaults.data?.[c.productId] : undefined }} onClick={() => router.push(`/foods/${c.productId}`)} />)}</Card>
        )}
      </div>
    </div>
  );
}
