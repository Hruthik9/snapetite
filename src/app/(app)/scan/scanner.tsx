"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { X, Keyboard, ImageUp, Loader2, ChefHat, ScanLine, Barcode, FileText, BookOpen, Package } from "lucide-react";
import { toast } from "sonner";
import { CameraView, type CameraHandle } from "@/components/scan/camera";
import { decodeBarcodeFromFile, useBarcodeScanner } from "@/components/scan/use-barcode";
import { Sheet } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { upload, errorMessage } from "@/lib/client/api";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import { useOnline } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

type Mode = "barcode" | "product" | "label" | "meal";
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "meal", label: "Scan food", hint: "Shoot the whole plate from above, include the plate edge" },
  { id: "barcode", label: "Barcode", hint: "Point at the barcode — it scans automatically" },
  { id: "label", label: "Food label", hint: "Fill the frame with the Nutrition Facts panel" },
  { id: "product", label: "Package", hint: "Photograph the front of the package" },
];
const TILES: { id: Mode | "library"; label: string; icon: typeof ScanLine }[] = [
  { id: "meal", label: "Scan food", icon: ScanLine },
  { id: "barcode", label: "Barcode", icon: Barcode },
  { id: "label", label: "Food label", icon: FileText },
  { id: "library", label: "Library", icon: BookOpen },
];
const ENDPOINT: Record<Exclude<Mode, "barcode">, string> = {
  product: "/api/scan/product",
  label: "/api/scan/nutrition-label",
  meal: "/api/scan/meal",
};

