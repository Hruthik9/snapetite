import { test, expect, type Page, type Route } from "@playwright/test";
import { mkdirSync } from "node:fs";

mkdirSync("e2e/screenshots", { recursive: true });
test.use({ serviceWorkers: "block" });

const n = (p: Record<string, number | null> = {}) => ({
  energy_kcal: null, protein_g: null, carbs_g: null, fat_g: null, sat_fat_g: null, trans_fat_g: null, cholesterol_mg: null,
  sodium_mg: null, fiber_g: null, sugars_g: null, added_sugars_g: null, vitamin_d_mcg: null, calcium_mg: null, iron_mg: null,
  potassium_mg: null, alcohol_g: null, ...p,
});
const today = new Date().toLocaleDateString("en-CA");
const yogurt = {
  key: "p:prod-1", origin: "personal", productId: "11111111-1111-4111-8111-111111111111", version: 2, sourceCode: "user_verified",
  name: "Greek Protein Yogurt", brand: "Acme", imageUrl: null, barcode: "012345678905", verification: "verified", completeness: 0.9,
  basis: { servingSize: 170, servingUnit: "g", servingLabel: "1 container (170 g)", servingSizeG: 170, servingsPerContainer: 1, portions: [], nutrients: n({ energy_kcal: 130, protein_g: 17, carbs_g: 9, fat_g: 3, sodium_mg: 65 }) },
  isSaved: true, isFavorite: true, useCount: 12,
};
const entries = [
  { id: "e1", clientId: "c1", logDate: today, mealType: "breakfast", loggedAt: new Date().toISOString(), productId: yogurt.productId, recipeId: null, mealId: null, displayName: "Greek Protein Yogurt", brand: "Acme", quantity: 170, unit: "g", quantityG: 170, note: null, nutrients: n({ energy_kcal: 130, protein_g: 17, carbs_g: 9, fat_g: 3 }), sourceCode: "user_verified", verification: "verified", nutritionVersion: 2 },
  { id: "e2", clientId: "c2", logDate: today, mealType: "lunch", loggedAt: new Date().toISOString(), productId: null, recipeId: null, mealId: "m1", displayName: "Chicken rice bowl", brand: null, quantity: 1, unit: "serving", quantityG: 415, note: null, nutrients: n({ energy_kcal: 640, protein_g: 52, carbs_g: 68, fat_g: 16, fiber_g: 4, sodium_mg: 820 }), sourceCode: "ai_estimate", verification: "estimated", nutritionVersion: null },
];
const goals = { calorieTargetKcal: 2200, proteinG: 160, carbsG: 220, fatG: 70, fiberG: 31, sugarsG: null, sodiumMg: 2300, method: "calculated", effectiveFrom: today };

async function stubApi(page: Page, opts: { failLog?: () => boolean } = {}) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  await page.route("**/api/**", async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    calls.push({ url: url.pathname + url.search, method: req.method(), body });
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    const p = url.pathname;
    if (p === "/api/profile") return json({ email: "test@example.com", emailVerified: true, profile: { display_name: "Sai", onboarded_at: "2026-01-01", sex: "male", birth_date: "1998-05-01", height_cm: 178, weight_kg: 80, activity_level: "moderate", goal_type: "lose", weekly_rate_kg: -0.5 }, preferences: { unit_system: "metric", water_goal_ml: 2500 }, goals: { calorie_target_kcal: 2200, protein_g: 160, carbs_g: 220, fat_g: 70 } });
    if (p === "/api/analytics/daily") return json({ date: today, goals, totals: n(), byMeal: {}, waterMl: 750, waterGoalMl: 2500, activity: { caloriesBurnedKcal: null, steps: null }, remainingKcal: 1430, coach: { remaining: { kcal: 1430, protein: 91, carbs: 143, fat: 51 }, message: "1430 kcal left, and protein is the gap (91 g to go). Higher-protein picks below.", suggestions: [{ productId: yogurt.productId, name: yogurt.name, brand: "Acme", servingLabel: "1 container (170 g)", kcal: 130, protein: 17, carbs: 9, fat: 3 }] } });
    if (p === "/api/analytics/weekly") return json({ insights: [{ id: "protein_low", tone: "attention", title: "Protein often below target", body: "Average 118 g/day vs a 160 g target." }] });
    if (p === "/api/analytics/range") return json({ from: today, to: today, days: [{ date: today, entries: 2, mealsLogged: 2, nutrients: n({ energy_kcal: 770, protein_g: 69, carbs_g: 77, fat_g: 19 }), goal: { kcal: 2200, protein: 160, carbs: 220, fat: 70 } }], weights: [], summary: { daysLogged: 1, totalDays: 30, avgCalories: 770, avgProtein: 69, avgCarbs: 77, avgFat: 19, avgFiber: 4, avgSugar: 7, avgSodium: 885, calorieAdherencePct: 0, proteinAdherencePct: 0, avgMealsLogged: 2, macroSplit: { protein: 0.36, carbs: 0.41, fat: 0.23 }, weightChangeKg: null }, insights: [] });
    if (p === "/api/diary") return json(entries);
    if (p === "/api/foods/search") return json({ personal: [yogurt], recipes: [], meals: [], external: [], failedSources: [] });
    if (p === "/api/foods") return json([yogurt]);
    if (p === `/api/foods/${yogurt.productId}`) return json({ product: yogurt, barcodes: [{ gtin: "00012345678905", raw_value: "012345678905", format: "UPC_A" }], createdAt: today, updatedAt: today });
    if (p === `/api/foods/${yogurt.productId}/versions`) return json([{ version: 2, changeNote: "new formula", createdAt: new Date().toISOString(), basis: yogurt.basis, sourceCode: "user_verified", verification: "verified" }, { version: 1, changeNote: "Scanned nutrition label", createdAt: new Date().toISOString(), basis: { ...yogurt.basis, nutrients: n({ energy_kcal: 120, protein_g: 15, carbs_g: 9, fat_g: 3 }) }, sourceCode: "user_verified", verification: "verified" }]);
    if (p === "/api/scan/barcode") {
      if (body?.code === "012345678905") return json({ gtin: "00012345678905", barcode: body.code, personal: yogurt, candidates: [], conflicts: [], needsLabel: false });
      return json({ gtin: "00099999999993", barcode: body.code, personal: null, candidates: [], conflicts: [], needsLabel: true, message: "We couldn't find verified nutrition information for this product. Scan the nutrition facts label once to save it." });
    }
    if (p === "/api/diary/log") {
      if (opts.failLog?.()) return route.abort("internetdisconnected");
      return json({ id: "new", duplicate: false }, 201);
    }
    if (p === "/api/sync") {
      if (opts.failLog?.()) return route.abort("internetdisconnected");
    }
    if (p === "/api/sync") return json({ results: (body.ops as { payload: { clientId: string } }[]).map((o) => ({ clientId: o.payload.clientId, ok: true })) });
    if (p === "/api/water") return json({ ok: true }, 201);
    if (/^\/api\/diary\/e\d\/again$/.test(p)) return json({ id: "new-again", duplicate: false }, 201);
    if (/^\/api\/diary\/e\d$/.test(p) && req.method() === "DELETE") return json({ ok: true });
    if (p === "/api/fiber/suggestions") return json([{ productId: yogurt.productId, name: "High Fiber Cereal", brand: null, fiberG: 9, kcal: 120, servingLabel: "1 cup (40 g)" }]);
    if (p === "/api/goals" && req.method() === "POST") return json({ ok: true });
    if (p === "/api/scan/meal-text") return json({ scanId: "33333333-3333-4333-8333-333333333333", status: "processing" }, 202);
    if (p === "/api/scans/33333333-3333-4333-8333-333333333333") return json({ id: "33333333-3333-4333-8333-333333333333", mode: "meal", status: "completed", result: { mealId: "22222222-2222-4222-8222-222222222222" }, imageUrl: null });
    if (p === "/api/activity/workout" && req.method() === "POST") return json({ id: "w1", caloriesBurnedKcal: Math.round(9.8 * 80 * (body.durationMin / 60)) }, 201);
    if (p === "/api/items/resolve") return json({ items: body.items.map((i: Record<string, unknown>) => ({ ...i, nutrients: n({ energy_kcal: 100 }), status: "ok" })) });
    if (p === "/api/meals/22222222-2222-4222-8222-222222222222/refine") return json({ name: "Chicken rice bowl", clarifyingQuestion: null, items: [
      { name: "Grilled chicken", ref: { kind: "usda", fdcId: "171477" }, quantity: 150, unit: "g", grams: 150, confidence: 0.9, nutrients: n({ energy_kcal: 248, protein_g: 46, carbs_g: 0, fat_g: 5.4 }), status: "ok" },
    ] });
    if (p === "/api/meals/22222222-2222-4222-8222-222222222222" && req.method() === "PATCH") return json({ id: "22222222-2222-4222-8222-222222222222", items: [], totals: {} });
    if (p === "/api/meals/22222222-2222-4222-8222-222222222222" && req.method() === "GET") return json({
      id: "22222222-2222-4222-8222-222222222222", name: "Chicken rice bowl", notes: null, isSaved: false, imageUrl: null, totalWeightG: 415,
      totals: n({ energy_kcal: 640, protein_g: 52, carbs_g: 68, fat_g: 16 }), portionConfidence: "medium", clarifyingQuestion: "Was the chicken cooked with oil or butter?", referenceObject: "plate", lowConfidence: false,
      scanItems: [{ range: { low: 120, high: 180 }, isInferred: false }, { range: { low: 150, high: 210 }, isInferred: false }, { range: { low: 3, high: 10 }, isInferred: true }],
      items: [
        { name: "Grilled chicken", ref: { kind: "usda", fdcId: "171477" }, quantity: 150, unit: "g", grams: 150, confidence: 0.9, verification: "estimated", sourceCode: "usda", nutrients: n({ energy_kcal: 248, protein_g: 46, carbs_g: 0, fat_g: 5.4, sodium_mg: 110, sat_fat_g: 1.5 }), status: "ok" },
        { name: "White rice", ref: { kind: "usda", fdcId: "168878" }, quantity: 180, unit: "g", grams: 180, confidence: 0.85, verification: "estimated", sourceCode: "usda", nutrients: n({ energy_kcal: 234, protein_g: 4.8, carbs_g: 51, fat_g: 0.5, fiber_g: 0.7 }), status: "ok" },
        { name: "Olive oil", ref: { kind: "usda", fdcId: "171413" }, quantity: 5, unit: "g", grams: 5, confidence: 0.4, verification: "estimated", sourceCode: "usda", nutrients: n({ energy_kcal: 44, protein_g: 0, carbs_g: 0, fat_g: 5 }), status: "ok" },
      ],
    });
    return json({ error: { code: "not_mocked", message: p } }, 404);
  });
  return calls;
}

