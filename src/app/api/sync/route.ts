import { z } from "zod";
import { LIMITS, parseJson, route, ApiError } from "@/server/http";
import { logFood } from "@/server/services/diary";
import { isoDate, logInput } from "@/lib/validation";

const op = z.discriminatedUnion("type", [
  z.object({ type: z.literal("log"), payload: logInput }),
  z.object({
    type: z.literal("water"),
    payload: z.object({ clientId: z.string().uuid(), date: isoDate, amountMl: z.number().positive().max(10000) }),
  }),
]);
const body = z.object({ ops: z.array(op).min(1).max(50) });

/**
 * POST /api/sync — SyncService: replays queued offline operations. Each op is idempotent by clientId,
 * so a retry after a partial failure never creates duplicates. Returns per-op status.
 */
export const POST = route(
  async ({ req, supabase }) => {
    const { ops } = await parseJson(req, body);
    const results: { clientId: string; ok: boolean; duplicate?: boolean; id?: string; error?: string; retryable?: boolean }[] = [];
    for (const o of ops) {
      try {
        if (o.type === "log") {
          const r = await logFood(supabase, o.payload);
          results.push({ clientId: o.payload.clientId, ok: true, id: r.id, duplicate: r.duplicate });
        } else {
          const { error } = await supabase
            .from("water_logs")
            .upsert(
              { client_id: o.payload.clientId, log_date: o.payload.date, amount_ml: o.payload.amountMl },
              { onConflict: "user_id,client_id", ignoreDuplicates: true },
            );
          if (error) throw new ApiError(500, "db_error", error.message);
          results.push({ clientId: o.payload.clientId, ok: true });
        }
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 500;
        results.push({
          clientId: o.payload.clientId,
          ok: false,
          error: e instanceof Error ? e.message : "failed",
          retryable: status >= 500 || status === 429,
        });
      }
    }
    return { results };
  },
  { limits: [LIMITS.write] },
);
