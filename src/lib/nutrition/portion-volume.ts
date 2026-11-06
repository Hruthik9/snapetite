/**
 * Depth-based portion estimate (experimental, shadow mode).
 *
 * Input: a relative depth map from a monocular model (Depth Anything V2 — larger = closer,
 * treated as disparity ∝ 1/distance), the AI's per-item boxes, the plate/bowl box and the
 * user's real plate/bowl diameter. The known diameter fixes the camera distance; heights
 * above the plate come from the disparity ratio; volume is Σ height × pixel footprint;
 * grams = volume × bulk density.
 *
 * Assumptions (why this is a test, not the default): photo roughly top-down, phone main camera
 * (~69° field of view on the long side), disparity has no offset. The accuracy scoreboard
 * decides whether these hold well enough on real meals.
 */

export type Box = [number, number, number, number]; // [ymin, xmin, ymax, xmax], 0..1000
export type ContainerType = "plate" | "bowl" | "none";

export interface DepthMap {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

export interface DepthItemInput {
  key: string;
  name: string;
  category: string;
  box: Box | null;
  isInferred?: boolean;
  aiGrams?: number | null;
}

export interface DepthContext {
  container: { type: ContainerType; box: Box | null } | null;
  plateCm: number;
  bowlCm: number;
  /** field of view across the long side of the photo */
  fovDeg?: number;
}

export interface DepthItemResult {
  key: string;
  grams: number | null;
  volumeCm3: number | null;
  reason?: string;
  outlier?: boolean;
}

export interface DepthResult {
  items: DepthItemResult[];
  reason?: string;
  meta: { distanceCm: number; containerType: ContainerType; diameterCm: number; refDisparity: number } | null;
}

const DEFAULT_FOV = 69;
const MIN_FOOD_HEIGHT_CM = 0.3;
const MAX_HEIGHT_CM = 15;
const BOWL_DEPTH_RATIO = 0.42; // typical bowl depth ÷ rim diameter

/** Bulk density (g per cm³) as served. Keyword overrides beat category defaults. */
const DENSITY_KEYWORDS: [RegExp, number][] = [
  [/salad|lettuce|spinach|greens|arugula|kale|cabbage/i, 0.15],
  [/popcorn|chips|crisps/i, 0.1],
  [/bread|toast|bun|roll|naan|roti|chapati|tortilla|croissant/i, 0.3],
  [/fries|wedges/i, 0.45],
  [/pasta|noodle|spaghetti|macaroni/i, 0.6],
  [/rice|biryani|pilaf|risotto|quinoa|couscous/i, 0.8],
  [/oat|porridge|oatmeal|mash|mashed|puree|hummus/i, 1.0],
  [/curry|dal|dhal|soup|stew|chili|sambar|gravy|yogurt|yoghurt|curd/i, 1.0],
  [/bean|lentil|chickpea/i, 0.9],
  [/egg/i, 0.75],
];
const DENSITY_BY_CATEGORY: Record<string, number | null> = {
  protein: 0.9,
  grain: 0.75,
  vegetable: 0.45,
  fruit: 0.65,
  dairy: 0.95,
  sauce: 1.0,
  dessert: 0.6,
  other: 0.7,
  fat_oil: null, // thin films — invisible to depth
  beverage: null, // liquid in a glass — not a plate portion
};

export function densityFor(name: string, category: string): number | null {
  if (category === "fat_oil" || category === "beverage") return null;
  for (const [re, d] of DENSITY_KEYWORDS) if (re.test(name)) return d;
  return DENSITY_BY_CATEGORY[category] ?? 0.7;
}

function quantile(values: number[], q: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))));
  return s[i];
}

/** Volume of a spherical-cap bowl (rim radius R, depth H) filled to height h from the bottom. */
export function bowlFillVolume(rimRadiusCm: number, depthCm: number, fillCm: number): number {
  const h = Math.max(0, Math.min(fillCm, depthCm));
  const rho = (rimRadiusCm ** 2 + depthCm ** 2) / (2 * depthCm);
  return (Math.PI * h * h * (3 * rho - h)) / 3;
}

