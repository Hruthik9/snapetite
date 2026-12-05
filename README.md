# Snapetite — AI-first calorie & nutrition tracker (PWA)

Camera-first nutrition tracking that **remembers every product you scan**:

```
OPEN APP → TAP SCAN → SCAN FOOD → SELECT QUANTITY → LOG
OPEN APP → TAKE PHOTO → REVIEW INGREDIENTS → ADJUST QUANTITIES → LOG
```

Next.js 16 (App Router, strict TypeScript) · Tailwind v4 · Supabase (Postgres, Auth, Storage, RLS) · Drizzle schema/migrations · OpenAI **or** Gemini vision behind one provider layer · ZXing / native BarcodeDetector · USDA FoodData Central + Open Food Facts · IndexedDB offline queue · installable on iPhone.

---

## How it works

| Concern | Where | Notes |
|---|---|---|
| **Personal food memory** | `food_products`, `product_barcodes`, `product_nutrition`, `saved_foods` | Barcodes normalized to GTIN-14 and unique per user. Repeat scans hit your library first, so it's instant. Non-barcode products match by order-independent name/brand fingerprint. |
| **Versioning** | `product_nutrition_versions` (trigger, append-only) | Every edit creates a new version. A verified profile can't be overwritten silently: edits must send `expectedVersion`. You can revert to any earlier version. |
| **Historical integrity** | `food_log_nutrition_snapshots` | Each diary entry freezes its nutrients and basis. Editing a product never rewrites past days. "Use current values" recalculates an entry only when you ask. |
| **Calculation engine** | `src/lib/nutrition/engine.ts` | Deterministic TypeScript, never AI. Supports g, kg, mg, oz, lb, ml, l, cup, tbsp, tsp, fl oz, piece, slice, scoop, serving and package. Never converts volume↔mass without a food-specific density or portion. Unknown nutrients stay `null`, never 0. Has calorie-vs-macro QC (Atwater 4/4/9/7 with fiber and label-rounding tolerance). |
| **Source hierarchy** | `src/server/services/nutrition-lookup.ts` | 1) your verified label → 2) manufacturer → 3) USDA → 4) Open Food Facts → 5) other → 6) AI estimate. Records are never merged. Conflicts are shown per 100 g so you can pick one. |
| **AI** | `src/server/ai/*` | Recognition and transcription only. Outputs are strict JSON Schema, validated with Zod. Meal and recipe schemas contain no nutrient fields: each component is matched to a USDA record and computed by the engine. Unmatched items stay unknown until you pick a match. |
| **AI failover** | `src/server/ai/index.ts` | With both keys set, `AI_PROVIDER` is the primary and the other provider is an automatic fallback on quota/auth/5xx/timeout/invalid-output errors (never on refusals). Gemini also retries without the native schema if a model rejects it. |
| **Background jobs** | `src/server/jobs.ts` | Image scans return `202 + scanId`. Work continues after the response (`after()` / Vercel `waitUntil`), the result is persisted in `scan_history`, and the client polls `/api/scans/:id`. |
| **Security** | `supabase/migrations/*_security_functions.sql` | Forced RLS on every private table. Composite `(id, user_id)` foreign keys, so a row can't point at another user's data even outside RLS. Private storage bucket with per-user folders and signed URLs. Per-user rate limiting in Postgres. EXIF/GPS stripped from photos. Images are validated by magic bytes. Recipe URL import is SSRF-guarded. |
| **Offline** | `public/sw.js`, `src/lib/client/{offline-db,sync}.ts` | The service worker keeps the app shell loadable. Every log is written to IndexedDB *first*, then sent. It is idempotent by `clientId` (unique in the DB), so replays never duplicate. Sync runs on online, focus, a 30-second interval and Background Sync where supported. |

### Design
The app uses a monochrome, camera-first look inspired by modern AI calorie apps: zinc neutrals, black pill CTAs, and 24 px rounded cards. Colour is reserved for data: protein is coral `#F0605D`, carbs amber `#F59F2A`, fats blue `#4F86F7`, water sky blue. The system font is SF Pro on iOS. Dark mode is pure black.

