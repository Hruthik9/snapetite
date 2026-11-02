/** Unit model. Mass and volume are never converted into each other without a density. */

export const MASS_UNITS = { mg: 0.001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 } as const;
export const VOLUME_UNITS = {
  ml: 1,
  l: 1000,
  tsp: 4.92892159375,
  tbsp: 14.78676478125,
  fl_oz: 29.5735295625,
  cup: 236.5882365,
} as const;
export const COUNT_UNITS = ["piece", "slice", "scoop", "bar", "can", "bottle", "egg"] as const;
export const SPECIAL_UNITS = ["serving", "package"] as const;

export type MassUnit = keyof typeof MASS_UNITS;
export type VolumeUnit = keyof typeof VOLUME_UNITS;
export type CountUnit = (typeof COUNT_UNITS)[number];
export type SpecialUnit = (typeof SPECIAL_UNITS)[number];
export type Unit = MassUnit | VolumeUnit | CountUnit | SpecialUnit;

export const ALL_UNITS: Unit[] = [
  ...(Object.keys(MASS_UNITS) as MassUnit[]),
  ...(Object.keys(VOLUME_UNITS) as VolumeUnit[]),
  ...COUNT_UNITS,
  ...SPECIAL_UNITS,
];

export const UNIT_LABELS: Record<Unit, string> = {
  mg: "mg",
  g: "g",
  kg: "kg",
  oz: "oz",
  lb: "lb",
  ml: "ml",
  l: "L",
  tsp: "tsp",
  tbsp: "tbsp",
  fl_oz: "fl oz",
  cup: "cup",
  piece: "piece",
  slice: "slice",
  scoop: "scoop",
  bar: "bar",
  can: "can",
  bottle: "bottle",
  egg: "egg",
  serving: "serving",
  package: "package",
};

export const isMass = (u: string): u is MassUnit => u in MASS_UNITS;
export const isVolume = (u: string): u is VolumeUnit => u in VOLUME_UNITS;
export const isCount = (u: string): u is CountUnit => (COUNT_UNITS as readonly string[]).includes(u);
export const isUnit = (u: string): u is Unit => (ALL_UNITS as string[]).includes(u);

export const toGrams = (qty: number, unit: MassUnit) => qty * MASS_UNITS[unit];
export const toMl = (qty: number, unit: VolumeUnit) => qty * VOLUME_UNITS[unit];

/** Parse free text units coming from labels / AI / databases. Returns null when unknown. */
export function parseUnit(raw: string | null | undefined): Unit | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/\.$/, "");
  const map: Record<string, Unit> = {
    g: "g", gr: "g", gram: "g", grams: "g", gm: "g",
    kg: "kg", kilogram: "kg", kilograms: "kg",
    mg: "mg", milligram: "mg", milligrams: "mg",
    oz: "oz", ounce: "oz", ounces: "oz", "net wt oz": "oz",
    lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
    ml: "ml", milliliter: "ml", milliliters: "ml", millilitre: "ml", mls: "ml",
    l: "l", liter: "l", liters: "l", litre: "l", litres: "l",
    tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp",
    tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", tbs: "tbsp", tbl: "tbsp",
    "fl oz": "fl_oz", "fl. oz": "fl_oz", floz: "fl_oz", fl_oz: "fl_oz", "fluid ounce": "fl_oz", "fluid ounces": "fl_oz",
    cup: "cup", cups: "cup",
    piece: "piece", pieces: "piece", pc: "piece", pcs: "piece", each: "piece", ea: "piece", item: "piece", unit: "piece",
    slice: "slice", slices: "slice",
    scoop: "scoop", scoops: "scoop",
    bar: "bar", bars: "bar",
    can: "can", cans: "can",
    bottle: "bottle", bottles: "bottle",
    egg: "egg", eggs: "egg",
    serving: "serving", servings: "serving", srv: "serving",
    package: "package", packages: "package", pack: "package", pkg: "package", container: "package",
  };
  return map[s] ?? null;
}
