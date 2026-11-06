import { z } from "zod";
import { ApiError, LIMITS, dbError, route } from "@/server/http";
import { signedUrls } from "@/server/images";

/** GET /api/scans/:id — poll a background scan job. */
export const GET = route<{ id: string }>(
  async ({ supabase, params }) => {
    const id = z.string().uuid().parse(params.id);
    const { data, error } = await supabase
      .from("scan_history")
      .select("id, mode, status, result, error, provider, model, latency_ms, created_at, completed_at, image_id")
      .eq("id", id)
      .maybeSingle();
    if (error) dbError(error);
    if (!data) throw new ApiError(404, "not_found", "Scan not found");
    let path: string | null = null;
    if (data.image_id) {
      const { data: img } = await supabase.from("food_images").select("storage_path").eq("id", data.image_id).maybeSingle();
      path = img?.storage_path ?? null;
    }
    const urls = path ? await signedUrls(supabase, [path]) : new Map();
    // stale job guard: a job that never completed (instance killed) is reported as failed
    const stale = data.status === "processing" && Date.now() - new Date(data.created_at as string).getTime() > 120_000;
    return {
      id: data.id,
      mode: data.mode,
      status: stale ? "failed" : data.status,
      error: stale ? "Analysis timed out. Please try again." : data.error,
      result: data.result,
      provider: data.provider,
      model: data.model,
      latencyMs: data.latency_ms,
      imageId: data.image_id,
      imageUrl: path ? urls.get(path) ?? null : null,
    };
  },
  { limits: [LIMITS.read] },
);
