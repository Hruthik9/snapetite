import "server-only";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export class ImageError extends Error {
  constructor(message: string, public readonly status = 415) {
    super(message);
    this.name = "ImageError";
  }
}

/** Sniff magic bytes; never trust the client-declared content type. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return "image/heic";
  }
  return null;
}

export interface PreparedImage {
  /** JPEG for storage/display (EXIF stripped, orientation applied) */
  stored: Buffer;
  /** smaller JPEG for model input */
  model: Buffer;
  width: number;
  height: number;
  mime: "image/jpeg";
}

/**
 * Validate + preprocess: auto-orient, strip metadata (removes GPS), cap resolution,
 * light normalization to improve OCR/recognition on dim phone photos.
 */
export async function prepareImage(file: File | Blob, opts: { forOcr?: boolean } = {}): Promise<PreparedImage> {
  if (file.size === 0) throw new ImageError("Empty image", 400);
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageError("Image is larger than 8 MB", 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime || !ALLOWED.has(mime)) throw new ImageError("Unsupported image type. Use JPEG, PNG, WebP or HEIC.");

  try {
    const base = sharp(buf, { failOn: "error", limitInputPixels: 50_000_000 }).rotate();
    const meta = await base.metadata();
    if ((meta.width ?? 0) < 64 || (meta.height ?? 0) < 64) throw new ImageError("Image is too small to analyze", 400);
    const stored = await base
      .clone()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    let pipeline = base.clone().resize({
      width: opts.forOcr ? 2000 : 1280,
      height: opts.forOcr ? 2000 : 1280,
      fit: "inside",
      withoutEnlargement: true,
    });
    pipeline = opts.forOcr ? pipeline.normalise().sharpen() : pipeline.normalise({ lower: 1, upper: 99 });
    const model = await pipeline.jpeg({ quality: 85 }).toBuffer();
    return { stored: stored.data, model, width: stored.info.width, height: stored.info.height, mime: "image/jpeg" };
  } catch (e) {
    if (e instanceof ImageError) throw e;
    if (mime === "image/heic") {
      throw new ImageError("HEIC images can't be processed here. In iPhone Settings → Camera → Formats choose 'Most Compatible', or use the in-app camera.");
    }
    throw new ImageError("The image could not be read", 400);
  }
}

export type ImageKind = "product" | "label" | "meal" | "recipe" | "other";

/** Store in the private bucket under the user's folder and record a food_images row. */
export async function storeImage(
  supabase: SupabaseClient,
  userId: string,
  img: PreparedImage,
  kind: ImageKind,
  productId?: string | null,
): Promise<{ id: string; path: string }> {
  const path = `${userId}/${kind}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.jpg`;
  const up = await supabase.storage.from("food-images").upload(path, img.stored, {
    contentType: img.mime,
    upsert: false,
  });
  if (up.error) throw new Error(`Image upload failed: ${up.error.message}`);
  const { data, error } = await supabase
    .from("food_images")
    .insert({
      user_id: userId,
      product_id: productId ?? null,
      storage_path: path,
      kind,
      mime: img.mime,
      bytes: img.stored.length,
      width: img.width,
      height: img.height,
    })
    .select("id")
    .single();
  if (error) {
    await supabase.storage.from("food-images").remove([path]);
    throw new Error(`Image record failed: ${error.message}`);
  }
  return { id: data.id as string, path };
}

/** Short-lived signed URLs; images are never public. */
export async function signedUrls(supabase: SupabaseClient, paths: (string | null | undefined)[], ttl = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.storage.from("food-images").createSignedUrls(unique, ttl);
  const map = new Map<string, string>();
  for (const d of data ?? []) if (d.signedUrl && d.path) map.set(d.path, d.signedUrl);
  return map;
}
