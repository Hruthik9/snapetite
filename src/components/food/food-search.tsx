"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import { ChefHat, Search, Star, Loader2, ScanLine, Plus, Zap, Utensils, Pin, MessageSquareText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge, EmptyState, Alert } from "@/components/ui/misc";
import { MacroInline, SourceBadge } from "@/components/nutrition/visuals";
import { api } from "@/lib/client/api";
import { cacheFoods, cachedFoods } from "@/lib/client/offline-db";
import { useOnline } from "@/lib/client/hooks";
import { fmt, cn } from "@/lib/utils";
import type { FoodCandidate } from "@/lib/types";
import { isFilipinoDish } from "@/lib/nutrition/filipino";

interface SearchResponse {
  personal: FoodCandidate[];
  recipes: { id: string; name: string; servings: number; energyKcalPerServing: number | null; proteinG: number | null }[];
  meals: { id: string; name: string; energyKcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null }[];
  external: FoodCandidate[];
  failedSources: string[];
}

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function FoodRow({ c, onClick, right }: { c: FoodCandidate; onClick: () => void; right?: React.ReactNode }) {
  const kcal = c.basis.nutrients.energy_kcal;
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-muted active:bg-muted">
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-muted">
        {c.imageUrl ? (
          <Image src={c.imageUrl} alt="" fill sizes="48px" className="object-cover" unoptimized />
        ) : (
          <div className="grid h-full place-items-center text-lg font-bold text-fg-subtle">{c.name.slice(0, 1).toUpperCase()}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {c.isFavorite && <Star className="mr-1 inline h-3.5 w-3.5 fill-carbs text-carbs" />}
          {c.name}
        </p>
        <p className="truncate text-xs text-fg-muted">
          {[c.brand, c.basis.servingLabel || `${fmt(c.basis.servingSize, 1)} ${c.basis.servingUnit}`].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-0.5 flex items-center gap-2">
          <MacroInline n={c.basis.nutrients} />
          <SourceBadge source={c.sourceCode} verification={c.verification} />
          {c.defaultFor && c.defaultFor.length > 0 && <Badge tone="success"><Pin className="h-3 w-3" /> Default · {c.defaultFor[0]}</Badge>}
        </div>
      </div>
      <div className="text-right">
        <p className="num font-bold">{fmt(kcal)}</p>
        <p className="text-[10px] font-semibold uppercase text-fg-subtle">kcal</p>
        {right}
      </div>
    </button>
  );
}

export type SearchMeal = SearchResponse["meals"][number];

export function FoodSearch({
  onPick,
  onPickRecipe,
  onPickMeal,
  generic = false,
  autoFocus = true,
  showActions = true,
  scanHref = "/scan",
  initialQuery = "",
}: {
  onPick: (c: FoodCandidate) => void;
  onPickRecipe?: (id: string) => void;
  onPickMeal?: (m: SearchResponse["meals"][number]) => void;
  generic?: boolean;
  autoFocus?: boolean;
  showActions?: boolean;
  scanHref?: string;
  initialQuery?: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const dq = useDebounced(q.trim());
  const online = useOnline();
  const res = useQuery({
    queryKey: ["search", dq, generic],
    queryFn: () => api<SearchResponse>(`/api/foods/search?q=${encodeURIComponent(dq)}&generic=${generic ? 1 : 0}`),
    enabled: online,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (res.data?.personal.length) cacheFoods(res.data.personal).catch(() => {});
  }, [res.data]);

  const [offlineFoods, setOfflineFoods] = useState<FoodCandidate[]>([]);
  useEffect(() => {
    if (!online) cachedFoods().then(setOfflineFoods).catch(() => {});
  }, [online]);
  const offlineFiltered = useMemo(
    () => offlineFoods.filter((f) => `${f.name} ${f.brand ?? ""}`.toLowerCase().includes(dq.toLowerCase())).slice(0, 40),
    [offlineFoods, dq],
  );

  const personal = online ? res.data?.personal ?? [] : offlineFiltered;
  const external = online ? res.data?.external ?? [] : [];
  // dishes (adobo, sinigang, "chicken curry with rice") aren't single database foods — let AI split them
  const canDescribe = showActions && online && dq.length >= 3;
  const dish = canDescribe && isFilipinoDish(dq);
  const describe = (prominent: boolean) => (
    <Link
      href={`/describe?text=${encodeURIComponent(dq)}`}
      className={cn("flex items-center gap-3 rounded-2xl px-3 py-3 text-left", prominent ? "border border-border bg-card shadow-card" : "bg-muted/60")}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg text-bg"><MessageSquareText className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">Describe &ldquo;{dq}&rdquo; with AI</span>
        <span className="block text-xs text-fg-muted">{prominent ? "A dish: AI splits it into ingredients and looks each one up" : "Not here? AI can break it into ingredients"}</span>
      </span>
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
        <Input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={generic ? "Search ingredients (e.g. olive oil)" : "Search foods, brands, recipes"}
          className="pl-11"
          type="search"
          enterKeyHint="search"
          aria-label="Search foods"
        />
        {res.isFetching && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-fg-subtle" />}
      </div>

      {showActions && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
          <Link href={scanHref} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-2 text-sm font-semibold text-accent"><ScanLine className="h-4 w-4" /> Scan</Link>
          <Link href="/foods/new" className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 text-sm font-semibold"><Plus className="h-4 w-4" /> Create food</Link>
          <Link href="/search/quick" className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 text-sm font-semibold"><Zap className="h-4 w-4" /> Quick add</Link>
          <Link href="/recipes/new" className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 text-sm font-semibold"><ChefHat className="h-4 w-4" /> Recipe</Link>
        </div>
      )}

      {!online && <Alert tone="info">Offline: showing foods saved on this device.</Alert>}
      {res.data?.failedSources.length ? (
        <Alert tone="warn">{res.data.failedSources.map((s) => (s === "usda" ? "USDA" : "Open Food Facts")).join(" and ")} didn&apos;t respond. Results may be incomplete.</Alert>
      ) : null}
      {res.isError && <Alert tone="danger">Search failed. Check your connection and try again.</Alert>}
      {dish && describe(true)}

      {personal.length > 0 && (
        <section>
          <h2 className="mb-1 px-2 text-xs font-bold uppercase tracking-wider text-fg-muted">{dq ? "My foods" : "Frequent & recent"}</h2>
          {personal.map((c) => <FoodRow key={c.key} c={c} onClick={() => onPick(c)} />)}
        </section>
      )}
      {onPickRecipe && (res.data?.recipes.length ?? 0) > 0 && (
        <section>
          <h2 className="mb-1 px-2 text-xs font-bold uppercase tracking-wider text-fg-muted">Recipes</h2>
          {res.data!.recipes.map((r) => (
            <button key={r.id} onClick={() => onPickRecipe(r.id)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-muted">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-muted"><ChefHat className="h-5 w-5 text-fg-muted" /></div>
              <div className="flex-1">
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-fg-muted">{fmt(r.servings, 1)} servings · {fmt(r.proteinG, 1)} g protein/serving</p>
              </div>
              <p className="num font-bold">{fmt(r.energyKcalPerServing)}<span className="block text-[10px] font-semibold uppercase text-fg-subtle">kcal</span></p>
            </button>
          ))}
        </section>
      )}
      {onPickMeal && (res.data?.meals.length ?? 0) > 0 && (
        <section>
          <h2 className="mb-1 px-2 text-xs font-bold uppercase tracking-wider text-fg-muted">Saved meals</h2>
          {res.data!.meals.map((m) => (
            <button key={m.id} onClick={() => onPickMeal(m)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-muted">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-muted"><Utensils className="h-5 w-5 text-fg-muted" /></div>
              <div className="flex-1">
                <p className="font-semibold">{m.name}</p>
                <MacroInline n={{ protein_g: m.proteinG, carbs_g: m.carbsG, fat_g: m.fatG }} />
              </div>
              <p className="num font-bold">{fmt(m.energyKcal)}<span className="block text-[10px] font-semibold uppercase text-fg-subtle">kcal</span></p>
            </button>
          ))}
        </section>
      )}
      {external.length > 0 && (
        <section>
          <h2 className="mb-1 flex items-center gap-2 px-2 text-xs font-bold uppercase tracking-wider text-fg-muted">
            Databases <Badge>USDA · Open Food Facts</Badge>
          </h2>
          {external.map((c) => <FoodRow key={c.key} c={c} onClick={() => onPick(c)} />)}
        </section>
      )}
      {dq.length >= 2 && !res.isFetching && online && personal.length === 0 && external.length === 0 && (
        <EmptyState icon={<Search className="h-5 w-5" />} title="No matches" body="Try a simpler term, scan the barcode, or create the food from its label." />
      )}
      {res.isLoading && online && <div className={cn("h-24 animate-pulse rounded-2xl bg-muted")} />}
      {canDescribe && !dish && !res.isLoading && describe(false)}
    </div>
  );
}
