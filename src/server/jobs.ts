import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { completeScan, createScan, type ScanMode } from "./services/scans";
import { log } from "./log";
import { AIError } from "./ai/provider";
import { ApiError } from "./http";

interface JobOutcome {
  result: unknown;
  meta?: { provider?: string; model?: string; latencyMs?: number };
  matchedProductId?: string | null;
}

/**
 * Background processing for expensive AI work: the request returns 202 with a scan id
 * immediately; the work continues after the response (Vercel waitUntil) and its outcome
 * is persisted in scan_history, which the client polls (GET /api/scans/:id).
 */
export async function startJob(
  supabase: SupabaseClient,
  mode: ScanMode,
  fields: { imageId?: string | null },
  work: (scanId: string) => Promise<JobOutcome>,
) {
  const scanId = await createScan(supabase, mode, fields);
  after(async () => {
    try {
      const out = await work(scanId);
      await completeScan(supabase, scanId, { result: out.result, matchedProductId: out.matchedProductId ?? null, ...out.meta });
    } catch (e) {
      const message =
        e instanceof AIError || e instanceof ApiError
          ? e.message
          : "Analysis failed. Please try again or enter the details manually.";
      log("error", "scan_job_failed", { scanId, mode, err: e });
      await completeScan(supabase, scanId, { error: message });
    }
  });
  return { scanId, status: "processing" as const };
}
