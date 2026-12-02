# Coaching & sharing

Let a coach (you) see a client's logs, set their targets and send them notes.

## Flow

1. Coach: **Profile → Coaching · my clients → Invite**. Optional label ("Priya"), then **Share invite** (WhatsApp, text, email…).
   Links work once and expire after 14 days.
2. Client (signed in, or signs up first): opens the link → sees exactly what the coach will get → **Accept** or **Decline**.
3. Coach's **Clients** page lists everyone who accepted with today's calories/protein vs target (in each client's own time zone).
   Tap a client for their day (meals, photos, macros, fiber, water, workouts), day-by-day navigation and a 7-day trend.
4. **Set targets** writes the client's calorie/macro targets from today; the client gets a note + push notification describing the change.
5. **Send note** → in-app inbox + push notification. Unread notes also show as a banner on the client's Home.
6. Client: **Profile → Sharing** shows every coach, a switch for "can change my targets", and **Stop sharing** (instant).
   Coaches can also remove a client.

Coaches can never log food, edit entries or see anything of an unlinked user.

## Who gets Coaching tools

- **Invite / manage clients (`/coach`)** is enabled automatically for `hruthik.mani23@gmail.com`.
- New users are asked **"Are you a coach?"** during onboarding (`/onboarding`). Only users who answer **Yes** (or turn on **Coach mode** later in **Settings → Account**) see **Coaching · my clients** in their Profile and can create invites.
- Non-coaches can still receive invite links, manage sharing (`/sharing`), and read coach notes (`/inbox`).

## Setup (one time)

- Run `supabase/migrations/20261202172701_coach_sharing.sql` and `supabase/migrations/20261202181500_coach_role.sql` in the Supabase SQL editor (safe to re-run).
- `SUPABASE_SERVICE_ROLE_KEY` must be set in Vercel (same key as push notifications).
- Push notifications for notes/targets use the existing VAPID setup (docs/PUSH.md). Without it, notes still appear in the inbox.

## Security model

- New tables: `coach_invites` (coach-only RLS), `coach_links` (visible/deletable by the two people in it, **no insert policy**),
  `coach_messages` (coach inserts only for currently linked clients; client marks read via RPC).
- `accept_coach_invite(code)` (SECURITY DEFINER) is the only way a link is created: one-time, unexpired, not your own invite.
- Existing tables keep owner-only RLS — no coach policies were added. A coach request first proves the link with the coach's own
  RLS client, then reads that one client with the service-role client, and **every** such query filters `user_id = client`
  (`scoped()` in `server/services/diary.ts`; pinned by `src/server/coaching.test.ts`).
- SQL tests: `supabase/tests/50_coach.test.sql`.

## Daily motivation push

A reminder of kind `daily_tip` (08:30 local by default) sends a rotating tip: motivation, sugar-craving tactics, workout nudges,
food facts (`src/lib/tips.ts`). It's created automatically when someone turns on notifications (and by the migration for everyone
who already has), and can be retimed or switched off in **Reminders**. Facts are general, well-established nutrition info — not medical advice.

## API

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/api/coach/invites` | list open invites / create `{ label? }` → `{ url, code, expiresAt }` |
| DELETE | `/api/coach/invites/:id` | cancel an unused invite |
| GET | `/api/coach/clients` | clients + today's summary |
| GET | `/api/coach/clients/:clientId?date=` | client's day + 7-day trend |
| DELETE | `/api/coach/clients/:clientId` | stop coaching |
| POST | `/api/coach/clients/:clientId/goals` | same body as `POST /api/goals`; notifies the client |
| GET/POST | `/api/coach/clients/:clientId/messages` | notes sent / send `{ body }` (push) |
| GET/POST | `/api/invites/:code` | preview `{ status, coachName }` / accept |
| GET/PATCH/DELETE | `/api/sharing` | my coaches / `{ coachId, canEditGoals }` / `?coachId=` |
| GET/POST | `/api/inbox` | my notes (+ unread) / mark all read |

`POST /api/reminders` accepts `kind: "daily_tip"` (one per user).
