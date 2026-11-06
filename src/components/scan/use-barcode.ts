"use client";
import { useEffect, useRef } from "react";
import { normalizeBarcode } from "@/lib/nutrition/barcode";

export interface Detected {
  code: string;
  format: string | null;
}

type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string; format: string }[]> };

const FORMAT_MAP: Record<string, string> = { ean_13: "EAN_13", ean_8: "EAN_8", upc_a: "UPC_A", upc_e: "UPC_E" };

/**
 * Continuous barcode detection on a playing <video>. Uses native BarcodeDetector when available,
 * otherwise ZXing on cropped/rotated canvas. Triggers immediately once a barcode passes the GTIN
 * check digit or normalization check.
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
    let native: BarcodeDetectorLike | null = null;
    let zxing: { decodeFromCanvas: (c: HTMLCanvasElement) => { getText(): string; getBarcodeFormat(): number }; decodeBitmap: (b: unknown) => { getText(): string; getBarcodeFormat(): number } } | null = null;
    let bcr: { createBinaryBitmapFromCanvas: (c: HTMLCanvasElement) => { isRotateSupported: () => boolean; rotateCounterClockwise: () => unknown } } | null = null;
    let zxFormats: Record<number, string> = {};
    const canvas = document.createElement("canvas");

    async function init() {
      const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): BarcodeDetectorLike; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      if (BD) {
        try {
          const supported = (await BD.getSupportedFormats?.()) ?? [];
          if (supported.includes("ean_13") || supported.includes("upc_a")) {
            native = new BD({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
          }
        } catch {
          native = null;
        }
      }
      if (!native) {
        const [{ BrowserMultiFormatReader, BrowserCodeReader }, lib] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map();
        hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [lib.BarcodeFormat.EAN_13, lib.BarcodeFormat.EAN_8, lib.BarcodeFormat.UPC_A, lib.BarcodeFormat.UPC_E]);
        hints.set(lib.DecodeHintType.TRY_HARDER, true);
        zxing = new BrowserMultiFormatReader(hints) as unknown as typeof zxing;
        bcr = BrowserCodeReader as unknown as typeof bcr;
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
            const w = v.videoWidth;
            const h = v.videoHeight;
            const cw = Math.round(w * 0.9);
            const ch = Math.round(h * 0.5);
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
              try {
                const r = zxing.decodeFromCanvas(canvas);
                hit = { code: r.getText(), format: zxFormats[r.getBarcodeFormat()] ?? null };
              } catch {
                /* NotFoundException: no code horizontal */
              }
              if (!hit && bcr) {
                // Try rotated 90 degrees for vertical barcodes on bottles and cans
                try {
                  const bmp = bcr.createBinaryBitmapFromCanvas(canvas);
                  if (bmp.isRotateSupported()) {
                    const rot = bmp.rotateCounterClockwise();
                    const r = zxing.decodeBitmap(rot);
                    hit = { code: r.getText(), format: zxFormats[r.getBarcodeFormat()] ?? null };
                  }
                } catch {
                  /* not found vertical either */
                }
              }
            }
          }
          if (hit && normalizeBarcode(hit.code, hit.format)) {
            stopped = true;
            navigator.vibrate?.(40);
            cb.current(hit);
            return;
          }
        } catch {
          /* transient decode errors are ignored */
        }
      }
      timer = setTimeout(tick, native ? 140 : 200);
    }

    init();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, getVideo]);
}

/** Decode a barcode from an uploaded image or still photo capture. */
export async function decodeBarcodeFromFile(file: File | Blob): Promise<Detected | null> {
  const url = URL.createObjectURL(file);
  try {
    const [{ BrowserMultiFormatReader, BrowserCodeReader }, lib] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
    const hints = new Map();
    hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [lib.BarcodeFormat.EAN_13, lib.BarcodeFormat.EAN_8, lib.BarcodeFormat.UPC_A, lib.BarcodeFormat.UPC_E]);
    hints.set(lib.DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints);
    const fmts: Record<number, string> = {
      [lib.BarcodeFormat.EAN_13]: "EAN_13",
      [lib.BarcodeFormat.EAN_8]: "EAN_8",
      [lib.BarcodeFormat.UPC_A]: "UPC_A",
      [lib.BarcodeFormat.UPC_E]: "UPC_E",
    };

    try {
      const r = await reader.decodeFromImageUrl(url);
      const d = { code: r.getText(), format: fmts[r.getBarcodeFormat()] ?? null };
      if (normalizeBarcode(d.code, d.format)) return d;
    } catch {
      /* continue to rotation fallback */
    }

    // Fallback: rotate 90 degrees for vertical barcodes on curved bottles
    const img = new Image();
    img.src = url;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });
    const c = document.createElement("canvas");
    c.width = img.height;
    c.height = img.width;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      try {
        const bmp = BrowserCodeReader.createBinaryBitmapFromCanvas(c);
        const r = reader.decodeBitmap(bmp);
        const d = { code: r.getText(), format: fmts[r.getBarcodeFormat()] ?? null };
        if (normalizeBarcode(d.code, d.format)) return d;
      } catch {
        /* not found */
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
