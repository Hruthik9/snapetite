import { LIMITS, route } from "@/server/http";
import { allDefaults } from "@/server/services/food-defaults";

/** GET /api/food-defaults — { [productId]: termKeys[] } for badges in lists. */
export const GET = route(async ({ supabase }) => allDefaults(supabase), { limits: [LIMITS.read] });