export function Scanner() {
  const router = useRouter();
  const sp = useSearchParams();
  const online = useOnline();
  const initial = (sp.get("mode") as Mode) || "barcode";
  const linkedBarcode = sp.get("barcode");
  const meal = sp.get("meal");
  const date = sp.get("date");
  const [mode, setMode] = useState<Mode>(MODES.some((m) => m.id === initial) ? initial : "barcode");
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");
  const cam = useRef<CameraHandle>(null);
  const getVideo = useCallback(() => cam.current?.video ?? null, []);
  const ctx = new URLSearchParams({
    ...(linkedBarcode ? { barcode: linkedBarcode } : {}),
    ...(meal ? { meal } : {}),
    ...(date ? { date } : {}),
    ...(sp.get("name") ? { name: sp.get("name")! } : {}),
    ...(sp.get("brand") ? { brand: sp.get("brand")! } : {}),
  }).toString();

  const goBarcode = useCallback(
    (c: string, format?: string | null) => {
      router.push(`/scan/barcode/${encodeURIComponent(c)}?${new URLSearchParams({ ...(format ? { format } : {}), ...(meal ? { meal } : {}), ...(date ? { date } : {}) })}`);
    },
    [router, meal, date],
  );

  useBarcodeScanner(getVideo, mode === "barcode" && !busy && !manual, (d) => {
    setBusy(true);
    goBarcode(d.code, d.format);
  });

  async function send(blob: Blob) {
    if (mode === "barcode") return;
    if (!online) {
      toast.error("Photo analysis needs a connection. Your saved foods still work offline from Search.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("image", blob, "capture.jpg");
      const r = await upload<{ scanId: string }>(ENDPOINT[mode], fd);
      router.push(`/scan/job/${r.scanId}?${ctx}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  async function onUpload(file: File) {
    if (mode === "barcode") {
      setBusy(true);
      const d = await decodeBarcodeFromFile(file);
      if (d) return goBarcode(d.code, d.format);
      setBusy(false);
      toast.error("No barcode found in that photo. Try the Product mode instead.");
      return;
    }
    send(file);
  }

  async function shoot() {
    const b = await cam.current?.capture();
    if (b) send(b);
    else toast.error("Camera isn't ready yet");
  }

  const hint = MODES.find((m) => m.id === mode)!.hint;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <CameraView
        ref={cam}
        active={!busy || mode !== "barcode"}
        onUpload={onUpload}
        className="absolute inset-0"
        overlay={
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-24">
            <div
              className={cn(
                "relative transition-all duration-300",
                mode === "barcode" ? "h-36 w-[84%] max-w-md" : mode === "label" ? "h-[56%] w-[78%] max-w-md" : "aspect-[4/5] w-[82%] max-w-md",
              )}
            >
              {["left-0 top-0 border-l-4 border-t-4 rounded-tl-[28px]", "right-0 top-0 border-r-4 border-t-4 rounded-tr-[28px]", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-[28px]", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-[28px]"].map((c) => (
                <span key={c} className={cn("absolute h-12 w-12 border-white", c)} />
              ))}
              {mode === "barcode" && !busy && (
                <div className="absolute inset-x-6 top-3 h-0.5 rounded bg-white shadow-[0_0_14px_white]" style={{ animation: "scanline 1.6s ease-in-out infinite alternate", ["--scan-h" as string]: "120px" }} />
              )}
            </div>
          </div>
        }
      />

      <div className="pt-safe relative z-10 flex items-center justify-between px-4 pt-3">
        <Link href="/home" aria-label="Close scanner" className="grid h-11 w-11 place-items-center rounded-full bg-black/50 backdrop-blur">
          <X className="h-5 w-5" />
        </Link>
        <Link href="/recipes/new" className="flex items-center gap-1.5 rounded-full bg-black/50 px-3.5 py-2 text-sm font-semibold backdrop-blur">
          <ChefHat className="h-4 w-4" /> Recipe
        </Link>
      </div>

      {linkedBarcode && mode === "label" && (
        <div className="relative z-10 mx-auto mt-3 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg">
          Scanning label for barcode {linkedBarcode}
        </div>
      )}

      <div className="relative z-10 mt-auto">
        <AnimatePresence mode="wait">
          <motion.p key={mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto mb-3 w-fit max-w-[85%] rounded-full bg-black/55 px-4 py-1.5 text-center text-[13px] font-medium text-white backdrop-blur">
            {busy ? "Processing…" : hint}
          </motion.p>
        </AnimatePresence>

        <div className="pb-safe bg-gradient-to-t from-black via-black/85 to-transparent px-4 pb-5 pt-8">
          {mode === "barcode" && !busy && (
            <button onClick={() => setMode("product")} className="mx-auto mb-3 flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold backdrop-blur">
              <Package className="h-3.5 w-3.5" /> No barcode? Snap the package
            </button>
          )}
          <div className="mx-auto mb-5 grid max-w-md grid-cols-4 gap-2" role="tablist" aria-label="Scan mode">
            {TILES.map((t) => {
              const on = t.id === mode || (t.id === "meal" && mode === "product");
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={on}
                  aria-label={t.label}
                  onClick={() => (t.id === "library" ? router.push("/search") : !busy && setMode(t.id))}
                  className={cn("tap flex flex-col items-center gap-1.5 rounded-2xl py-2.5 text-[11px] font-semibold", on ? "bg-white text-black" : "bg-white/12 text-white backdrop-blur")}
                >
                  <t.icon className="h-5 w-5" />
                  {t.id === "meal" && mode === "product" ? "Package" : t.label}
                </button>
              );
            })}
          </div>
          <div className="mx-auto flex max-w-sm items-center justify-between">
            <label className="tap grid h-12 w-12 cursor-pointer place-items-center rounded-full bg-white/15 backdrop-blur" aria-label="Upload photo">
              <ImageUp className="h-5 w-5" />
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
            </label>
            {mode === "barcode" ? (
              <div className="grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white/40">
                {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <span className="h-3 w-3 animate-ping rounded-full bg-white" />}
              </div>
            ) : (
              <button onClick={shoot} disabled={busy} aria-label="Capture photo" className="grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white transition active:scale-95 disabled:opacity-60">
                {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <span className="h-[58px] w-[58px] rounded-full bg-white" />}
              </button>
            )}
            <button onClick={() => setManual(true)} aria-label="Type barcode" className="tap grid h-12 w-12 place-items-center rounded-full bg-white/15 backdrop-blur">
              <Keyboard className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      <Sheet open={manual} onOpenChange={setManual} title="Enter barcode" description="Type the digits under the barcode">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalizeBarcode(code)) return toast.error("That barcode isn't valid — check the digits");
            setManual(false);
            goBarcode(code.replace(/\D/g, ""));
          }}
        >
          <Input inputMode="numeric" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 012345678905" className="num text-lg tracking-widest" />
          <Button type="submit" size="lg" className="w-full">Look up</Button>
        </form>
      </Sheet>
    </div>
  );
}
