"use client";
import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster, toast } from "sonner";
import { syncNow } from "@/lib/client/sync";
import { ApiClientError } from "@/lib/client/api";

function SyncAgent() {
  const qc = useQueryClient();
  useEffect(() => {
    const run = async () => {
      if (!navigator.onLine) return;
      const r = await syncNow().catch(() => null);
      if (r && r.synced > 0) {
        qc.invalidateQueries({ queryKey: ["diary"] });
        qc.invalidateQueries({ queryKey: ["daily"] });
        toast.success(`Synced ${r.synced} offline ${r.synced === 1 ? "entry" : "entries"}`);
      }
    };
    run();
    const onVis = () => document.visibilityState === "visible" && run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(run, 30_000);
    // Background Sync (where supported) — the SW pings us to flush the queue
    const onMsg = (e: MessageEvent) => e.data?.type === "sync-queue" && run();
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVis);
      navigator.serviceWorker?.removeEventListener("message", onMsg);
      clearInterval(t);
    };
  }, [qc]);
  return null;
}

function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => {
            if (w.state === "installed" && navigator.serviceWorker.controller) {
              toast("A new version is available", { action: { label: "Reload", onClick: () => window.location.reload() }, duration: 15000 });
            }
          });
        });
        // register a one-off background sync when supported (not on iOS — the online/visibility hooks cover it)
        const r = reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } };
        r.sync?.register("sync-queue").catch(() => {});
      })
      .catch(() => {});
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: true,
            retry: (n, e) => !(e instanceof ApiClientError && (e.status === 401 || e.status === 404 || e.status === 403)) && n < 2,
          },
        },
      }),
  );
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={qc}>
        {children}
        <SyncAgent />
        <ServiceWorker />
        <Toaster position="top-center" richColors closeButton toastOptions={{ className: "!rounded-2xl" }} />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