async function login(page: Page) {
  await page.goto("/login?next=/home");
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Password").fill("correct-horse");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/home");
  await expect(page.getByText(/Calories (left|eaten|over)/).first()).toBeVisible(); // app settled after sign-in
}

test("landing, PWA manifest and auth gate", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Calorie tracking/ })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/01-landing.png", fullPage: true });

  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  expect((await request.get("/sw.js")).status()).toBe(200);
  expect((await request.get("/apple-touch-icon.png")).status()).toBe(200);
  const html = await (await request.get("/install")).text();
  expect(html).toContain('name="apple-mobile-web-app-capable"'); // iOS < 16.4 standalone
  expect(html).toContain("viewport-fit=cover");

  // unauthenticated → redirected to sign-in with return path
  await page.goto("/diary");
  await expect(page).toHaveURL(/\/login\?next=%2Fdiary/);
});

test("wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Password").fill("nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Email or password is incorrect")).toBeVisible();
});

test("dashboard shows totals vs targets from diary entries", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await expect(page.getByText("Calories left").first()).toBeVisible();
  await expect(page.getByText("1,430").first()).toBeVisible(); // 2200 - (130 + 640)
  await expect(page.getByText("Protein left")).toBeVisible();
  await expect(page.getByText("91g").first()).toBeVisible(); // 160 - 69 protein left
  await expect(page.getByText("Recently eaten")).toBeVisible();
  await expect(page.getByText("Chicken rice bowl")).toBeVisible();
  // floating + opens the add sheet
  await page.getByRole("button", { name: "Add food" }).click();
  await expect(page.getByRole("dialog").getByText("Food database")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Macro coach")).toBeVisible();
  await expect(page.getByText("Protein often below target")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/02-home.png", fullPage: true });
});

test("repeat barcode scan → quantity → correct macros → log (TEST 2)", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/scan/barcode/012345678905?format=UPC_A");
  // saved product: quantity sheet opens straight away
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Greek Protein Yogurt")).toBeVisible();
  await dialog.getByLabel("Unit").selectOption("g");
  await dialog.getByLabel("Amount").fill("85");
  await expect(dialog.getByText(/^65\s*kcal$/)).toBeVisible(); // 85/170 × 130
  await expect(dialog.getByText("8.5").first()).toBeVisible(); // protein
  await page.screenshot({ path: "e2e/screenshots/03-quantity.png" });
  await dialog.getByRole("button", { name: /^Log 65 kcal/ }).click();
  await expect(page.getByText(/Logged to/)).toBeVisible();
  const log = calls.find((c) => c.url === "/api/diary/log" && c.method === "POST");
  expect(log?.body).toMatchObject({ ref: { kind: "product", productId: yogurt.productId }, quantity: 85, unit: "g" });
  expect((log?.body as { clientId: string }).clientId).toMatch(/^[0-9a-f-]{36}$/);
});

