import { LIMITS, route, ApiError } from "@/server/http";
import { readForm } from "@/server/form";
import { prepareImage, storeImage } from "@/server/images";
import { startJob } from "@/server/jobs";
import { extractLabel } from "@/server/services/scans";
import { userRegion } from "@/server/services/region";
import { getAIProvider } from "@/server/ai";

export const maxDuration = 60;

/** POST /api/scan/nutrition-label (multipart: image) — OCR + AI transcription for user confirmation. Nothing is saved. */
export const POST = route(
  async ({ req, supabase, user }) => {
    getAIProvider();
    const { files } = await readForm(req);
    if (!files[0]) throw new ApiError(400, "missing_image", "Attach a photo of the nutrition facts label");
    const img = await prepareImage(files[0], { forOcr: true });
    const stored = await storeImage(supabase, user.id, img, "label");
    const region = await userRegion(supabase);
    const job = await startJob(supabase, "label", { imageId: stored.id }, async () => {
      const r = await extractLabel(img, region);
      return { result: { ...r.result, imageId: stored.id }, meta: r.meta };
    });
    return { ...job, imageId: stored.id };
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily], status: 202 },
);
