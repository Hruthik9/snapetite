import { LIMITS, parseJson, route } from "@/server/http";
import { logFood } from "@/server/services/diary";
import { logInput } from "@/lib/validation";

/**
 * POST /api/diary/log — idempotent on clientId (safe to retry / replay from the offline queue).
 * The server resolves the food reference and computes the snapshot; client numbers are never trusted.
 */
export const POST = route(async ({ req, supabase }) => logFood(supabase, await parseJson(req, logInput)), {
  limits: [LIMITS.write],
  status: 201,
});
