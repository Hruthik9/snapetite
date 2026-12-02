# Push notifications & reminders — one-time setup

Everything here is free (Supabase pg_cron + pg_net, Vercel Hobby, Apple/Google push services).
Never paste the private values below into chat, git, or client code.

## 1. Generate keys (on your Mac)

```bash
npx web-push generate-vapid-keys      # prints a Public Key and a Private Key
openssl rand -hex 32                  # prints a random CRON_SECRET
```

## 2. Vercel → Project → Settings → Environment Variables (Production)

| Name | Value |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | the **Public Key** from step 1 |
| `VAPID_PRIVATE_KEY` | the **Private Key** from step 1 |
| `CRON_SECRET` | the random hex from step 1 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys → `service_role` (secret) — used by `/api/push/cron` and coach views (see COACHING.md) |
| `VAPID_SUBJECT` *(optional)* | `mailto:you@yourdomain` — defaults to your production URL |

Redeploy after adding them (env changes apply on the next build).

## 3. Supabase → SQL Editor

a) Tables — run `supabase/migrations/20261111061623_push_reminders.sql` (safe to re-run).

b) Turn on the scheduler: Database → Extensions → enable **pg_cron** and **pg_net**, then run
(replace the two placeholders; this stays inside your database):

```sql
select cron.schedule(
  'snapetite-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := 'https://YOUR-APP.vercel.app/api/push/cron',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET', 'Content-Type', 'application/json'),
    body    := '{}'::jsonb
  );
  $$
);
```

Check it: `select * from cron.job_run_details order by start_time desc limit 5;`
To change the secret later: `select cron.unschedule('snapetite-reminders');` and schedule again.

## 4. iPhone

1. Open the app **from the Home Screen icon** (iOS only allows notifications for Home Screen web apps, iOS 16.4+).
2. Profile → Reminders & notifications → **Enable** → Allow.
3. **Send a test notification**.
4. Add reminders (e.g. Creatine 9:00 AM). Tapping one opens `/quick-log?term=creatine` with your food ready to log.

## How it works

`pg_cron` calls `POST /api/push/cron` every 5 minutes with `Authorization: Bearer CRON_SECRET`.
The route loads enabled reminders with the service-role key, keeps those due in each reminder's
own time zone (`lib/reminders.ts`, catch-up window 60 min, once per local day), claims each one by
setting `last_sent_on` (no double sends), skips food reminders already logged that day, and sends
Web Push via `web-push`. Expired devices (404/410) are removed.

## Widgets

iOS Home Screen widgets require a native app. Use the Shortcuts app instead: New Shortcut →
*Open URLs* → paste a link from the Reminders screen (e.g. `/quick-log?term=creatine`) → add the
Shortcuts widget. Links open in Safari, so sign in there once. Android also gets launcher shortcuts
from the web manifest (long-press the icon).
