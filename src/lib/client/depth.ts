"use client";
import type { DepthMap } from "@/lib/nutrition/portion-volume";

/**
 * On-device monocular depth (Depth Anything V2 Small, Apache-2.0) via transformers.js.
 * Runs entirely in the browser: the library is self-hosted under /vendor, model weights are
 * downloaded once from Hugging Face (~27 MB, quantized) and cached by the browser.
 * Nothing about the photo leaves the phone for this step.
 */

export const DEPTH_MODEL = "onnx-community/depth-anything-v2-small";
const LIB_URL = "/vendor/transformers-4.3.2.min.js";
const TIMEOUT_MS = 120_000;

export type DepthProgress = { stage: "loading"; pct: number | null } | { stage: "analyzing" };

type Estimator = (imageUrl: string) => Promise<DepthMap>;

declare global {
  interface Window {
    /** e2e/tests can inject a deterministic estimator instead of downloading the model */
    __SNAPETITE_DEPTH__?: Estimator;
  }
}

interface TransformersModule {
  env: { allowLocalModels: boolean; useBrowserCache: boolean };
  pipeline: (
    task: "depth-estimation",
    model: string,
    opts: { device?: string; dtype?: string; progress_callback?: (p: { status?: string; progress?: number; file?: string }) => void },
  ) => Promise<(url: string) => Promise<{ predicted_depth: { data: ArrayLike<number>; dims: number[] } }>>;
}

let pipePromise: ReturnType<TransformersModule["pipeline"]> | null = null;
let listeners: ((p: DepthProgress) => void)[] = [];

function emit(p: DepthProgress) {
  for (const l of listeners) l(p);
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
    p.then((v) => (clearTimeout(t), resolve(v)), (e) => (clearTimeout(t), reject(e)));
  });
}

async function loadPipeline() {
  // Bundlers must not touch this import: the file is served as-is from /public.
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ LIB_URL)) as TransformersModule;
  mod.env.allowLocalModels = false;
  mod.env.useBrowserCache = true;
  const files = new Map<string, number>();
  const progress_callback = (p: { status?: string; progress?: number; file?: string }) => {
    if (p.status === "progress" && p.file && typeof p.progress === "number") {
      files.set(p.file, p.progress);
      const vals = [...files.values()];
      emit({ stage: "loading", pct: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) });
    }
  };
  emit({ stage: "loading", pct: null });
  // WASM + 8-bit weights: works on every iPhone and keeps the download small.
  return mod.pipeline("depth-estimation", DEPTH_MODEL, { device: "wasm", dtype: "q8", progress_callback });
}

export function depthSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (window.__SNAPETITE_DEPTH__) return true;
  return typeof WebAssembly === "object" && typeof caches !== "undefined";
}

/** Estimate a depth map for an image URL. Rejects (never hangs) on failure. */
export async function estimateDepth(imageUrl: string, onProgress?: (p: DepthProgress) => void): Promise<DepthMap> {
  if (onProgress) listeners.push(onProgress);
  try {
    if (typeof window !== "undefined" && window.__SNAPETITE_DEPTH__) {
      onProgress?.({ stage: "analyzing" });
      return await window.__SNAPETITE_DEPTH__(imageUrl);
    }
    if (!pipePromise) {
      pipePromise = withTimeout(loadPipeline(), TIMEOUT_MS, "Depth model download");
      pipePromise.catch(() => (pipePromise = null)); // allow a retry later
    }
    const pipe = await pipePromise;
    onProgress?.({ stage: "analyzing" });
    const out = await withTimeout(pipe(imageUrl), TIMEOUT_MS, "Depth analysis");
    const t = out.predicted_depth;
    const [height, width] = t.dims.slice(-2);
    if (!width || !height) throw new Error("Depth model returned an empty map");
    return { data: t.data, width, height };
  } finally {
    if (onProgress) listeners = listeners.filter((l) => l !== onProgress);
  }
}
