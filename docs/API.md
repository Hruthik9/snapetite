# API reference

All endpoints require a Supabase session cookie. They return JSON, or `{ error: { code, message, details? } }` with a fitting HTTP status. Each response carries an `X-Request-Id` header for log correlation. Bodies are validated with Zod (`src/lib/validation.ts`). Rate limits are per user and enforced in Postgres:

| Bucket | Limit | Applies to |
|---|---|---|
| ai | 40/hour, plus 200/day | product, label, meal and recipe analysis |
| lookup | 120/min | barcode, search, item resolution |
| write | 240/min | |
| read | 600/min | |
| export | 10/hour | |

Common error codes:

| Code | Status | Meaning |
|---|---|---|
| `validation_error` | 400 | Request body or query failed validation |
| `unauthorized` | 401 | No valid session |
| `version_conflict` | 409 | Product was edited elsewhere; reload first |
| `barcode_in_use` | 409 | Barcode already linked to another of your products |
| `needs_density` / `needs_portion` / `needs_serving_weight` / `needs_package` | 422 | Unit conversion isn't possible without more data |
| `rate_limited` | 429 | Limit reached |
| `ai_unavailable` | 503 | No AI key configured |
| `ai_timeout` | 504 | AI provider timed out |
| `upstream_error` | 502 | USDA or Open Food Facts failed |

## Scanning
| Method & path | Body | Result |
|---|---|---|
| `POST /api/scan/barcode` | `{ code, format? }` | `BarcodeLookupResult`: `personal` (your saved product) or `candidates[]` ranked by source priority, plus `conflicts[]` and `needsLabel`. |
| `POST /api/scan/product` | multipart `image` | `202 { scanId, imageId }`. The result has the identification, `personal[]` fingerprint matches, `candidates[]` and `needsLabel`. |
| `POST /api/scan/nutrition-label` | multipart `image` | `202 { scanId }`. The result has the `extraction` plus an editable `draft`, `energyCheck` and `warnings`. **Nothing is saved.** |
| `POST /api/scan/meal` | multipart `image`, `hint?` | `202 { scanId }`. The result has `mealId` and `items[]`, each with a USDA match, grams, range, confidence and computed nutrients, plus `totals`. |
| `GET /api/scans/:id` | – | `{ status: processing\|completed\|failed, result, error, imageUrl }` |
| `POST /api/recipes/analyze` | multipart `image[]≤3`, `url?`, `text?` | `202 { scanId }`. The result is a recipe draft with matched ingredients, totals and per-serving values. |

## Foods (personal library)
| Method & path | Notes |
|---|---|
| `GET /api/foods?q=&favorites=1` | My Foods |
| `POST /api/foods` | Create. Body is `productInput`: product fields, `barcodes[]` and `nutrition { servingSize, servingUnit, …, nutrients, sourceCode, verification }`. |
| `GET /api/foods/:id` | Product, current nutrition, barcodes |
| `PATCH /api/foods/:id` | Edit. Creates a new version. Send `expectedVersion`; verified profiles require it. Set `reassignBarcodes` to move a barcode. |
| `DELETE /api/foods/:id` | Deletes the product and its images. Diary snapshots stay. |
| `GET /api/foods/:id/versions` · `POST /api/foods/:id/revert {version}` | Version history and revert |
| `POST /api/foods/:id/favorite {favorite?, saved?}` | Favorite, or remove from library |
| `POST /api/foods/import {ref, saveToLibrary}` | Copy a USDA or Open Food Facts record into My Foods. It is re-fetched server-side. |
| `GET /api/foods/search?q=&external=1&generic=0` | Personal (frequency-ranked) foods, recipes, saved meals, USDA and Open Food Facts |
| `POST /api/items/resolve {items[], estimated}` | Deterministic nutrition for meal or recipe items being edited |

A `FoodRef` is one of `{kind:"product",productId}`, `{kind:"usda",fdcId}`, `{kind:"off",code}`, `{kind:"recipe",recipeId}` or `{kind:"meal",mealId}`. **The client never sends nutrient numbers for logging.** The server resolves the reference and computes the values. The only exceptions are user-entered quick-add values and label values the user confirms.

## Diary
| Method & path | Notes |
|---|---|
| `GET /api/diary?date=` or `?from=&to=` (≤92 days) | Entries with frozen nutrient snapshots |
| `POST /api/diary/log` | `{ clientId, date, mealType, ref \| quickAdd, quantity, unit, note? }`. Idempotent on `clientId`. |
| `PATCH /api/diary/:id` | `{ quantity?, unit?, mealType?, date?, note?, recalculate? }`. Rescales from the frozen basis unless `recalculate` is set. |
| `DELETE /api/diary/:id` | |
| `POST /api/diary/copy` | `{ fromDate, toDate, fromMeal?, toMeal? }` |
| `POST /api/sync` | `{ ops: [{type:"log"\|"water", payload}] }` (≤50). Returns a status per op. |
| `POST /api/water` · `DELETE /api/water?date=` | Water log; DELETE undoes the last entry |
| `GET/POST/DELETE /api/weight` · `GET/POST /api/measurements` · `POST /api/activity` | |

