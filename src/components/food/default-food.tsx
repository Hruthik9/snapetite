"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/client/api";
import { suggestDefaultTerms } from "@/lib/nutrition/defaults";

/**
 * "Use this food by default for …": when a meal photo, description or recipe mentions one of
 * these words, this product is used instead of a generic database match.
 */
export function DefaultFoodCard({ productId, productName }: { productId: string; productName: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["food-defaults", productId], queryFn: () => api<{ available: boolean; terms: string[] }>(`/api/foods/${productId}/defaults`) });
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const terms = q.data?.terms ?? [];
  const suggestions = suggestDefaultTerms(productName, terms);

  async function add(t: string) {
    const value = t.trim();
    if (value.length < 2) return toast.error("Type a food name like “milk” or “whey protein”");
    setBusy(value);
    try {
      const r = await api<{ termKey: string; replacedName: string | null }>(`/api/foods/${productId}/defaults`, { method: "POST", json: { term: value } });
      toast.success(r.replacedName ? `Now your default for “${r.termKey}” (instead of ${r.replacedName})` : `Default for “${r.termKey}”`);
      setTerm("");
      qc.invalidateQueries({ queryKey: ["food-defaults"] });
      qc.invalidateQueries({ queryKey: ["search"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  async function remove(t: string) {
    setBusy(t);
    try {
      await api(`/api/foods/${productId}/defaults?term=${encodeURIComponent(t)}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["food-defaults"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-[var(--radius)] border border-border/60 bg-card p-5 shadow-card" aria-label="Use by default">
      <p className="flex items-center gap-2 font-semibold"><Pin className="h-4 w-4" /> Use by default</p>
      <p className="mt-1 text-sm text-fg-muted">When a meal photo, a description or a recipe says one of these words, this food is used — no brand needed.</p>
      {q.data && !q.data.available ? (
        <p className="mt-3 rounded-2xl bg-warn-soft p-3 text-sm">Run the food-defaults SQL in Supabase to turn this on.</p>
      ) : (
        <>
          {terms.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {terms.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-fg py-1 pl-3 pr-1 text-sm font-semibold text-bg">
                  {t}
                  <button onClick={() => remove(t)} disabled={busy === t} aria-label={`Stop using as default for ${t}`} className="grid h-6 w-6 place-items-center rounded-full hover:bg-bg/15"><X className="h-3.5 w-3.5" /></button>
                </span>
              ))}
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => add(s)} disabled={busy !== null} className="tap inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-sm font-semibold text-fg-muted">
                  <Plus className="h-3.5 w-3.5" /> {s}
                </button>
              ))}
            </div>
          )}
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(term); }}>
            <Input aria-label="Default for food name" placeholder="e.g. whey protein, milk, pecans" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={60} />
            <Button type="submit" variant="secondary" loading={busy === term.trim() && term.trim() !== ""}>Add</Button>
          </form>
          <p className="mt-2 text-[11px] text-fg-subtle">Without a default, the app still picks your saved food when its name contains the word (e.g. “pecans”). Defaults decide when you have several, like two whey powders.</p>
        </>
      )}
    </section>
  );
}
