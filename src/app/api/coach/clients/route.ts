import { LIMITS, route } from "@/server/http";
import { clientToday, coachDataClient, myClients, requireCoach } from "@/server/services/coaching";
import { ApiError } from "@/server/http";

/** GET /api/coach/clients — everyone I coach, with today's numbers (in each client's timezone). */
export const GET = route(
  async ({ supabase, user }) => {
    await requireCoach(supabase, user);
    let clients;
    try {
      clients = await myClients(supabase);
    } catch (e) {
      if (e instanceof ApiError && e.code === "coaching_unavailable") return { available: false, clients: [] };
      throw e;
    }
    if (!clients.length) return { available: true, clients: [] };
    const admin = coachDataClient();
    const rows = [];
    // small batches keep this well inside the function time limit for a few dozen clients
    for (let i = 0; i < clients.length; i += 8) {
      rows.push(...(await Promise.all(clients.slice(i, i + 8).map((c) => clientToday(admin, c)))));
    }
    return { available: true, clients: rows };
  },
  { limits: [LIMITS.read] },
);
