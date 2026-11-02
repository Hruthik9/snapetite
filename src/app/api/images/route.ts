import { z } from "zod";
import { ApiError, LIMITS, route } from "@/server/http";
import { readForm } from "@/server/form";
import { prepareImage, signedUrls, storeImage } from "@/server/images";

/** POST /api/images (multipart: image, kind) — upload a product photo to the private bucket. */
export const POST = route(
  async ({ req, supabase, user }) => {
    const { files, text } = await readForm(req);
    if (!files[0]) throw new ApiError(400, "missing_image", "Attach an image");
    const kind = z.enum(["product", "label", "meal", "recipe", "other"]).parse(text("kind") ?? "product");
    const img = await prepareImage(files[0]);
    const stored = await storeImage(supabase, user.id, img, kind);
    const urls = await signedUrls(supabase, [stored.path]);
    return { imageId: stored.id, url: urls.get(stored.path) ?? null };
  },
  { limits: [LIMITS.write], status: 201 },
);
