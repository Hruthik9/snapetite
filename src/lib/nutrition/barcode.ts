/** BarcodeService helpers: normalize EAN/UPC codes to GTIN-14 for de-duplicated storage. */

export function gtinCheckDigit(body: string): number {
  // body = all digits except the check digit; weights alternate 3,1 from the right
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code.at(-1));
}

/** Expand an 8-digit UPC-E (number system 0/1) to 12-digit UPC-A. */
export function upcEToUpcA(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0];
  const d = upce.slice(1, 7);
  const check = upce[7];
  const last = d[5];
  let body: string;
  if (last <= "2") body = d.slice(0, 2) + last + "0000" + d.slice(2, 5);
  else if (last === "3") body = d.slice(0, 3) + "00000" + d.slice(3, 5);
  else if (last === "4") body = d.slice(0, 4) + "00000" + d[4];
  else body = d.slice(0, 5) + "0000" + last;
  const upca = ns + body + check;
  return isValidGtin(upca) ? upca : null;
}

export interface NormalizedBarcode {
  gtin: string; // 14 digits
  raw: string;
  /** shortest conventional representation used when querying external databases */
  lookup: string;
  format: "EAN_13" | "EAN_8" | "UPC_A" | "UPC_E" | "GTIN_14";
}

/**
 * Normalize any common food barcode. Returns null for invalid input.
 * `formatHint` lets ZXing tell us an 8-digit code is UPC-E rather than EAN-8.
 */
export function normalizeBarcode(raw: string, formatHint?: string | null): NormalizedBarcode | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  const hint = formatHint?.toUpperCase().replace("-", "_");

  if (digits.length === 8 && (hint === "UPC_E" || (!hint && !isValidGtin(digits)))) {
    const upca = upcEToUpcA(digits);
    if (upca) return { gtin: upca.padStart(14, "0"), raw, lookup: upca, format: "UPC_E" };
  }
  if (digits.length === 6 || digits.length === 7) {
    // UPC-E printed without number system and/or check digit — not safely recoverable
    return null;
  }
  if (!isValidGtin(digits)) return null;

  const gtin = digits.padStart(14, "0");
  let format: NormalizedBarcode["format"];
  if (digits.length === 8) format = "EAN_8";
  else if (digits.length === 12) format = "UPC_A";
  else if (digits.length === 13) format = digits.startsWith("0") ? "UPC_A" : "EAN_13";
  else format = "GTIN_14";
  // Open Food Facts indexes UPC-A as 13-digit EAN and EAN-8 as 8 digits
  return { gtin, raw, lookup: digits.length === 8 ? digits : gtin.slice(-13), format };
}

/** Candidate code spellings to try against external databases (13-digit, 12-digit, 8-digit). */
export function lookupVariants(n: NormalizedBarcode): string[] {
  const set = new Set<string>();
  const g = n.gtin;
  if (n.format === "EAN_8") set.add(g.slice(-8));
  set.add(g.slice(-13));
  if (g.slice(-13).startsWith("0")) set.add(g.slice(-12));
  if (g.startsWith("0") === false) set.add(g);
  return [...set];
}
