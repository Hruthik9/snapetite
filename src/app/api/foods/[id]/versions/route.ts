import { z } from "zod";
import { LIMITS, route } from "@/server/http";
import { listVersions } from "@/server/services/food-library";

export const GET = route<{ id: string }>(
  async ({ supabase, params }) => listVersions(supabase, z.string().uuid().parse(params.id)),
  { limits: [LIMITS.read] },
);