## Meals & recipes
`GET /api/meals` (saved) · `GET/PATCH/DELETE /api/meals/:id` · `GET/POST /api/recipes` · `GET/PATCH/DELETE /api/recipes/:id`. On PATCH and POST, totals are always recomputed from ingredient references.

## Analytics, profile, account
| Method & path | Notes |
|---|---|
| `GET /api/analytics/daily?date=` | Totals, per-meal breakdown, goals, water, activity, macro coach |
| `GET /api/analytics/weekly?end=` · `GET /api/analytics/range?from=&to=` | Daily series, averages, adherence, macro split, weight change, insights |
| `GET/PATCH /api/profile` · `PATCH /api/preferences` | |
| `GET/POST /api/goals` · `POST /api/goals/calculate` | Mifflin-St Jeor preview |
| `POST /api/images` | Upload a product photo to the private bucket |
| `GET /api/account/export?format=json\|csv` · `DELETE /api/account {confirm:"DELETE"}` | |
| `GET /api/health` | No auth. Shows which integrations are configured (booleans only). |


## Added in v1.1

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/scan/meal-text` | `{ description }` | 202 + `scanId`; poll `/api/scans/:id` like a photo meal scan |
| POST | `/api/meals/:id/refine` | `{ correction, name, items[] }` | Synchronous; returns `{ items, clarifyingQuestion, name }` and persists the meal |
| POST | `/api/activity/workout` | `{ date, activity, intensity, durationMin, caloriesBurnedKcal? }` | Estimates kcal from latest weight; 422 `needs_weight` if unknown |
| DELETE | `/api/activity/workout?id=` | | |
| PATCH | `/api/preferences` | `{ addExerciseToBudget }` | `/api/analytics/daily` then returns `targetKcal` including burned calories |

## Added in v1.3 (portion accuracy)

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/meals/:id/portions` | | `{ available, samples[] }` — AI / depth / measured grams per item (`__total__` = whole plate) |
| PUT | `/api/meals/:id/portions` | `{ kind: "depth", items: [{ itemName, depthG, meta }] }` or `{ kind: "actual", items: [{ itemName, actualG }] }` | each kind writes only its own column |
| GET | `/api/portion-accuracy` | | all samples + scoreboard (`verdict`: need_more / depth_better / ai_better / similar) |
| DELETE | `/api/portion-accuracy?mealId=` | | remove one meal from the test |
| PATCH | `/api/meals/:id` | `remember: true` | also folds final grams into "usual portions" |
| PATCH | `/api/preferences` | `{ portionTestMode, plateDiameterCm, bowlDiameterCm }` | |

`GET /api/meals/:id` now also returns `container` (plate/bowl box), per-item `box`/`category` in `scanItems`, and `usual`.

## Added in v1.4 (fiber)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/fiber/suggestions` | your foods with ≥ 2 g fiber per serving, highest first (max 8) |

`/api/analytics/range` day goals now include `fiber`. Fiber goals are set through `POST /api/goals` (`fiberG`, `null` = off).

## Added in v1.6 (your foods first)

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/foods/:id/defaults` | | `{ available, terms[] }` |
| POST | `/api/foods/:id/defaults` | `{ term }` | makes this food the default for `term` (replaces another food's default; returns `replacedName`) |
| DELETE | `/api/foods/:id/defaults?term=` | | |
| GET | `/api/food-defaults` | | `{ [productId]: terms[] }` |

Search candidates carry `defaultFor[]`; meal/recipe items carry `myFood: "default" | "library"` when your own food was used.

## Added in v1.8 (coaching, inbox, daily tips)

See [COACHING.md](COACHING.md) for the coach/client endpoints (`/api/coach/*`, `/api/invites/:code`, `/api/sharing`, `/api/inbox`).
`POST /api/reminders` accepts `kind: "daily_tip"`; reminders now return `kind`.

## Added in v1.9 (Philippine foods)

- `GET /api/foods/search` — for users whose saved time zone is `Asia/Manila`, Open Food Facts results sold in the Philippines come first.
  Filipino ingredient words (kangkong, bangus, ampalaya, malunggay…) also search USDA by their English name (`src/lib/nutrition/filipino.ts`).
- Meal photo/describe/fix, recipe and label AI prompts get Philippine context (dish names, portions, Filipino label words) for those users (`src/lib/nutrition/region.ts`).
