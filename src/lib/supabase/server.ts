import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";

/** Server client bound to the caller's session. RLS applies to every query. */
export async function supabaseServer(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a Server Component: proxy.ts refreshes the session instead
        }
      },
    },
  });
}

export class AuthError extends Error {
  status = 401;
  constructor(message = "Not signed in") {
    super(message);
    this.name = "AuthError";
  }
}

/** Verified user (getUser hits the Auth server, so a forged cookie cannot pass). */
export async function requireUser(): Promise<{ supabase: SupabaseClient; user: User }> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new AuthError();
  return { supabase, user: data.user };
}
