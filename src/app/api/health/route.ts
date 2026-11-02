import { NextResponse } from "next/server";

/** GET /api/health — liveness + which integrations are configured (booleans only, no secrets). */
export function GET() {
  const e = process.env;
  return NextResponse.json({
    ok: true,
    supabase: Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    ai: { provider: e.AI_PROVIDER ?? "openai", openai: Boolean(e.OPENAI_API_KEY), gemini: Boolean(e.GEMINI_API_KEY) },
    ocr: Boolean(e.GOOGLE_VISION_API_KEY),
    usda: e.USDA_API_KEY ? "key" : "DEMO_KEY",
  }, { headers: { "Cache-Control": "no-store" } });
}
