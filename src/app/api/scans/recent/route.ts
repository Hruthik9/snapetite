import { LIMITS, dbError, route } from "@/server/http";

/** GET /api/scans/recent — returns the user's latest 10 scans so they can reopen pending/completed scans. */
export const GET = route(
  async ({ supabase }) => {
    const { data, error } = await supabase
      .from("scan_history")
      .select("id, mode, status, barcode, result, error, created_at, completed_at")
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) dbError(error);
    return data ?? [];
  },
  { limits: [LIMITS.read] },
);