test("unknown barcode asks to scan the label once (TEST 1 entry)", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/scan/barcode/0099999999993");
  await expect(page.getByText("Scan the label once")).toBeVisible();
  await expect(page.getByRole("link", { name: /Scan nutrition label/ })).toHaveAttribute("href", /mode=label&barcode=0099999999993/);
  await page.screenshot({ path: "e2e/screenshots/04-needs-label.png" });
});

test("offline log is kept on-device and synced once when back online (TEST 7)", async ({ page }) => {
  let offline = true;
  const calls = await stubApi(page, { failLog: () => offline });
  await login(page);
  await page.goto("/search");
  await page.getByText("Greek Protein Yogurt").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Log 130 kcal/ }).click();
  await expect(page.getByText(/Saved offline/)).toBeVisible();
  await page.goto("/diary");
  await expect(page.getByText(/1 pending/)).toBeVisible();
  await expect(page.getByLabel("pending sync")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/05-diary-offline.png", fullPage: true });

  const queuedId = (calls.find((c) => c.url === "/api/diary/log")?.body as { clientId: string }).clientId;
  const before = calls.length;
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/Synced 1 offline entry/)).toBeVisible();
  const syncs = calls.slice(before).filter((c) => c.url === "/api/sync");
  expect(syncs.length).toBe(1);
  const ids = syncs.flatMap((s) => (s.body as { ops: { payload: { clientId: string } }[] }).ops.map((o) => o.payload.clientId));
  expect(ids).toEqual([queuedId]); // same idempotency key, sent once
  await expect(page.getByText(/pending/)).toHaveCount(0);
});

test("product detail shows version history (TEST 3 UI)", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto(`/foods/${yogurt.productId}`);
  await expect(page.getByText("Verified label").first()).toBeVisible();
  await page.getByRole("button", { name: /History/ }).click();
  await expect(page.getByText("Version 1")).toBeVisible();
  await expect(page.getByRole("button", { name: /Restore/ })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/06-history.png" });
});

test("scanner opens the camera with mode switcher", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/scan");
  await expect(page.getByRole("tab", { name: "Barcode" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("video")).toBeVisible();
  await page.getByRole("tab", { name: "Scan food" }).click();
  await expect(page.getByRole("button", { name: "Capture photo" })).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "e2e/screenshots/07-scanner.png" });
});

test("diary, week, month and progress render", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/diary");
  await expect(page.getByText("Chicken rice bowl")).toBeVisible();
  await page.getByText("Chicken rice bowl").click();
  await expect(page.getByRole("button", { name: /Use current values/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/diary/month");
  await expect(page.getByText("within 80–110%")).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByText("Macro distribution")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/08-progress.png", fullPage: true });
});

test("meal result screen shows totals, health score and fix/done actions (TEST 4 UI)", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/meals/22222222-2222-4222-8222-222222222222");
  await expect(page.getByText("Ingredients")).toBeVisible();
  await expect(page.getByText("526", { exact: true })).toBeVisible(); // 248 + 234 + 44
  await expect(page.getByText("Health score")).toBeVisible();
  await page.getByRole("button", { name: "More servings" }).click();
  await expect(page.getByText("789", { exact: true })).toBeVisible(); // ×1.5
  await expect(page.getByRole("button", { name: /Fix results/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/09-meal-result.png", fullPage: true });
});

test("onboarding is one question per screen", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/onboarding");
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your gender" })).toBeVisible();
  await page.getByRole("button", { name: "Male", exact: true }).click();
  await page.screenshot({ path: "e2e/screenshots/10-onboarding.png" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How active are you?" })).toBeVisible();
});

test("describe a meal in text → analysis → meal result", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/describe");
  await page.getByLabel("What did you eat?").fill("grilled chicken with rice");
  await page.getByRole("button", { name: /Analyze/ }).click();
  await page.waitForURL("**/meals/22222222-2222-4222-8222-222222222222**");
  expect(calls.find((c) => c.url === "/api/scan/meal-text")?.body).toEqual({ description: "grilled chicken with rice" });
  await expect(page.getByText("Ingredients")).toBeVisible();
});

test("fix with AI applies a text correction to meal items", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/meals/22222222-2222-4222-8222-222222222222");
  await page.getByRole("button", { name: /Fix results/ }).click();
  await page.getByLabel("Describe the correction").fill("no rice and no oil");
  await page.getByRole("button", { name: "Apply correction" }).click();
  await expect(page.getByLabel("Describe the correction")).toHaveValue("");
  const refine = calls.find((c) => c.url.endsWith("/refine"));
  expect((refine?.body as { correction: string; items: unknown[] }).correction).toBe("no rice and no oil");
  expect((refine?.body as { items: unknown[] }).items).toHaveLength(3);
});

test("exercise logging estimates burn from weight", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/exercise");
  await page.getByRole("button", { name: /Running/ }).click();
  await page.getByRole("button", { name: "30", exact: true }).click();
  await expect(page.getByText(/^392\s*kcal$/)).toBeVisible(); // 9.8 MET × 80 kg × 0.5 h
  await page.getByRole("button", { name: "Log workout" }).click();
  await expect.poll(() => calls.some((c) => c.url === "/api/activity/workout" && c.method === "POST")).toBe(true);
  await page.screenshot({ path: "e2e/screenshots/11-exercise.png", fullPage: true });
});

test("swipe left deletes with undo; swipe right logs again", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  const card = page.getByRole("button", { name: /Chicken rice bowl/ });
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  const y = box.y + box.height / 2;
  // swipe left → hidden, Undo restores, no DELETE sent
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 120, y, { steps: 6 });
  await page.mouse.move(box.x + 40, y, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText("Deleted Chicken rice bowl")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).dispatchEvent("click");
  await expect(card).toBeVisible();
  // swipe right → log again
  const box2 = (await card.boundingBox())!;
  await page.mouse.move(box2.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box2.x + 120, y, { steps: 6 });
  await page.mouse.move(box2.x + box2.width - 40, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => calls.some((c) => c.url === "/api/diary/e2/again")).toBe(true);
  await page.waitForTimeout(6300);
  expect(calls.some((c) => c.method === "DELETE" && c.url.startsWith("/api/diary/e2"))).toBe(false);
});

