/** Product fingerprints for matching packaged foods without a barcode. */

const STOP = new Set(["the", "and", "with", "of", "a", "an", "&", "net", "wt", "oz", "g", "ml", "fl", "lb", "kg"]);

export function tokens(s: string | null | undefined): string[] {
  if (!s) return [];
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9%]+/g, " ")
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+(\.\d+)?(g|kg|mg|ml|l|oz|lb|ct|pk|pack)?$/.test(t));
}

/** Order-independent, de-duplicated token string: "acme greek protein vanilla yogurt". */
export function productFingerprint(p: { brand?: string | null; name: string; flavor?: string | null }): string {
  const set = new Set([...tokens(p.brand), ...tokens(p.name), ...tokens(p.flavor)]);
  return [...set].sort().join(" ");
}

/** Jaccard similarity between two fingerprints (0..1). */
export function fingerprintSimilarity(a: string, b: string): number {
  const A = new Set(a.split(" ").filter(Boolean));
  const B = new Set(b.split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}
