import "server-only";
import rawData from "@/data/philfct.json";
import { completeness, emptyNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import type { FoodCandidate } from "@/lib/types";

/**
 * Philippine Food Composition Tables (DOST-FNRI PhilFCT, CC0 1.0 extraction).
 * Stored locally so Filipino staples, local fish/produce, and mixed dishes resolve
 * deterministically with zero external rate limits.
 */

interface PhilFctEntry {
  id: string;
  name: string;
  alt?: string;
  group: string | null;
  url: string | null;
  n: Partial<Nutrients>;
}

interface IndexedEntry {
  raw: PhilFctEntry;
  nameNorm: string;
  altNorm: string;
  haystack: string;
  words: Set<string>;
}

const ALIASES: [RegExp, string][] = [
  [/\bpandesal\b/g, "pan de sal"],
  [/\blongganisa\b/g, "longanisa"],
  [/\bhalo[- ]?halo\b/g, "halu halo"],
  [/\bkaldereta\b/g, "caldereta"],
  [/\bmonggo\b/g, "munggo"],
  [/\blitson\b/g, "lechon"],
  [/\btoge\b/g, "togue"],
  [/\bpetsay\b/g, "pechay"],
  [/\bkalamansi\b/g, "calamansi"],
  [/\bube\b/g, "ubi"],
];

function normalizeText(s: string): string {
  let out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [re, rep] of ALIASES) out = out.replace(re, rep);
  return out;
}

const ENTRIES = rawData as PhilFctEntry[];
const BY_ID = new Map<string, PhilFctEntry>();
const INDEX: IndexedEntry[] = ENTRIES.map((raw) => {
  BY_ID.set(raw.id.toUpperCase(), raw);
  const nameNorm = normalizeText(raw.name);
  const altNorm = raw.alt ? normalizeText(raw.alt) : "";
  const haystack = altNorm ? `${nameNorm} ${altNorm}` : nameNorm;
  return { raw, nameNorm, altNorm, haystack, words: new Set(haystack.split(" ").filter(Boolean)) };
});

function toCandidate(item: PhilFctEntry): FoodCandidate {
  const nutrients: Nutrients = { ...emptyNutrients(), ...item.n };
  const displayName = item.alt && !item.name.toLowerCase().includes(item.alt.toLowerCase()) ? `${item.name} (${item.alt})` : item.name;
  return {
    key: `philfct:${item.id}`,
    origin: "external",
    sourceCode: "other_db",
    sourceRecordId: `philfct:${item.id}`,
    sourceUrl: item.url,
    name: displayName,
    brand: "DOST-FNRI PhilFCT",
    basis: {
      servingSize: 100,
      servingUnit: "g",
      servingLabel: "100 g edible portion",
      servingSizeG: 100,
      portions: [],
      nutrients,
    },
    verification: "database",
    confidence: null,
    completeness: completeness(nutrients),
    category: item.group,
    retrievedAt: "2026-02-09T00:00:00.000Z",
  };
}

/** Look up one PhilFCT record by id (e.g. "A042" or "philfct:A042"). */
export function philfctFood(id: string): FoodCandidate | null {
  const clean = id.replace(/^philfct:/i, "").trim().toUpperCase();
  const hit = BY_ID.get(clean);
  return hit ? toCandidate(hit) : null;
}

/** Search the 1,542 PhilFCT records across both English and Tagalog/Filipino names. */
export function philfctSearch(query: string, limit = 8): FoodCandidate[] {
  const q = normalizeText(query);
  if (q.length < 2) return [];
  const tokens = q.split(" ").filter(Boolean);
  if (!tokens.length) return [];

  const scored: { item: PhilFctEntry; score: number }[] = [];
  for (const row of INDEX) {
    if (!tokens.every((t) => row.haystack.includes(t))) continue;
    let score = 0;
    if (row.altNorm === q || row.nameNorm === q) score += 120;
    else if (row.altNorm.startsWith(q) || row.nameNorm.startsWith(q)) score += 60;
    else if (row.haystack.includes(q)) score += 30;
    for (const t of tokens) {
      if (row.words.has(t)) score += 20;
    }
    // Prefer mixed dishes (R) and cooked/ready forms slightly over raw botanical parts when scores tie
    if (row.raw.id.startsWith("R")) score += 6;
    if (/\b(boiled|fried|broiled|roasted|cooked|sweet cured|steamed)\b/.test(row.nameNorm)) score += 4;
    if (/\b(raw|dried|unckd)\b/.test(row.nameNorm)) score -= 2;
    score -= Math.min(20, row.nameNorm.length / 8);
    scored.push({ item: row.raw, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => toCandidate(s.item));
}