test("weekly recap compares this week with last week", async ({ page }) => {
  await stubApi(page);
  await page.route("**/api/analytics/range**", async (route) => {
    const u = new URL(route.request().url());
    const from = new Date(u.searchParams.get("from") + "T12:00:00");
    const to = new Date(u.searchParams.get("to") + "T12:00:00");
    const days = [];
    for (let d = new Date(from), i = 0; d <= to; d.setDate(d.getDate() + 1), i++) {
      const recent = to.getTime() - d.getTime() < 7 * 864e5;
      days.push({ date: d.toLocaleDateString("en-CA"), entries: 2, mealsLogged: 2, nutrients: n({ energy_kcal: recent ? 2100 : 2400, protein_g: recent ? 150 : 100 }), goal: { kcal: 2200, protein: 160, carbs: 220, fat: 70 } });
    }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ from: u.searchParams.get("from"), to: u.searchParams.get("to"), days, weights: [], summary: {}, insights: [] }) });
  });
  await login(page);
  const recap = page.getByRole("region", { name: "Weekly recap" });
  await expect(recap.getByText("2,100")).toBeVisible();
  await expect(recap.getByText(/−300 vs last wk/)).toBeVisible();
  await expect(recap.getByText("7/7").first()).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/12-weekly-recap.png", fullPage: true });
});

const MEAL_ID = "22222222-2222-4222-8222-222222222222";
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function testModeMeal(page: Page) {
  const calls = await stubApi(page);
  // profile with test mode on; meal with boxes + plate; portion samples
  await page.route("**/api/profile", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "t@example.com", emailVerified: true, profile: { onboarded_at: "2026-01-01", weight_kg: 80 }, preferences: { portion_test_mode: true, plate_diameter_cm: 26, bowl_diameter_cm: 15 }, goals: null }) }));
  await page.route(`**/api/meals/${MEAL_ID}`, async (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    await r.fulfill({ contentType: "application/json", body: JSON.stringify({
      id: MEAL_ID, name: "Chicken rice bowl", notes: null, isSaved: false, imageUrl: PIXEL, totalWeightG: 335,
      totals: n({ energy_kcal: 526 }), portionConfidence: "medium", clarifyingQuestion: null, referenceObject: "plate", lowConfidence: false,
      container: { type: "plate", box: [200, 200, 800, 800] },
      usual: { "white rice": { grams: 220, samples: 3 } },
      scanItems: [
        { name: "Grilled chicken", range: { low: 120, high: 180 }, isInferred: false, category: "protein", box: [300, 300, 500, 500] },
        { name: "White rice", range: { low: 150, high: 210 }, isInferred: false, category: "grain", box: [500, 500, 700, 700] },
        { name: "Olive oil", range: { low: 3, high: 10 }, isInferred: true, category: "fat_oil", box: null },
      ],
      items: [
        { name: "Grilled chicken", ref: { kind: "usda", fdcId: "171477" }, quantity: 150, unit: "g", grams: 150, confidence: 0.9, nutrients: n({ energy_kcal: 248, protein_g: 46, carbs_g: 0, fat_g: 5.4 }), status: "ok" },
        { name: "White rice", ref: { kind: "usda", fdcId: "168878" }, quantity: 180, unit: "g", grams: 180, confidence: 0.85, nutrients: n({ energy_kcal: 234, protein_g: 4.8, carbs_g: 51, fat_g: 0.5 }), status: "ok" },
        { name: "Olive oil", ref: { kind: "usda", fdcId: "171413" }, quantity: 5, unit: "g", grams: 5, confidence: 0.4, nutrients: n({ energy_kcal: 44, protein_g: 0, carbs_g: 0, fat_g: 5 }), status: "ok" },
      ],
    }) });
  });
  const samples = [
    { itemName: "Grilled chicken", category: "protein", aiG: 150, depthG: null, depthMeta: null, actualG: null },
    { itemName: "White rice", category: "grain", aiG: 180, depthG: null, depthMeta: null, actualG: null },
    { itemName: "Olive oil", category: "fat_oil", aiG: 5, depthG: null, depthMeta: null, actualG: null },
    { itemName: "__total__", category: "total", aiG: 335, depthG: null, depthMeta: null, actualG: null },
  ];
  await page.route(`**/api/meals/${MEAL_ID}/portions`, async (r) => {
    const req = r.request();
    if (req.method() === "PUT") {
      const b = JSON.parse(req.postData()!);
      calls.push({ url: `/api/meals/${MEAL_ID}/portions`, method: "PUT", body: b });
      for (const it of b.items) {
        const s = samples.find((x) => x.itemName === it.itemName);
        if (s && b.kind === "depth") Object.assign(s, { depthG: it.depthG, depthMeta: it.meta });
        if (s && b.kind === "actual") s.actualG = it.actualG;
      }
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, saved: b.items.length }) });
    }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: true, samples }) });
  });
  // deterministic depth: 400×400, plate (240 px ≈ 26 cm) with food raised 2 cm
  await page.addInitScript(() => {
    window.__SNAPETITE_DEPTH__ = async () => {
      const W = 400, H = 400, f = 200 / Math.tan((69 / 2) * (Math.PI / 180));
      const z = (f * 26) / 240;
      const data = new Float32Array(W * H).fill(1 / (z + 2));
      const box = (b: number[], x: number, y: number) => y >= (b[0] / 1000) * H && y < (b[2] / 1000) * H && x >= (b[1] / 1000) * W && x < (b[3] / 1000) * W;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (box([200, 200, 800, 800], x, y)) data[y * W + x] = 1 / z;
        if (box([300, 300, 500, 500], x, y) || box([500, 500, 700, 700], x, y)) data[y * W + x] = 1 / (z - 2);
      }
      return { data, width: W, height: H };
    };
  });
  return { calls, samples };
}

