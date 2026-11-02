import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import type { EmailOtpType } from "@supabase/supabase-js";

/** Handles email confirmation / password recovery / OAuth code exchange links. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const nextRaw = url.searchParams.get("next") ?? "/home";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/home";
  const supabase = await supabaseServer();
  let error: string | null = null;
  if (code) {
    const r = await supabase.auth.exchangeCodeForSession(code);
    error = r.error?.message ?? null;
  } else if (tokenHash && type) {
    const r = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    error = r.error?.message ?? null;
  } else error = "Invalid link";
  const dest = url.clone();
  dest.search = "";
  if (error) {
    dest.pathname = "/login";
    dest.searchParams.set("error", "The link is invalid or has expired.");
  } else dest.pathname = type === "recovery" ? "/reset-password" : next;
  return NextResponse.redirect(dest);
}
