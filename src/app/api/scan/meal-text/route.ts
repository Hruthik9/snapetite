import { z } from "zod";
import { LIMITS, parseJson, route } from "@/server/http";
import { startJob } from "@/server/jobs";
import { analyzeMealText } from "@/server/services/scans";
import { getAIProvider } from "@/server/ai";

export const maxDuration = 60;

const input = z.object({ description: z.string().trim().min(2, "Describe what you ate").max(1000) });

/** POST /api/scan/meal-text { description } — log a meal from typed/dictated text (202 + scanId). */
export const POST = route(
  async ({ req, supabase }) => {
    getAIProvider();
    const { description } = await parseJson(req, input);
    return startJob(supabase, "meal", {}, async (scanId) => {
      const r = await analyzeMealText(supabase, description, scanId);
      return { result: r.result, meta: r.meta };
    });
  },
  { limits: [LIMITS.ai, LIMITS.aiDaily], status: 202 },
);