test("test mode: depth runs in shadow mode and weights are saved (portion check)", async ({ page }) => {
  const { calls } = await testModeMeal(page);
  await login(page);
  await page.goto(`/meals/${MEAL_ID}`);
  const panel = page.getByRole("region", { name: "Portion check" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Depth estimate ready")).toBeVisible();
  const depthPut = calls.find((c) => c.method === "PUT" && (c.body as { kind: string }).kind === "depth")!.body as { items: { itemName: string; depthG: number | null; meta: { reason?: string } }[] };
  const byName = Object.fromEntries(depthPut.items.map((i) => [i.itemName, i]));
  expect(byName["Grilled chicken"].depthG).toBeGreaterThan(50);
  expect(byName["White rice"].depthG).toBeGreaterThan(50);
  expect(byName["Olive oil"]).toMatchObject({ depthG: null, meta: { reason: "hidden_item" } });
  expect(byName["__total__"].depthG).toBe(byName["Grilled chicken"].depthG! + byName["White rice"].depthG!);
  // logged nutrition is untouched by depth (shadow mode)
  await expect(page.getByText("526", { exact: true })).toBeVisible();
  // enter scale weights
  await panel.getByLabel("Measured grams of Grilled chicken").fill("142");
  await panel.getByLabel("Measured grams of White rice").fill("205");
  await panel.getByLabel("Measured grams of the whole plate").fill("352");
  await panel.getByRole("button", { name: "Save weights" }).click();
  await expect(page.getByText("Weights saved to the accuracy test")).toBeVisible();
  const actualPut = calls.find((c) => c.method === "PUT" && (c.body as { kind: string }).kind === "actual")!.body as { items: { itemName: string; actualG: number }[] };
  expect(actualPut.items.map((i) => [i.itemName, i.actualG])).toEqual([["Grilled chicken", 142], ["White rice", 205], ["__total__", 352]]);
  await page.screenshot({ path: "e2e/screenshots/13-portion-check.png", fullPage: true });
});

test("usual-portion hint sets the remembered grams; Done sends remember", async ({ page }) => {
  const { calls } = await testModeMeal(page);
  await login(page);
  await page.goto(`/meals/${MEAL_ID}`);
  await page.getByRole("button", { name: "Use your usual 220 grams of White rice" }).click();
  await expect(page.getByText("220 g", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL("**/home");
  const patch = calls.find((c) => c.method === "PATCH" && c.url === `/api/meals/${MEAL_ID}`)!.body as { remember: boolean; items: { name: string; quantity: number }[] };
  expect(patch.remember).toBe(true);
  expect(patch.items.find((i) => i.name === "White rice")!.quantity).toBe(220);
});

test("accuracy scoreboard shows the verdict and per-method error", async ({ page }) => {
  await stubApi(page);
  const samples = Array.from({ length: 9 }, (_, i) => ({ mealId: `m${i}`, mealName: `Meal ${i}`, itemName: "Rice", category: "grain", aiG: 200, depthG: 160, actualG: 150, createdAt: new Date().toISOString() }));
  await page.route("**/api/portion-accuracy", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: true, samples, scoreboard: {
    items: { ai: { n: 9, mape: 1 / 3, bias: 1.333, within20: 0 }, depth: { n: 9, mape: 0.0667, bias: 1.067, within20: 1 }, blend: { n: 9, mape: 0.2, bias: 1.2, within20: 1 }, paired: 9 },
    totals: { ai: { n: 0, mape: null, bias: null, within20: null }, depth: { n: 0, mape: null, bias: null, within20: null }, paired: 0 },
    byCategory: [{ category: "grain", ai: { n: 9, mape: 1 / 3, bias: 1.333, within20: 0 }, depth: { n: 9, mape: 0.0667, bias: 1.067, within20: 1 } }],
    verdict: "depth_better", mealsWeighed: 9, minSamples: 8 } }) }));
  await login(page);
  await page.goto("/progress/accuracy");
  await expect(page.getByText("Depth is more accurate for you")).toBeVisible();
  await expect(page.getByText("33%", { exact: true })).toBeVisible();
  await expect(page.getByText("7%", { exact: true })).toBeVisible();
  await expect(page.getByText("Meal 0")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/14-accuracy.png", fullPage: true });
});

test("fiber: home card, fiber page sources, goal presets and ideas", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  // chicken bowl has 4 g fiber; goal is 31 g
  await expect(page.getByRole("link", { name: /Fiber: 4 of 31 grams/ })).toBeVisible();
  await expect(page.getByText("4 / 31 g · 27 g to go")).toBeVisible();
  await page.getByRole("link", { name: /Fiber: 4 of 31 grams/ }).click();
  await page.waitForURL("**/fiber**");
  await expect(page.getByText("Fiber to go")).toBeVisible();
  await expect(page.getByText("4 g eaten · 31 g goal")).toBeVisible();
  // sources and unknown-fiber warning (yogurt has no fiber value)
  const sources = page.getByRole("region", { name: "Fiber sources" });
  await expect(sources.getByText("Chicken rice bowl")).toBeVisible();
  await expect(page.getByText(/1 item has no fiber data/)).toBeVisible();
  // goal presets: 30 g, then custom
  await page.getByRole("button", { name: "30 g", exact: true }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/goals" && c.method === "POST")?.body).toMatchObject({ fiberG: 30, calorieTargetKcal: 2200, proteinG: 160 });
  await page.getByRole("button", { name: "Custom" }).click();
  await page.getByLabel("Custom fiber goal in grams").fill("42");
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => calls.filter((c) => c.url === "/api/goals" && c.method === "POST").at(-1)?.body).toMatchObject({ fiberG: 42 });
  await page.getByRole("button", { name: "Off" }).click();
  await expect.poll(() => calls.filter((c) => c.url === "/api/goals" && c.method === "POST").at(-1)?.body).toMatchObject({ fiberG: null });
  // your foods + ideas
  await expect(page.getByRole("button", { name: "Log High Fiber Cereal" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/15-fiber.png", fullPage: true });
  await page.getByRole("link", { name: /Lentils, cooked/ }).click();
  await page.waitForURL(/\/search\?q=lentils/);
  await expect(page.getByPlaceholder("Search foods, brands, recipes")).toHaveValue("lentils boiled");
});

test("quick add logs fiber", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/search/quick");
  await page.getByLabel("Calories (kcal) *").fill("200");
  await page.getByLabel("Fiber g").fill("7");
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await expect.poll(() => (calls.find((c) => c.url === "/api/diary/log")?.body as { quickAdd?: { nutrients: Record<string, number> } } | undefined)?.quickAdd?.nutrients).toMatchObject({ energy_kcal: 200, fiber_g: 7 });
});

test("plan: realistic maintenance, tracker override, editable targets saved", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/goals");
  const m = page.getByRole("region", { name: "Maintenance calories" });
  // 28 y, 178 cm, 80 kg, "moderate" → some walking (×1.3) + 4×60 min moderate ≈ 2,494 (old formula said ~2,755)
  await expect(m.getByText("2,494")).toBeVisible();
  await expect(m.getByText(/Mifflin-St Jeor/)).toBeVisible();
  // body fat switches the equation
  await page.getByLabel("Body fat % (optional)").fill("15");
  await expect(m.getByText(/Katch-McArdle/)).toBeVisible();
  await page.getByLabel("Body fat % (optional)").fill("");
  // use the wearable number
  await m.getByRole("tab", { name: "My tracker" }).click();
  await page.getByLabel(/Average daily burn from your tracker/).fill("2450");
  await expect(m.getByText("2,450")).toBeVisible();
  const goal = page.getByRole("region", { name: "Goal" });
  await expect(goal.getByText("1,900")).toBeVisible(); // 2450 − 0.5 kg/wk (550 kcal)
  await goal.getByRole("button", { name: "Use" }).click();
  await expect(page.getByLabel("Calories (kcal)")).toHaveValue("1900");
  // manual edit of a macro is allowed
  await page.getByLabel(/Protein g/).fill("170");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Plan saved")).toBeVisible();
  const prof = calls.find((c) => c.url === "/api/profile" && c.method === "PATCH")!.body as Record<string, unknown>;
  expect(prof).toMatchObject({ maintenanceMethod: "manual", maintenanceKcal: 2450, goalType: "lose", weeklyRateKg: -0.5, dailyMovement: "light", workoutsPerWeek: 4 });
  const g = calls.find((c) => c.url === "/api/goals" && c.method === "POST")!.body as Record<string, unknown>;
  expect(g).toMatchObject({ calorieTargetKcal: 1900, proteinG: 170, method: "custom" });
  // adaptive explains what's missing
  await m.getByRole("tab", { name: "From logs" }).click();
  await expect(m.getByText("Not enough data yet")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/16-plan.png", fullPage: true });
});

test("milk per 100 ml can be logged in grams (typical density) — no 'measured by volume' error", async ({ page }) => {
  const calls = await stubApi(page);
  const milk = { ...yogurt, key: "p:milk", productId: "33333333-3333-4333-8333-333333333333", name: "Whole Milk", brand: null, barcode: null, basis: { servingSize: 100, servingUnit: "ml", servingLabel: "100 ml", servingSizeG: null, portions: [], nutrients: n({ energy_kcal: 61, protein_g: 3.2, carbs_g: 4.8, fat_g: 3.3 }) }, defaultFor: ["milk"] };
  await page.route("**/api/foods/search**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ personal: [milk], recipes: [], meals: [], external: [], failedSources: [] }) }));
  await login(page);
  await page.goto("/search?q=milk");
  await expect(page.getByText("Default · milk")).toBeVisible();
  await page.getByRole("button", { name: /Whole Milk/ }).click();
  await page.getByLabel("Unit").selectOption("g");
  await page.getByLabel("Amount").fill("103");
  await expect(page.getByText(/typical density for milk \(1\.03 g\/ml\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Log 61 kcal" })).toBeVisible();
  await page.getByRole("button", { name: "Log 61 kcal" }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/diary/log")?.body).toMatchObject({ quantity: 103, unit: "g", ref: { kind: "product", productId: milk.productId } });
});

test("set a food as the default for a generic word", async ({ page }) => {
  const calls = await stubApi(page);
  let terms: string[] = [];
  await page.route(`**/api/foods/${yogurt.productId}/defaults**`, async (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      const b = JSON.parse(req.postData()!);
      calls.push({ url: "defaults", method: "POST", body: b });
      terms = [b.term];
      return r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ termKey: b.term, replacedName: "Store-brand Yogurt" }) });
    }
    if (req.method() === "DELETE") { terms = []; return r.fulfill({ contentType: "application/json", body: "{\"ok\":true}" }); }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: true, terms }) });
  });
  await login(page);
  await page.goto(`/foods/${yogurt.productId}`);
  const card = page.getByRole("region", { name: "Use by default" });
  await card.getByRole("button", { name: "yogurt" }).click(); // suggestion from the name
  await expect(page.getByText("Now your default for “yogurt” (instead of Store-brand Yogurt)")).toBeVisible();
  await expect(card.getByRole("button", { name: "Stop using as default for yogurt" })).toBeVisible();
  await card.getByLabel("Default for food name").fill("greek yogurt");
  await card.getByRole("button", { name: "Add" }).click();
  await expect.poll(() => calls.filter((c) => c.url === "defaults").at(-1)?.body).toEqual({ term: "greek yogurt" });
});

