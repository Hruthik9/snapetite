import { z } from "zod";
import { ApiError, LIMITS, route } from "@/server/http";
import { readForm } from "@/server/form";
import { prepareImage, storeImage, type PreparedImage } from "@/server/images";
import { startJob } from "@/server/jobs";
import { draftRecipe, extractRecipe, fetchRecipePage } from "@/server/services/scans";
import { userRegion } from "@/server/services/region";
import { getAIProvider } from "@/server/ai";

export const maxDuration = 60;

/**
 * POST /api/recipes/analyze (multipart: image[] ≤3, text?, url?)
 * Extracts ingredients (AI), matches each to USDA, computes totals deterministically. Returns 202 + scanId.
 */
export const POST = route(
  async ({ req, supabase, user }) => {
    getAIProvider();
    const { files, text } = await readForm(req, 3);
    const url = text("url");
    const typed = text("text");
    if (!files.length && !url && !typed) throw new ApiError(400, "missing_input", "Add a photo, a recipe URL, or ingredients");
    if (url) z.string().url().parse(url);
    const images: PreparedImage[] = [];
    let imageId: string | null = null;
    for (const f of files) {
      const img = await prepareImage(f, { forOcr: true });
      images.push(img);
      if (!imageId) imageId = (await storeImage(supabase, user.id, img, "recipe")).id;
    }
    const region = await userRegion(supabase);
    const job = await startJob(supabase, "recipe", { imageId }, async () => {
      let content = typed;
      let pageTitle: string | null = null;
      if (url) {
        const page = await fetchRecipePage(url);
        content = [page.text, typed].filter(Boolean).join("\n\n");
        pageTitle = page.title;
      }
      const ex = await extractRecipe({ images, text: content, region });
      if (!ex.data.is_recipe || ex.data.ingredients.length === 0) {
        return { result: { notRecipe: true }, meta: ex };
      }
      const draft = await draftRecipe(supabase, ex.data);
      return {
        result: { ...draft, name: draft.name || pageTitle || "Recipe", sourceUrl: url, imageId },
        meta: { provider: ex.provider, model: ex.model, latencyMs: ex.latencyMs },
      };
    });
    return { ...job, imageId };
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily], status: 202 },
);
