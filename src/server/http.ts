import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { AuthError, requireUser } from "@/lib/supabase/server";
import { AIError } from "./ai/provider";
import { ImageError } from "./images";
import { UpstreamError } from "./lookup/cache";
import { UnitConversionError } from "@/lib/nutrition/engine";
import { log, reportError } from "./log";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

export interface RateLimit {
  bucket: string;
  limit: number;
  windowSeconds: number;
}

export const LIMITS = {
  ai: { bucket: "ai", limit: 40, windowSeconds: 3600 },
  aiDaily: { bucket: "ai_day", limit: 200, windowSeconds: 86400 },
  lookup: { bucket: "lookup", limit: 120, windowSeconds: 60 },
  write: { bucket: "write", limit: 240, windowSeconds: 60 },
  read: { bucket: "read", limit: 600, windowSeconds: 60 },
} satisfies Record<string, RateLimit>;

export interface Ctx<P> {
  req: NextRequest;
  supabase: SupabaseClient;
  user: User;
  params: P;
  requestId: string;
}

/** Map Postgres/RPC errors raised by our functions to HTTP errors. */
export function dbError(e: { message: string; code?: string; details?: string | null } | null, fallback = "Database error"): never {
  if (!e) throw new ApiError(500, "db_error", fallback);
  switch (e.message) {
    case "version_conflict":
      throw new ApiError(409, "version_conflict", "This product changed since you opened it. Reload to see the latest version.", e.details);
    case "barcode_in_use":
      throw new ApiError(409, "barcode_in_use", "This barcode is already linked to another product in your library.", { productId: e.details });
    case "product_not_found":
    case "log_not_found":
    case "version_not_found":
      throw new ApiError(404, e.message, "Not found");
  }
  if (e.code === "23505") throw new ApiError(409, "duplicate", "Already exists");
  if (e.code === "23503") throw new ApiError(400, "invalid_reference", "Referenced item does not exist");
  if (e.code === "42501") throw new ApiError(403, "forbidden", "Not allowed");
  if (e.code === "23514") throw new ApiError(400, "invalid_value", "A value is out of range");
  // keep the PostgREST/Postgres reason in the server logs (Vercel → Logs) — it never reaches the client
  log("error", "db_error", { code: e.code, message: e.message, details: e.details ?? null });
  throw new ApiError(500, "db_error", fallback);
}

export async function rateLimit(supabase: SupabaseClient, rl: RateLimit) {
  const { data, error } = await supabase.rpc("check_rate_limit", {
    p_bucket: rl.bucket,
    p_limit: rl.limit,
    p_window_seconds: rl.windowSeconds,
  });
  if (error) {
    log("warn", "rate_limit_check_failed", { err: error.message });
    return; // fail open on limiter outage; auth + RLS still enforced
  }
  if (data === false) {
    throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment and try again.");
  }
}

export async function parseJson<T>(req: NextRequest, schema: z.ZodType<T>): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 512 * 1024) throw new ApiError(413, "payload_too_large", "Request body too large");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be JSON");
  }
  return schema.parse(body);
}

export function parseQuery<T>(req: NextRequest, schema: z.ZodType<T>): T {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams.entries()));
}

type Handler<P> = (ctx: Ctx<P>) => Promise<unknown>;

/**
 * Wraps a route: authenticates, rate limits, validates, maps errors to a uniform JSON shape,
 * and logs with a request id. Handlers return plain data (→ 200 JSON) or a Response.
 */
export function route<P = Record<string, string>>(
  fn: Handler<P>,
  opts: { limits?: RateLimit[]; status?: number } = {},
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    const requestId = crypto.randomUUID();
    const started = Date.now();
    try {
      const { supabase, user } = await requireUser();
      for (const l of opts.limits ?? []) await rateLimit(supabase, l);
      const params = (await context?.params) ?? ({} as P);
      const result = await fn({ req, supabase, user, params, requestId });
      log("info", "api", { requestId, method: req.method, path: req.nextUrl.pathname, ms: Date.now() - started });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, {
        status: opts.status ?? 200,
        headers: { "Cache-Control": "private, no-store", "X-Request-Id": requestId },
      });
    } catch (e) {
      return errorResponse(e, requestId, req);
    }
  };
}

export function errorResponse(e: unknown, requestId: string, req?: NextRequest) {
  let status = 500;
  let code = "internal_error";
  let message = "Something went wrong. Please try again.";
  let details: unknown;
  if (e instanceof ApiError) ({ status, code, message, details } = e);
  else if (e instanceof AuthError) [status, code, message] = [401, "unauthorized", e.message];
  else if (e instanceof z.ZodError) {
    [status, code, message] = [400, "validation_error", "Invalid request"];
    details = e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  } else if (e instanceof ImageError) [status, code, message] = [e.status, "invalid_image", e.message];
  else if (e instanceof UnitConversionError) [status, code, message, details] = [422, e.code, e.message, { code: e.code }];
  else if (e instanceof AIError) {
    status = e.code === "unavailable" ? 503 : e.code === "timeout" ? 504 : 502;
    code = `ai_${e.code}`;
    message = e.code === "unavailable" ? e.message : e.code === "refused" ? e.message : "The AI service couldn't analyze this image. Try again or enter details manually.";
  } else if (e instanceof UpstreamError) {
    [status, code, message] = [502, "upstream_error", `${e.source === "usda" ? "USDA" : "Open Food Facts"} is unavailable right now.`];
  }
  if (status >= 500) void reportError(e, { requestId, path: req?.nextUrl.pathname });
  else log("warn", "api_error", { requestId, status, code, path: req?.nextUrl.pathname });
  return NextResponse.json({ error: { code, message, details } }, { status, headers: { "X-Request-Id": requestId } });
}