test("item amounts accept decimals while typing (Fix results)", async ({ page }) => {
  await stubApi(page);
  await login(page);
  await page.goto("/meals/22222222-2222-4222-8222-222222222222");
  await page.getByRole("button", { name: /Fix results/ }).click();
  const qty = page.getByRole("dialog").getByLabel("Quantity").first();
  await qty.fill("");
  await qty.pressSequentially("0.5");
  await expect(qty).toHaveValue("0.5");
});

test("drinks: ml / fl oz / g pills and a one-tap weight⇄volume swap keep the same calories", async ({ page }) => {
  await stubApi(page);
  const juice = { ...yogurt, key: "p:oj", productId: "44444444-4444-4444-8444-444444444444", name: "Orange Juice", brand: null, barcode: null, basis: { servingSize: 240, servingUnit: "ml", servingLabel: "1 cup (240 ml)", servingSizeG: null, portions: [], nutrients: n({ energy_kcal: 110, carbs_g: 26 }) } };
  await page.route("**/api/foods/search**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ personal: [juice], recipes: [], meals: [], external: [], failedSources: [] }) }));
  await login(page);
  await page.goto("/search?q=juice");
  await page.getByRole("button", { name: /Orange Juice/ }).click();
  const pills = page.getByRole("group", { name: "Measure by" });
  await expect(pills).toBeVisible();
  await pills.getByRole("button", { name: "ml" }).click();
  await page.getByLabel("Amount").fill("240");
  await expect(page.getByRole("button", { name: "Log 110 kcal" })).toBeVisible();
  // swap to weight: 240 ml × 1.04 g/ml = 250 g, same calories
  await page.getByRole("button", { name: "Switch to g" }).click();
  await expect(page.getByLabel("Amount")).toHaveValue("250");
  await expect(page.getByLabel("Unit")).toHaveValue("g");
  await expect(page.getByRole("button", { name: "Log 110 kcal" })).toBeVisible();
  // fl oz pill converts too (240 ml ≈ 8.1 fl oz)
  await pills.getByRole("button", { name: "fl oz" }).click();
  await expect(page.getByLabel("Amount")).toHaveValue("8.1");
  await expect(page.getByRole("button", { name: /Log 11\d kcal/ })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/17-drink-units.png" });
});

test("edit a logged meal's ingredients and update the same diary entry", async ({ page }) => {
  const calls = await stubApi(page);
  const logged = entries.map((e) => (e.id === "e2" ? { ...e, mealId: MEAL_ID, quantity: 1.5, unit: "serving" } : e));
  await page.route("**/api/diary?**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(logged) }));
  await page.route("**/api/diary/e2", async (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    calls.push({ url: "/api/diary/e2", method: "PATCH", body: JSON.parse(r.request().postData()!) });
    await r.fulfill({ contentType: "application/json", body: "{\"ok\":true}" });
  });
  await login(page);
  await page.getByRole("button", { name: /Chicken rice bowl/ }).click();
  await page.getByRole("button", { name: "Edit ingredients" }).click();
  await page.waitForURL(`**/meals/${MEAL_ID}?entry=e2**`);
  await expect(page.getByText(/Editing a logged meal/)).toBeVisible();
  await expect(page.getByText("1.5", { exact: true })).toBeVisible(); // servings carried over
  // change an ingredient amount
  await page.getByRole("button", { name: /Fix results/ }).click();
  const qty = page.getByRole("dialog").getByLabel("Quantity").first();
  await qty.fill("200");
  await page.getByRole("button", { name: "Update" }).click();
  await page.getByRole("button", { name: "Update log" }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/diary/e2" && c.method === "PATCH")?.body).toMatchObject({ recalculate: true, quantity: 1.5, unit: "serving" });
  const patch = calls.find((c) => c.method === "PATCH" && c.url === `/api/meals/${MEAL_ID}`)!.body as { items: { name: string; quantity: number }[] };
  expect(patch.items[0].quantity).toBe(200);
  expect(calls.some((c) => c.url === "/api/diary/log")).toBe(false); // no duplicate entry
});

test("reminders: add the creatine preset; quick-log opens your creatine ready to log", async ({ page, request }) => {
  const calls = await stubApi(page);
  const list: Record<string, unknown>[] = [];
  await page.route("**/api/reminders**", async (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      const b = JSON.parse(req.postData()!);
      calls.push({ url: "/api/reminders", method: "POST", body: b });
      const row = { id: "r1", ...b, enabled: true };
      list.push(row);
      return r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(row) });
    }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: true, reminders: list }) });
  });
  await login(page);
  await page.goto("/reminders");
  await expect(page.getByRole("region", { name: "Push notifications" })).toBeVisible();
  await page.getByRole("region", { name: "Quick add" }).getByRole("button", { name: /Creatine/ }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Creatine");
  await page.getByRole("button", { name: "Save reminder" }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/reminders")?.body).toMatchObject({ title: "Creatine", timeOfDay: "09:00", foodTerm: "creatine", days: [0, 1, 2, 3, 4, 5, 6] });
  await expect(page.getByRole("region", { name: "Your reminders" }).getByText("9:00 AM")).toBeVisible();
  await expect(page.getByRole("region", { name: "Home Screen shortcuts" }).getByText("Log creatine")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/18-reminders.png", fullPage: true });

  // tapping the notification → one-tap log screen with YOUR creatine
  const creatine = { ...yogurt, key: "p:cr", productId: "55555555-5555-4555-8555-555555555555", name: "Micronized Creatine Monohydrate", brand: null, barcode: null, defaultFor: ["creatine"], basis: { servingSize: 5, servingUnit: "g", servingLabel: "1 scoop (5 g)", servingSizeG: 5, portions: [], nutrients: n({ energy_kcal: 0 }) } };
  await page.route("**/api/foods/search**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ personal: [creatine], recipes: [], meals: [], external: [], failedSources: [] }) }));
  await page.goto("/quick-log?term=creatine&r=r1");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Micronized Creatine Monohydrate")).toBeVisible();
  await dialog.getByRole("button", { name: /^Log/ }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/diary/log")?.body).toMatchObject({ ref: { kind: "product", productId: creatine.productId }, quantity: 1, unit: "serving" });
  await page.waitForURL("**/home");

  // the cron endpoint refuses callers without the shared secret
  const res = await request.post("/api/push/cron");
  expect(res.status()).toBe(401);
});

test("quick-log water logs a glass in one tap", async ({ page }) => {
  const calls = await stubApi(page);
  await login(page);
  await page.goto("/quick-log?term=water");
  await page.getByRole("button", { name: "250 ml" }).click();
  await expect.poll(() => calls.find((c) => c.url.startsWith("/api/water") && c.method === "POST")?.body).toMatchObject({ amountMl: 250 });
  await page.waitForURL("**/home");
});

// ---------------------------------------------------------------- coaching
const CLIENT_ID = "66666666-6666-4666-8666-666666666666";
const COACH_ID = "77777777-7777-4777-8777-777777777777";

test("coach: invite link, client list, client's day, set targets and send a note", async ({ page }) => {
  const calls = await stubApi(page);
  const clientDay = {
    entries: [{ ...entries[1], imageUrl: null }],
    totals: n({ energy_kcal: 640, protein_g: 52, carbs_g: 68, fat_g: 16, fiber_g: 4, sugars_g: 6 }),
    goals: { ...goals, calorieTargetKcal: 1900, proteinG: 130 },
    targetKcal: 1900, waterMl: 1000, waterGoalMl: 2500, activity: { caloriesBurnedKcal: null, steps: null },
  };
  const week = { days: Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.now() - (6 - i) * 86_400_000).toLocaleDateString("en-CA"), entries: i % 2, nutrients: n({ energy_kcal: i % 2 ? 1800 : null }), goal: { kcal: 1900, protein: 130 } })), summary: { daysLogged: 3, avgCalories: 1800, avgProtein: 110, calorieAdherencePct: 0.67, proteinAdherencePct: 0.33 } };
  await page.route("**/api/coach/**", async (r) => {
    const req = r.request();
    const p = new URL(req.url()).pathname;
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    calls.push({ url: p, method: req.method(), body });
    const json = (d: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(d) });
    if (p === "/api/coach/clients") return json({ available: true, clients: [{ clientId: CLIENT_ID, name: "Priya", email: "priya@example.com", timezone: "Asia/Kolkata", canEditGoals: true, since: "2026-11-30T10:00:00Z", date: today, entries: 1, consumedKcal: 640, proteinG: 52, fiberG: 4, targetKcal: 1900, goals: { proteinG: 130 }, lastLoggedAt: null, status: { label: "1260 kcal left", tone: "warn" } }] });
    if (p === "/api/coach/invites" && req.method() === "POST") return json({ id: "i1", code: "abcdefghijklmnop", label: body.label, url: "http://localhost:3100/invite/abcdefghijklmnop", createdAt: today, expiresAt: new Date(Date.now() + 14 * 864e5).toISOString(), acceptedAt: null }, 201);
    if (p === "/api/coach/invites") return json({ available: true, invites: [] });
    if (p === `/api/coach/clients/${CLIENT_ID}`) return json({ client: { clientId: CLIENT_ID, name: "Priya", email: "priya@example.com", timezone: "Asia/Kolkata", canEditGoals: true, since: "2026-11-30T10:00:00Z" }, date: today, day: clientDay, week });
    if (p === `/api/coach/clients/${CLIENT_ID}/messages` && req.method() === "POST") return json({ id: "m1", createdAt: new Date().toISOString(), pushed: true }, 201);
    if (p === `/api/coach/clients/${CLIENT_ID}/messages`) return json([]);
    if (p === `/api/coach/clients/${CLIENT_ID}/goals`) return json({ ok: true, effectiveFrom: today, message: "x" });
    return json({ error: { code: "not_mocked", message: p } }, 404);
  });
  await login(page);
  let coachOn = false;
  await page.route("**/api/profile", async (r) => {
    const req = r.request();
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    if (req.method() === "PATCH" && body?.isCoach !== undefined) {
      coachOn = Boolean(body.isCoach);
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    }
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        email: "test@example.com",
        emailVerified: true,
        isCoach: coachOn,
        profile: { display_name: "Sai", onboarded_at: "2026-01-01", is_coach: coachOn },
        preferences: { unit_system: "metric", water_goal_ml: 2500 },
        goals: { calorie_target_kcal: 2200, protein_g: 160, carbs_g: 220, fat_g: 70 },
      }),
    });
  });
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /Coaching · my clients/ })).toBeHidden();
  await page.goto("/settings");
  await page.getByRole("switch", { name: "Coach mode" }).click();
  await page.goto("/profile");
  await page.getByRole("link", { name: /Coaching · my clients/ }).click();
  await page.waitForURL("**/coach");

  // invite
  await page.getByRole("button", { name: "Invite" }).click();
  await page.getByLabel(/Who is it for/).fill("Rahul");
  await page.getByRole("button", { name: "Create invite link" }).click();
  await expect(page.getByTestId("invite-url")).toHaveText("http://localhost:3100/invite/abcdefghijklmnop");
  expect(calls.find((c) => c.url === "/api/coach/invites" && c.method === "POST")?.body).toMatchObject({ label: "Rahul" });
  await page.keyboard.press("Escape");

  // client list → client day
  const card = page.getByRole("region", { name: "Your clients" }).getByRole("link", { name: /Priya/ });
  await expect(card).toContainText("1260 kcal left");
  await page.screenshot({ path: "e2e/screenshots/20-coach-clients.png", fullPage: true });
  await card.click();
  await page.waitForURL(`**/coach/${CLIENT_ID}`);
  await expect(page.getByRole("heading", { name: "Priya" })).toBeVisible();
  await expect(page.getByText("Chicken rice bowl")).toBeVisible();
  await expect(page.getByText("Last 7 days")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/21-coach-client-day.png", fullPage: true });

  // set targets
  await page.getByRole("button", { name: "Set targets" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("Daily calories (kcal)")).toHaveValue("1900");
  await sheet.getByLabel("Daily calories (kcal)").fill("1800");
  await sheet.getByRole("button", { name: "Save & notify Priya" }).click();
  await expect.poll(() => calls.find((c) => c.url.endsWith("/goals"))?.body).toMatchObject({ calorieTargetKcal: 1800, proteinG: 130 });

  // send a note
  await page.getByRole("button", { name: "Send note" }).click();
  await page.getByRole("dialog").getByLabel("Message").fill("Great protein today!");
  await page.getByRole("dialog").getByRole("button", { name: "Send note" }).click();
  await expect.poll(() => calls.find((c) => c.url.endsWith("/messages") && c.method === "POST")?.body).toEqual({ body: "Great protein today!" });
  await expect(page.getByText("Sent — Priya got a notification")).toBeVisible();
});

