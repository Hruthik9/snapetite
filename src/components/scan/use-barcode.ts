"use client";
import { useEffect, useRef } from "react";
import { normalizeBarcode } from "@/lib/nutrition/barcode";

interface Detected {
  code: string;
  format: string | null;
}

type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string; format: string }[]> };

const FORMAT_MAP: Record<string, string> = { ean_13: "EAN_13", ean_8: "EAN_8", upc_a: "UPC_A", upc_e: "UPC_E" };

/**
 * Continuous barcode detection on a playing <video>. Uses the native BarcodeDetector when available,
 * otherwise ZXing on a cropped canvas. A code must be read twice consecutively and pass the GTIN
 * check digit before it is reported, which filters partial/misreads.
 */
export function useBarcodeScanner(getVideo: () => HTMLVideoElement | null, active: boolean, onDetect: (d: Detected) => void) {
  const cb = useRef(onDetect);
  useEffect(() => {
    cb.current = onDetect;
  });

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let last: string | null = null;
    let native: BarcodeDetectorLike | null = null;
    let zxing: { decodeFromCanvas: (c: HTMLCanvasElement) => { getText(): string; getBarcodeFormat(): number } } | null = null;
    let zxFormats: Record<number, string> = {};
    const canvas = document.createElement("canvas");

    async function init() {
      const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): BarcodeDetectorLike; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      if (BD) {
        try {
          const supported = (await BD.getSupportedFormats?.()) ?? [];
          if (supported.includes("ean_13")) native = new BD({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
        } catch {
          native = null;
        }
      }
      if (!native) {
        const [{ BrowserMultiFormatReader }, lib] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map();
        hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [lib.BarcodeFormat.EAN_13, lib.BarcodeFormat.EAN_8, lib.BarcodeFormat.UPC_A, lib.BarcodeFormat.UPC_E]);
        hints.set(lib.DecodeHintType.TRY_HARDER, true);
        zxing = new BrowserMultiFormatReader(hints) as unknown as typeof zxing;
        zxFormats = {
          [lib.BarcodeFormat.EAN_13]: "EAN_13",
          [lib.BarcodeFormat.EAN_8]: "EAN_8",
          [lib.BarcodeFormat.UPC_A]: "UPC_A",
          [lib.BarcodeFormat.UPC_E]: "UPC_E",
        };
      }
      tick();
    }

    async function tick() {
      if (stopped) return;
      const v = getVideo();
      if (v && v.readyState >= 2 && v.videoWidth) {
        try {
          let hit: Detected | null = null;
          if (native) {
            const r = await native.detect(v);
            if (r[0]) hit = { code: r[0].rawValue, format: FORMAT_MAP[r[0].format] ?? null };
          } else if (zxing) {
            // center band crop: faster and more robust for 1D codes
            const w = v.videoWidth;
            const h = v.videoHeight;
            const cw = Math.round(w * 0.9);
            const ch = Math.round(h * 0.5);
            canvas.width = cw;
            canvas.height = ch;
            canvas.getContext("2d", { willReadFrequently: true })!.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
            try {
              const r = zxing.decodeFromCanvas(canvas);
              hit = { code: r.getText(), format: zxFormats[r.getBarcodeFormat()] ?? null };
            } catch {
              /* NotFoundException: no code this frame */
            }
          }
          if (hit && normalizeBarcode(hit.code, hit.format)) {
            if (last === hit.code) {
              stopped = true;
              navigator.vibrate?.(40);
              cb.current(hit);
              return;
            }
            last = hit.code;
          }
        } catch {
          /* transient decode errors are ignored */
        }
      }
      timer = setTimeout(tick, native ? 150 : 220);
    }

    init();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, getVideo]);
}

/** Decode a barcode from an uploaded image (camera roll). */
export async function decodeBarcodeFromFile(file: File): Promise<Detected | null> {
  const url = URL.createObjectURL(file);
  try {
    const [{ BrowserMultiFormatReader }, lib] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
    const hints = new Map();
    hints.set(lib.DecodeHintType.TRY_HARDER, true);
    const r = await new BrowserMultiFormatReader(hints).decodeFromImageUrl(url);
    const fmts: Record<number, string> = { [lib.BarcodeFormat.EAN_13]: "EAN_13", [lib.BarcodeFormat.EAN_8]: "EAN_8", [lib.BarcodeFormat.UPC_A]: "UPC_A", [lib.BarcodeFormat.UPC_E]: "UPC_E" };
    const d = { code: r.getText(), format: fmts[r.getBarcodeFormat()] ?? null };
    return normalizeBarcode(d.code, d.format) ? d : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
