import { LIMITS, route, ApiError } from "@/server/http";
import { readForm } from "@/server/form";
import { prepareImage, storeImage } from "@/server/images";
import { startJob } from "@/server/jobs";
import { recognizeProduct } from "@/server/services/scans";
import { getAIProvider } from "@/server/ai";

export const maxDuration = 60;

/** POST /api/scan/product (multipart: image) — identify a packaged product without a barcode. Returns 202 + scanId. */
export const POST = route(
  async ({ req, supabase, user }) => {
    getAIProvider(); // fail fast (503) when AI isn't configured
    const { files } = await readForm(req);
    if (!files[0]) throw new ApiError(400, "missing_image", "Attach a photo of the product");
    const img = await prepareImage(files[0]);
    const stored = await storeImage(supabase, user.id, img, "product");
    const job = await startJob(supabase, "product", { imageId: stored.id }, async () => {
      const r = await recognizeProduct(supabase, img);
      return { result: { ...r.result, imageId: stored.id }, meta: r.meta, matchedProductId: r.matchedProductId };
    });
    return { ...job, imageId: stored.id };
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily], status: 202 },
);