Key patterns:
- Week strip: a dashed ring marks a day with nothing logged, a solid ring a logged day.
- Calories-left hero card with a ring, plus three "grams left" macro ring cards.
- "Recently eaten" cards with photos.
- Floating **+** button that opens the add sheet (Scan food, Barcode, Food label, Food database, Saved foods, Quick add, Recipe, Water).
- Full-screen scanner with corner brackets and a mode-tile bar.
- Photo-first meal result: servings stepper, a deterministic **health score** (`src/lib/nutrition/health.ts`), "Fix results" and "Done".
- One-question-per-screen onboarding that ends with a "your plan is ready" screen.
- Weight and BMI cards on Progress.
- **Describe your meal** (`/describe`): type or dictate (Web Speech API) → same AI → USDA → engine pipeline.
- **Fix with AI**: natural-language corrections on a meal result ("2 eggs not 3, no butter"); items you didn't mention keep their match.
- **Portion accuracy test** (Settings → Portion accuracy, or Progress → Portion accuracy): with test mode on, photo meals get a *Portion check*. An on-device depth model (Depth Anything V2 Small via transformers.js, self-hosted under `/public/vendor`) estimates grams in **shadow mode** — it never changes what you log — and you enter scale weights. `/progress/accuracy` scores AI vs depth vs their average on the same foods and gives a verdict after 8 compared foods. Maths: `src/lib/nutrition/portion-volume.ts` (plate/bowl diameter → camera distance → height above plate → volume × density), `portion-accuracy.ts` (scoreboard).
- **Your plan** (`/goals`): maintenance = BMR (Mifflin-St Jeor, or Katch-McArdle with body-fat %) × daily-movement factor (1.2–1.5) + workouts (frequency × length × net METs) — replacing the classic 1.2–1.9 activity multipliers that overestimate for people who train but sit a lot. Or use your wearable's number ("My tracker"), or an adaptive estimate from your own logs + weigh-ins ("From logs", `lib/nutrition/adaptive.ts`). Goal (lose/maintain/gain + rate) gives a suggested target; every target stays editable.
- **Your foods first** (`lib/nutrition/defaults.ts`, `server/services/food-defaults.ts`): meal photos, "describe your meal", "fix with AI" and recipe drafts match each item to *your* saved food before USDA — no brand needed ("pecans" → your Kirkland pecans; "whey protein" → your powder). Rules: an explicit default you set on a food's page ("Use by default for: whey protein") wins; otherwise a saved food whose name contains every word you said and no variant word you didn't ("milk" never picks almond milk); ties go to the most-used. If your food can't express the amount, that item falls back to USDA. Search shows defaults first with a badge.
- **Liquids in g or ml** (`lib/nutrition/density.ts`): foods like milk, juice, oil, yogurt get a typical density when the record has none, so 100 ml ↔ 103 g works (shown in the logging sheet). For drinks and dairy the logging sheet shows ml / cup / fl oz / g / oz pills and a ⇄ button that flips weight ↔ volume and converts the amount (`convertQuantity` in the engine), so the calories don't change. Solids still need a real density.
- **Reminders & push notifications** (`/reminders`, `docs/PUSH.md`): Web Push for Home Screen installs (iOS 16.4+). Reminders like "Creatine · 9:00 · every day" are sent by `/api/push/cron` (called every 5 min by Supabase pg_cron), in each reminder's own time zone, once per day, skipping food reminders already logged. Tapping opens `/quick-log?term=…` with your food (default/library) ready to log; `water` logs a glass. Home Screen "widgets" via iOS Shortcuts using the same links.
- **Fiber tracker** (`/fiber`, Home fiber card): today's fiber vs goal, top fiber sources, a 14-day chart with days-on-goal and streak, goal controls (Off / Auto = 14 g per 1,000 kcal / 25 / 30 / 38 g / custom), high-fiber foods from your own library, and USDA-backed high-fiber ideas. Fiber appears in every macro line, on meal results and in Quick add; items with no fiber data are flagged rather than counted as 0.
- **My usual portions**: when a meal is logged, each item's grams update a running average; next time a "You usually have 220 g · Use" chip appears.
- **Exercise** (`/exercise`): MET × weight × time estimate (or your watch's number), with an opt-in "add burned calories to my budget".

### Screens (all wired to real APIs)
Landing · Sign up · Login · Reset password · Onboarding · Home dashboard (ring, macros, fiber/sugar/sodium, water, meals, quick add, macro coach, insights) · Scanner (Barcode / Product / Label / Meal, torch, camera switch, upload, manual barcode) · Barcode result · Product identification · Nutrition-label confirmation · Product details (+ version history/revert) · Edit product · My Foods · Meal recognition + ingredient editor · Recipe analyzer (photo / URL / text / manual) · Recipe details/edit · Food search (+ quick add) · Diary day / week / month · Progress analytics · Weight & measurements · Goals · Profile · Settings (theme, units, export, delete account, password) · Install guide · Privacy · Offline · Coaching (clients, client day, invites) · Invite accept · Sharing · Inbox.

**Coaching:** invite clients with a link; once they accept you see their logs, set their targets and send notes (push + inbox). Daily motivation push with rotating tips. See [docs/COACHING.md](docs/COACHING.md).

**Philippine foods:** for users in the Philippines (from their phone's time zone), search shows products sold there first, Filipino ingredient words map to USDA records, and AI scans know Filipino dishes and portions. Dishes like adobo or sinigang get a one-tap "Describe with AI" breakdown.

---

## Setup

```bash
npm install
cp .env.example .env.local      # fill in Supabase + one AI key (see below)
```

1. **Create a Supabase project** (Postgres 15+).
2. **Apply migrations.** Either:
   - `npx supabase link --project-ref <ref> && npx supabase db push`, or
   - paste `supabase/migrations/*_init_schema.sql`, then `*_security_functions.sql`, into the SQL editor in order. Replace `--> statement-breakpoint` lines; they're harmless comments.
   
   This creates tables, RLS, triggers, RPCs, the private `food-images` bucket and its policies, and seeds `nutrition_sources`.
3. **Auth settings** (Authentication → URL Configuration): set Site URL to your domain, and add `https://<domain>/auth/callback` to Redirect URLs. Keep email confirmation on. Optionally customize the email templates.
4. **Keys.** You need at least one of `OPENAI_API_KEY` / `GEMINI_API_KEY`. Also get a free `USDA_API_KEY`. `GOOGLE_VISION_API_KEY` is optional; it improves label OCR.
5. `npm run dev` → http://localhost:3000.

Without an AI key everything except photo analysis works: barcode, search, manual and label entry, diary, offline use and analytics. The photo endpoints return a clear 503.

## Scripts

| | |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run check` | typecheck + lint + unit tests |
| `npm test` | Vitest: engine, units, barcodes, goals, OFF/USDA mappers, label drafting, AI schema contracts, conflict detection, offline queue (57 tests) |
| `npm run test:db` | Applies a Supabase auth/storage stub plus all migrations to a scratch Postgres DB, then runs `supabase/tests/*.test.sql`. Covers RLS isolation, idempotent logging, versioning, the conflict guard, revert, copy, search, rate limits and account deletion. Needs `TEST_DATABASE_ADMIN_URL` (default `postgres://postgres:postgres@localhost:5432/postgres`). |
| `npm run test:e2e` | Playwright on an iPhone-14 viewport with a mocked auth server and API fixtures. Covers the dashboard, repeat scan → quantity → log, the needs-label path, the offline queue → sync, version history, scanner camera, diary/progress, the PWA manifest and the auth gate. |
| `npm run db:generate` | Drizzle → SQL migration after editing `src/db/schema.ts` |
| `npm run icons` | Regenerate PWA icons |

More docs: [`docs/API.md`](docs/API.md) · [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) · [`docs/TESTING.md`](docs/TESTING.md) (includes the full acceptance checklist for TEST 1–9 on a real iPhone).

## Project layout

```
src/
  app/(public)/…        landing, auth, install, privacy, offline
  app/(app)/…           authenticated screens (bottom nav / sidebar shell)
  app/api/…             route handlers (auth + validation + rate limits via server/http.ts)
  components/…          ui primitives, scanner, food forms/editors, charts
  lib/nutrition/        engine, units, nutrients, goals (Mifflin-St Jeor), barcode, fingerprint
  lib/client/           api client, IndexedDB, sync, hooks
  server/ai/            provider interface + OpenAI/Gemini adapters + Zod schemas + prompts
  server/lookup/        USDA, Open Food Facts clients
  server/services/      FoodLibrary, NutritionLookup, Diary, Scans (recognition/label/meal/recipe), Recipes, Analytics, Coach
  db/schema.ts          Drizzle schema (source of truth for tables)
supabase/migrations/    generated schema + hand-written security/RPC migration
supabase/tests/         SQL integration tests + local Supabase stub
public/sw.js            service worker
```

## Known limits (by design / platform)

- Photo portion sizes are **estimates**. The UI says so, shows a range per item, and asks for a reference object or correction when confidence is low.
- iOS PWAs have no Background Sync. The app syncs on launch, on focus and when back online instead.
- Apple Health can't be read from a web app. Workouts are logged manually on `/exercise`. Burned calories are added to the budget only if you turn that on.
- HEIC uploads depend on the server's `sharp`/libheif build. iOS Safari usually converts to JPEG on upload, and the in-app camera always sends JPEG.
