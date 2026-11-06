"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, CheckCircle2, AlertTriangle, ArrowRight, X } from "lucide-react";
import { api } from "@/lib/client/api";

const STORAGE_KEY = "snapetite_active_scan";

interface StoredScan {
  id: string;
  mode: string;
  createdAt: number;
  name?: string;
}

export function saveActiveScan(id: string, mode: string, name?: string) {
  try {
    const data: StoredScan = { id, mode, createdAt: Date.now(), name };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    window.dispatchEvent(new Event("snapetite_active_scan_updated"));
  } catch {
    /* storage unavailable */
  }
}

export function clearActiveScan(id?: string) {
  try {
    if (id) {
      const cur = getActiveScan();
      if (cur && cur.id !== id) return;
    }
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event("snapetite_active_scan_updated"));
  } catch {
    /* storage unavailable */
  }
}

export function getActiveScan(): StoredScan | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredScan;
    // Expire scans older than 2 hours
    if (Date.now() - parsed.createdAt > 2 * 3600 * 1000) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function subscribeActiveScan(callback: () => void) {
  window.addEventListener("snapetite_active_scan_updated", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("snapetite_active_scan_updated", callback);
    window.removeEventListener("storage", callback);
  };
}

let cachedRaw: string | null = null;
let cachedParsed: StoredScan | null = null;

function getActiveScanSnapshot(): StoredScan | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    cachedParsed = getActiveScan();
    return cachedParsed;
  } catch {
    return null;
  }
}

interface ScanData {
  id: string;
  mode: string;
  status: "pending" | "processing" | "completed" | "failed";
  result?: Record<string, unknown> | null;
  error?: string | null;
}

export function ActiveScanBanner({ className }: { className?: string }) {
  const active = useSyncExternalStore(subscribeActiveScan, getActiveScanSnapshot, () => null);

  const scanQuery = useQuery({
    queryKey: ["active-scan-job", active?.id],
    queryFn: () => api<ScanData>(`/api/scans/${active!.id}`),
    enabled: Boolean(active?.id),
    refetchInterval: (q) => (q.state.data?.status === "completed" || q.state.data?.status === "failed" ? false : 2000),
  });

  if (!active) return null;

  const data = scanQuery.data;
  const isPending = !data || data.status === "pending" || data.status === "processing";
  const isCompleted = data?.status === "completed";
  const isFailed = data?.status === "failed";

  const modeLabel = active.mode === "label" ? "Nutrition Label" : active.mode === "meal" ? "Meal" : active.mode === "recipe" ? "Recipe" : "Food scan";

  // Extract a readable title if completed
  let completedTitle = active.name || `${modeLabel} ready`;
  if (isCompleted && data?.result) {
    const res = data.result as {
      identification?: { product_name?: string };
      draft?: { name?: string };
      meal?: { name?: string };
    };
    const title = res.draft?.name || res.identification?.product_name || res.meal?.name;
    if (title) completedTitle = title;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        className={className}
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-accent/25 bg-accent/10 px-4 py-3 backdrop-blur">
          <Link href={`/scan/job/${active.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            {isPending && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent" />}
            {isCompleted && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />}
            {isFailed && <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />}

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {isPending && `Analyzing ${modeLabel}…`}
                {isCompleted && completedTitle}
                {isFailed && `Scan didn't finish`}
              </p>
              <p className="truncate text-xs text-fg-muted">
                {isPending && "Tap to view live progress"}
                {isCompleted && "Tap to review & log"}
                {isFailed && (data?.error ? data.error.slice(0, 45) : "Tap to retry")}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-fg-muted" />
          </Link>

          {(isCompleted || isFailed) && (
            <button
              onClick={() => clearActiveScan(active.id)}
              aria-label="Dismiss scan notification"
              className="grid h-7 w-7 place-items-center rounded-full text-fg-muted hover:bg-black/10 active:scale-95"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

