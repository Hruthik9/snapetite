# Testing

## Automated
```bash
npm run check        # tsc + eslint + 57 unit tests
npm run test:db      # migrations + RLS/RPC integration tests on Postgres 15+
npm run build && npm run test:e2e   # Playwright UI smoke (iPhone viewport, mocked auth + API fixtures)
```
`test:e2e` starts `e2e/mock-supabase.mjs` (auth only) and `next start` on port 3100. Build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` first.

What the automated suites prove:

| Acceptance test | Covered by |
|---|---|
| 1. First-time scan → label → save | needs-label path (e2e); label → draft conversion, energy QC, per-100 gap filling (unit); `save_product` + library (db) |
| 2. Repeat scan → quantity → correct macros → log | e2e: 85 g of a 170 g/130 kcal product = 65 kcal, P 8.5, and the posted `ref`/`quantity`/`unit`; engine unit tests; `findByBarcode` path |
| 3. Edit product, history preserved | db: `version_conflict` guard, v2 written, old snapshot unchanged, revert → v3; e2e: history UI |
| 4. Meal scanning | unit: meal schema has no nutrient fields, sanitization, USDA portion mapping; ingredient math via the engine |
| 5. Recipe analysis | unit: JSON-LD/HTML extraction, recipe totals, per serving, logging ½ serving or by cooked grams |
| 6. Daily tracking | db: log/copy/daily view; e2e: dashboard totals from entries, diary edit sheet |
| 7. Offline | unit + e2e: queued on device, previewed, synced once with the same `clientId`; db: server de-dup |
| 8. iPhone install | e2e: manifest, icons, apple meta, viewport-fit, `sw.js`. **Real device: manual, below.** |
| 9. Security | db: a second user can't read, update, delete, attach to, revert, search or view another user's rows or storage objects; account deletion cascades |

## Manual acceptance on a real iPhone (run against your deployed URL)
Use a real Supabase project and an AI key.

1. **Install.** In Safari, open the URL → Share → Add to Home Screen. Launch it: no Safari chrome, and the status bar blends in.
2. **TEST 1.** Scan → Barcode on a product not in Open Food Facts (or type an unknown code) → "Scan the label once" → photograph the label.
   - Check that warnings and highlights appear. Fix a value and confirm.
   - The product should appear in My Foods with a "Verified label" badge.
3. **TEST 2.** Scan the same barcode again. The quantity sheet should open immediately. Choose 85 g and log. The diary values should be proportional.
4. **TEST 3.** Open the product → Edit → change protein → Save (creates v2).
   - Scan again: the new values are used.
   - Yesterday's or earlier entries are unchanged.
   - History → Restore v1 works.
5. **TEST 4.** Snap a plate.
   - Components should be listed with grams and ranges.
   - Change a quantity: totals update.
   - Add olive oil, then Save, then Log meal.
6. **TEST 5.** Recipes → New → paste a recipe URL. Review the matches, set 4 servings, save, then log ½ serving.
7. **TEST 6.** Log breakfast, lunch, dinner and a snack. Edit one, delete one, then check that the dashboard ring and macros update.
8. **TEST 7.** Turn on Airplane mode and open the installed app.
   - Search → log a saved food. You should see "Saved offline" and a pending badge.
   - Turn Airplane mode off and bring the app to the foreground. You should see "Synced 1 offline entry", with exactly one diary row.
9. **TEST 8.** In standalone mode, the camera prompt appears only when you open Scan.
   - Deny, then re-allow it via Settings: the camera screen should show guidance.
   - Lock and unlock the phone while scanning: the stream should recover.
10. **TEST 9.** With two accounts, copy a product id from account A into `/foods/<id>` while signed in as B. You should get a 404.