export function estimatePortionsFromDepth(depth: DepthMap, items: DepthItemInput[], ctx: DepthContext): DepthResult {
  const none = (reason: string): DepthResult => ({ reason, meta: null, items: items.map((i) => ({ key: i.key, grams: null, volumeCm3: null, reason })) });
  const { width: W, height: H, data } = depth;
  if (!W || !H || data.length < W * H) return none("bad_depth_map");
  const c = ctx.container;
  if (!c || c.type === "none" || !c.box) return none("no_plate_or_bowl");

  const toPx = (b: Box) => ({ y0: (b[0] / 1000) * H, x0: (b[1] / 1000) * W, y1: (b[2] / 1000) * H, x1: (b[3] / 1000) * W });
  const cb = toPx(c.box);
  const dPx = Math.max(cb.x1 - cb.x0, cb.y1 - cb.y0);
  const diameterCm = c.type === "bowl" ? ctx.bowlCm : ctx.plateCm;
  if (!(dPx > 10) || !(diameterCm > 5)) return none("no_plate_or_bowl");
  const fov = ((ctx.fovDeg ?? DEFAULT_FOV) * Math.PI) / 180;
  const f = Math.max(W, H) / 2 / Math.tan(fov / 2); // focal length in px
  const z = (f * diameterCm) / dPx; // camera → rim distance, cm
  if (z < 12 || z > 150) return none("implausible_distance");

  const cx = (cb.x0 + cb.x1) / 2;
  const cy = (cb.y0 + cb.y1) / 2;
  const ra = (cb.x1 - cb.x0) / 2;
  const rb = (cb.y1 - cb.y0) / 2;
  const step = Math.max(1, Math.floor(Math.sqrt((W * H) / 250_000)));
  const at = (x: number, y: number) => data[y * W + x];
  const rNorm = (x: number, y: number) => Math.hypot((x - cx) / ra, (y - cy) / rb);

  // Reference disparity: the plate surface (lower quantile of an inner ring — food is nearer, so higher)
  // or the bowl rim (upper quantile of the outermost ring — the rim is the nearest part of the bowl).
  const ring: number[] = [];
  const [rMin, rMax, q] = c.type === "bowl" ? [0.9, 1.0, 0.7] : [0.8, 0.97, 0.3];
  for (let y = Math.max(0, Math.floor(cb.y0)); y < Math.min(H, Math.ceil(cb.y1)); y += step) {
    for (let x = Math.max(0, Math.floor(cb.x0)); x < Math.min(W, Math.ceil(cb.x1)); x += step) {
      const r = rNorm(x, y);
      if (r >= rMin && r <= rMax) {
        const v = at(x, y);
        if (Number.isFinite(v) && v > 0) ring.push(v);
      }
    }
  }
  const dRef = quantile(ring, q);
  if (!(dRef > 0) || ring.length < 20) return none("no_plate_surface");

  // Assign each pixel inside the container to the smallest item box that contains it.
  const usable = items.map((it) => {
    if (it.isInferred) return { it, reason: "hidden_item" };
    const density = densityFor(it.name, it.category);
    if (density === null) return { it, reason: "not_measurable" };
    if (!it.box) return { it, reason: "no_box" };
    const b = toPx(it.box);
    return { it, b, density, area: (b.x1 - b.x0) * (b.y1 - b.y0), vol: 0, px: 0, heights: [] as number[] };
  });
  const boxed = usable.filter((u): u is Extract<typeof u, { b: unknown }> => "b" in u && !!u.b).sort((a, b) => a.area - b.area);

  for (let y = Math.max(0, Math.floor(cb.y0)); y < Math.min(H, Math.ceil(cb.y1)); y += step) {
    for (let x = Math.max(0, Math.floor(cb.x0)); x < Math.min(W, Math.ceil(cb.x1)); x += step) {
      if (rNorm(x, y) > 1) continue;
      const owner = boxed.find((u) => x >= u.b.x0 && x < u.b.x1 && y >= u.b.y0 && y < u.b.y1);
      if (!owner) continue;
      const d = at(x, y);
      if (!(Number.isFinite(d) && d > 0)) continue;
      const zp = (z * dRef) / d;
      const h = Math.min(MAX_HEIGHT_CM, z - zp); // + above reference, − below (inside a bowl)
      const footprint = ((zp / f) * step) ** 2;
      owner.px += 1;
      owner.heights.push(h);
      if (c.type === "plate") {
        if (h > MIN_FOOD_HEIGHT_CM) owner.vol += h * footprint;
      } else if (h > MIN_FOOD_HEIGHT_CM) {
        owner.vol += h * footprint; // heaped above the rim
      }
    }
  }

  if (c.type === "bowl") {
    // Fill level from the median surface drop below the rim, shared by pixel count.
    const all = boxed.flatMap((u) => u.heights);
    if (all.length) {
      const bowlDepth = BOWL_DEPTH_RATIO * diameterCm;
      const drop = Math.max(0, -quantile(all, 0.5));
      const fill = bowlFillVolume(diameterCm / 2, bowlDepth, bowlDepth - drop);
      const totalPx = boxed.reduce((s, u) => s + u.px, 0) || 1;
      for (const u of boxed) u.vol += (fill * u.px) / totalPx;
    }
  }

  const results: DepthItemResult[] = usable.map((u) => {
    if (!("b" in u) || !u.b) return { key: u.it.key, grams: null, volumeCm3: null, reason: u.reason };
    if (u.px < 10 || u.vol <= 0) return { key: u.it.key, grams: null, volumeCm3: null, reason: "not_visible_in_depth" };
    const grams = Math.round(u.vol * u.density);
    const ai = u.it.aiGrams;
    const outlier = typeof ai === "number" && ai > 0 ? grams / ai > 3 || grams / ai < 1 / 3 : undefined;
    return { key: u.it.key, grams, volumeCm3: Math.round(u.vol), outlier };
  });
  return { items: results, meta: { distanceCm: Math.round(z * 10) / 10, containerType: c.type, diameterCm, refDisparity: dRef } };
}
