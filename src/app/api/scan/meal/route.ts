import { LIMITS, route, ApiError } from "@/server/http";
import { readForm } from "@/server/form";
import { prepareImage, storeImage } from "@/server/images";
import { startJob } from "@/server/jobs";
import { analyzeMeal } from "@/server/services/scans";
import { getAIProvider } from "@/server/ai";

export const maxDuration = 60;

/** POST /api/scan/meal (multipart: image, hint?) — decompose a plate into components, match to USDA, compute. */
export const POST = route(
  async ({ req, supabase, user }) => {
    getAIProvider();
    const { files, text } = await readForm(req);
    if (!files[0]) throw new ApiError(400, "missing_image", "Attach a photo of the meal");
    const img = await prepareImage(files[0]);
    const stored = await storeImage(supabase, user.id, img, "meal");
    const hint = text("hint");
    const job = await startJob(supabase, "meal", { imageId: stored.id }, async (scanId) => {
      const r = await analyzeMeal(supabase, img, stored.id, scanId, hint);
      return { result: r.result, meta: r.meta };
    });
    return { ...job, imageId: stored.id };
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily], status: 202 },
);
