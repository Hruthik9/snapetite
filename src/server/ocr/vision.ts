import "server-only";
import { env } from "../env";
import { log } from "../log";

export interface OcrResult {
  text: string;
  provider: "google_vision";
}

/**
 * Google Cloud Vision DOCUMENT_TEXT_DETECTION. Optional supporting signal:
 * returns null when not configured or on failure, and the label service falls back
 * to the vision model reading the image directly (reported to the client as ocr_used=false).
 */
export async function ocrImage(jpeg: Buffer): Promise<OcrResult | null> {
  const key = env().GOOGLE_VISION_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requests: [
          {
            image: { content: jpeg.toString("base64") },
            features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
            imageContext: { languageHints: ["en"] },
          },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      log("warn", "ocr_http_error", { status: res.status });
      return null;
    }
    const json = (await res.json()) as { responses?: { fullTextAnnotation?: { text?: string }; error?: { message: string } }[] };
    const r = json.responses?.[0];
    if (r?.error) {
      log("warn", "ocr_api_error", { message: r.error.message });
      return null;
    }
    const text = r?.fullTextAnnotation?.text?.trim();
    return text ? { text: text.slice(0, 8000), provider: "google_vision" } : null;
  } catch (e) {
    log("warn", "ocr_failed", { err: e });
    return null;
  }
}