test("client: accept an invite, manage sharing, read the coach's note", async ({ page }) => {
  const calls = await stubApi(page);
  let linked = false;
  let unread = 1;
  await page.route("**/api/{invites,sharing,inbox}**", async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    calls.push({ url: u.pathname + u.search, method: req.method(), body });
    const json = (d: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(d) });
    if (u.pathname.startsWith("/api/invites/")) {
      if (req.method() === "POST") { linked = true; return json({ ok: true, coachId: COACH_ID }); }
      return json({ status: linked ? "linked" : "ok", coachName: "Sai" });
    }
    if (u.pathname === "/api/sharing") {
      if (req.method() === "DELETE") { linked = false; return json({ ok: true }); }
      if (req.method() === "PATCH") return json({ ok: true });
      return json({ available: true, coaches: linked ? [{ coachId: COACH_ID, name: "Sai", canEditGoals: true, since: new Date().toISOString() }] : [] });
    }
    if (u.pathname === "/api/inbox") {
      if (req.method() === "POST") { unread = 0; return json({ ok: true }); }
      return json({ available: true, unread, messages: [{ id: "n1", kind: "note", body: "Great protein today!", createdAt: new Date().toISOString(), read: unread === 0, coachName: "Sai" }] });
    }
    return json({ error: { code: "not_mocked" } }, 404);
  });
  await login(page);

  // the coach's note shows on Home
  const banner = page.getByRole("link", { name: /New note from Sai/ });
  await expect(banner).toContainText("Great protein today!");

  await page.goto("/invite/abcdefghijklmnop");
  await expect(page.getByText("Sai wants to coach you on Snapetite")).toBeVisible();
  await expect(page.getByText(/See everything you log/)).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/22-invite.png", fullPage: true });
  await page.getByRole("button", { name: "Accept" }).click();
  await page.waitForURL("**/sharing");
  expect(calls.some((c) => c.url === "/api/invites/abcdefghijklmnop" && c.method === "POST")).toBe(true);

  await page.getByRole("switch", { name: "Sai can change my targets" }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/sharing" && c.method === "PATCH")?.body).toEqual({ coachId: COACH_ID, canEditGoals: false });
  await page.getByRole("button", { name: "Stop sharing with Sai" }).click();
  await page.getByRole("button", { name: "Stop sharing", exact: true }).click();
  await expect(page.getByText("Your logs are private")).toBeVisible();
  expect(calls.some((c) => c.url === `/api/sharing?coachId=${COACH_ID}` && c.method === "DELETE")).toBe(true);

  await page.goto("/inbox");
  await expect(page.getByText("Great protein today!")).toBeVisible();
  await expect.poll(() => calls.some((c) => c.url === "/api/inbox" && c.method === "POST")).toBe(true);
});

