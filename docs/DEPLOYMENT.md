# Deployment (Vercel + Supabase)

1. **Supabase.** Create the project and apply the migrations (see README → Setup). In Authentication → URL Configuration:
   - Site URL = `https://your-domain`
   - Redirect URLs include `https://your-domain/auth/callback`

   Then confirm the `food-images` bucket exists and is **private**.
2. **GitHub.** Push the repo.
3. **Vercel.** Import the repo; the framework preset is Next.js. Add every variable from `.env.example` under Production and Preview. `NEXT_PUBLIC_*` values are baked in at build time, so redeploy after changing them.
4. **Function duration.** The scan routes export `maxDuration = 60`. Hobby plans cap this lower; use Pro for reliable meal and recipe analysis.
5. **Domain + HTTPS.** Required for the camera and the service worker. Vercel provides both.
6. **Smoke check.** `GET https://your-domain/api/health` should show `supabase: true` and at least one AI provider set to `true`.
7. **Monitoring.** Logs are structured JSON on stdout (Vercel → Logs). Set `SENTRY_DSN` to forward 5xx errors.

**Updating the schema.** Edit `src/db/schema.ts`, run `npm run db:generate`, write any RLS or RPC changes in a new SQL migration, run `npm run test:db`, then `supabase db push`.

**Service worker updates.** Bump `VERSION` in `public/sw.js` when you change caching rules. Clients see a "new version available" toast.