test("reminders: turn on the daily motivation push", async ({ page }) => {
  const calls = await stubApi(page);
  const list: Record<string, unknown>[] = [];
  await page.route("**/api/reminders**", async (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      const b = JSON.parse(req.postData()!);
      calls.push({ url: "/api/reminders", method: "POST", body: b });
      list.push({ id: "tip", ...b, enabled: true });
      return r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(list[0]) });
    }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ available: true, reminders: list }) });
  });
  await login(page);
  await page.goto("/reminders");
  await page.getByRole("region", { name: "Daily motivation" }).getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("dialog").getByText(/sugar-craving tips/)).toBeVisible();
  await page.getByRole("button", { name: "Save reminder" }).click();
  await expect.poll(() => calls.find((c) => c.url === "/api/reminders")?.body).toMatchObject({ kind: "daily_tip", timeOfDay: "08:30", title: "Daily motivation" });
  await expect(page.getByRole("region", { name: "Your reminders" }).getByText("Quotes, craving tips, workouts & food facts")).toBeVisible();
  await expect(page.getByRole("region", { name: "Daily motivation" })).toHaveCount(0);
});

test("searching a Filipino dish offers an AI breakdown with the text prefilled", async ({ page }) => {
  await stubApi(page);
  await page.route("**/api/foods/search**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ personal: [], recipes: [], meals: [], external: [], failedSources: [] }) }));
  await login(page);
  await page.goto("/search");
  await page.getByLabel("Search foods").fill("chicken adobo");
  const link = page.getByRole("link", { name: /Describe “chicken adobo” with AI/ });
  await expect(link).toContainText("splits it into ingredients");
  await link.click();
  await page.waitForURL("**/describe?text=chicken%20adobo");
  await expect(page.getByRole("textbox")).toHaveValue("chicken adobo");
});
