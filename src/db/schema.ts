/**
 * Drizzle schema — single source of truth for table structure.
 * Generated SQL lives in supabase/migrations (drizzle-kit, supabase prefix).
 * RLS policies, triggers and RPC functions are hand-written in a follow-up
 * migration because they are Postgres/Supabase specific.
 *
 * "users" is Supabase's auth.users table. Every private row carries user_id
 * referencing it with ON DELETE CASCADE, so account deletion removes all data.
 */
import {
  pgTable,
  pgSchema,
  pgEnum,
  uuid,
  text,
  integer,
  smallint,
  doublePrecision,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const authSchema = pgSchema("auth");
export const authUsers = authSchema.table("users", {
  id: uuid("id").primaryKey(),
});

// ---------------------------------------------------------------- enums
export const mealTypeEnum = pgEnum("meal_type", ["breakfast", "lunch", "dinner", "snack"]);
export const verificationEnum = pgEnum("verification_status", [
  "verified", // user confirmed label values
  "database", // came from an authoritative database, not user-confirmed
  "estimated", // AI or heuristic estimate
  "user_entered", // typed by user without a label
]);
export const scanModeEnum = pgEnum("scan_mode", ["barcode", "product", "label", "meal", "recipe"]);
export const scanStatusEnum = pgEnum("scan_status", ["pending", "processing", "completed", "failed"]);
export const sexEnum = pgEnum("sex", ["male", "female"]);
export const activityEnum = pgEnum("activity_level", [
  "sedentary",
  "light",
  "moderate",
  "active",
  "very_active",
]);
export const goalEnum = pgEnum("goal_type", ["lose", "maintain", "gain", "custom"]);
export const imageKindEnum = pgEnum("image_kind", ["product", "label", "meal", "recipe", "other"]);

// ---------------------------------------------------------------- helpers
const ts = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const userId = () =>
  uuid("user_id")
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });

/** Canonical nutrient columns. NULL means "unknown" — never fabricated as 0. */
export const nutrientColumns = () => ({
  energyKcal: doublePrecision("energy_kcal"),
  proteinG: doublePrecision("protein_g"),
  carbsG: doublePrecision("carbs_g"),
  fatG: doublePrecision("fat_g"),
  satFatG: doublePrecision("sat_fat_g"),
  transFatG: doublePrecision("trans_fat_g"),
  cholesterolMg: doublePrecision("cholesterol_mg"),
  sodiumMg: doublePrecision("sodium_mg"),
  fiberG: doublePrecision("fiber_g"),
  sugarsG: doublePrecision("sugars_g"),
  addedSugarsG: doublePrecision("added_sugars_g"),
  vitaminDMcg: doublePrecision("vitamin_d_mcg"),
  calciumMg: doublePrecision("calcium_mg"),
  ironMg: doublePrecision("iron_mg"),
  potassiumMg: doublePrecision("potassium_mg"),
  alcoholG: doublePrecision("alcohol_g"),
});

// ---------------------------------------------------------------- profile / goals
export const userProfiles = pgTable("user_profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  birthDate: date("birth_date"),
  sex: sexEnum("sex"),
  heightCm: doublePrecision("height_cm"),
  weightKg: doublePrecision("weight_kg"),
  activityLevel: activityEnum("activity_level"),
  goalType: goalEnum("goal_type"),
  targetWeightKg: doublePrecision("target_weight_kg"),
  /** energy model detail (see lib/nutrition/goals.ts); null = derive from activity_level */
  bodyFatPct: doublePrecision("body_fat_pct"),
  dailyMovement: text("daily_movement"),
  workoutsPerWeek: integer("workouts_per_week"),
  workoutMinutes: integer("workout_minutes"),
  workoutIntensity: text("workout_intensity"),
  maintenanceMethod: text("maintenance_method"), // calculated | manual | adaptive
  maintenanceKcal: doublePrecision("maintenance_kcal"), // used when method is manual/adaptive
  weeklyRateKg: doublePrecision("weekly_rate_kg"),
  isCoach: boolean("is_coach").notNull().default(false),
  timezone: text("timezone").notNull().default("UTC"),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("system"),
  unitSystem: text("unit_system").notNull().default("metric"),
  showMicros: boolean("show_micros").notNull().default(true),
  insightsEnabled: boolean("insights_enabled").notNull().default(true),
  waterGoalMl: integer("water_goal_ml").notNull().default(2500),
  /** add logged workout calories back onto the daily calorie target */
  addExerciseToBudget: boolean("add_exercise_to_budget").notNull().default(false),
  /** portion accuracy: reference sizes used to turn a depth map into centimetres */
  plateDiameterCm: doublePrecision("plate_diameter_cm").notNull().default(26),
  bowlDiameterCm: doublePrecision("bowl_diameter_cm").notNull().default(15),
  /** shows the "check portions" panel with depth + actual-weight fields on meal results */
  portionTestMode: boolean("portion_test_mode").notNull().default(false),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const nutritionGoals = pgTable(
  "nutrition_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    effectiveFrom: date("effective_from").notNull(),
    method: text("method").notNull().default("calculated"), // calculated | custom
    equation: text("equation"), // mifflin_st_jeor
    bmrKcal: doublePrecision("bmr_kcal"),
    tdeeKcal: doublePrecision("tdee_kcal"),
    calorieTargetKcal: doublePrecision("calorie_target_kcal").notNull(),
    proteinG: doublePrecision("protein_g").notNull(),
    carbsG: doublePrecision("carbs_g").notNull(),
    fatG: doublePrecision("fat_g").notNull(),
    fiberG: doublePrecision("fiber_g"),
    sugarsG: doublePrecision("sugars_g"),
    sodiumMg: doublePrecision("sodium_mg"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("nutrition_goals_user_date_uq").on(t.userId, t.effectiveFrom)],
);

// ---------------------------------------------------------------- sources
export const nutritionSources = pgTable("nutrition_sources", {
  code: text("code").primaryKey(), // user_verified | manufacturer_label | usda | open_food_facts | other_db | ai_estimate | user_entered
  name: text("name").notNull(),
  priority: smallint("priority").notNull(), // 1 = highest trust
  url: text("url"),
  license: text("license"),
});

// ---------------------------------------------------------------- products
export const foodProducts = pgTable(
  "food_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    name: text("name").notNull(),
    brand: text("brand"),
    category: text("category"),
    flavor: text("flavor"),
    kind: text("kind").notNull().default("product"), // product | generic
    packageSize: doublePrecision("package_size"),
    packageUnit: text("package_unit"),
    ingredientsText: text("ingredients_text"),
    allergens: text("allergens").array(),
    imagePath: text("image_path"), // storage path in private bucket
    externalImageUrl: text("external_image_url"),
    fingerprint: text("fingerprint"), // normalized brand+name tokens for non-barcode matching
    ocrText: text("ocr_text"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [
    index("food_products_user_idx").on(t.userId),
    index("food_products_fingerprint_idx").on(t.userId, t.fingerprint),
  ],
);

export const productBarcodes = pgTable(
  "product_barcodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => foodProducts.id, { onDelete: "cascade" }),
    gtin: text("gtin").notNull(), // normalized GTIN-14
    rawValue: text("raw_value").notNull(),
    format: text("format"),
    createdAt: ts("created_at"),
  },
  (t) => [
    uniqueIndex("product_barcodes_user_gtin_uq").on(t.userId, t.gtin),
    index("product_barcodes_product_idx").on(t.productId),
  ],
);

/** Current nutrition profile for a product (exactly one row per product). */
export const productNutrition = pgTable(
  "product_nutrition",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => foodProducts.id, { onDelete: "cascade" }),
    version: integer("version").notNull().default(1),
    servingSize: doublePrecision("serving_size").notNull(),
    servingUnit: text("serving_unit").notNull(),
    servingLabel: text("serving_label"), // "2/3 cup", "1 container"
    servingSizeG: doublePrecision("serving_size_g"), // grams equivalent when known
    servingSizeMl: doublePrecision("serving_size_ml"),
    servingsPerContainer: doublePrecision("servings_per_container"),
    densityGPerMl: doublePrecision("density_g_per_ml"),
    portions: jsonb("portions").$type<{ unit: string; amount: number; grams?: number; ml?: number }[]>().notNull().default(sql`'[]'::jsonb`),
    ...nutrientColumns(),
    per100: jsonb("per_100").$type<Record<string, number | null> | null>(), // per 100 g or ml
    per100Basis: text("per_100_basis"), // g | ml
    sourceCode: text("source_code")
      .notNull()
      .references(() => nutritionSources.code),
    sourceRecordId: text("source_record_id"),
    sourceUrl: text("source_url"),
    retrievedAt: timestamp("retrieved_at", { withTimezone: true }),
    verification: verificationEnum("verification").notNull(),
    confidence: doublePrecision("confidence"),
    completeness: doublePrecision("completeness"),
    changeNote: text("change_note"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [uniqueIndex("product_nutrition_product_uq").on(t.productId)],
);

/** Immutable history; one row per version written by trigger. */
export const productNutritionVersions = pgTable(
  "product_nutrition_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => foodProducts.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    data: jsonb("data").notNull(),
    changeNote: text("change_note"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("pnv_product_version_uq").on(t.productId, t.version)],
);

/** Library membership: products the user explicitly keeps in My Foods. */
export const savedFoods = pgTable(
  "saved_foods",
  {
    userId: userId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => foodProducts.id, { onDelete: "cascade" }),
    isFavorite: boolean("is_favorite").notNull().default(false),
    defaultQuantity: doublePrecision("default_quantity"),
    defaultUnit: text("default_unit"),
    useCount: integer("use_count").notNull().default(0),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

export const foodImages = pgTable(
  "food_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    productId: uuid("product_id").references(() => foodProducts.id, { onDelete: "set null" }),
    storagePath: text("storage_path").notNull(),
    kind: imageKindEnum("kind").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    createdAt: ts("created_at"),
  },
  (t) => [index("food_images_user_idx").on(t.userId)],
);

export const scanHistory = pgTable(
  "scan_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    mode: scanModeEnum("mode").notNull(),
    status: scanStatusEnum("status").notNull().default("pending"),
    barcode: text("barcode"),
    imageId: uuid("image_id").references(() => foodImages.id, { onDelete: "set null" }),
    matchedProductId: uuid("matched_product_id").references(() => foodProducts.id, { onDelete: "set null" }),
    result: jsonb("result"),
    provider: text("provider"),
    model: text("model"),
    latencyMs: integer("latency_ms"),
    error: text("error"),
    createdAt: ts("created_at"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("scan_history_user_created_idx").on(t.userId, t.createdAt)],
);

// ---------------------------------------------------------------- meals & recipes
export const meals = pgTable(
  "meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    name: text("name").notNull(),
    imageId: uuid("image_id").references(() => foodImages.id, { onDelete: "set null" }),
    scanId: uuid("scan_id").references(() => scanHistory.id, { onDelete: "set null" }),
    notes: text("notes"),
    isSaved: boolean("is_saved").notNull().default(false),
    ...nutrientColumns(), // cached totals computed by engine
    totalWeightG: doublePrecision("total_weight_g"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("meals_user_idx").on(t.userId)],
);

export const mealItems = pgTable(
  "meal_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    mealId: uuid("meal_id")
      .notNull()
      .references(() => meals.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => foodProducts.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull(),
    quantityG: doublePrecision("quantity_g"),
    preparation: text("preparation"),
    confidence: doublePrecision("confidence"),
    verification: verificationEnum("verification").notNull(),
    sourceCode: text("source_code").references(() => nutritionSources.code),
    sourceRecordId: text("source_record_id"),
    ...nutrientColumns(),
  },
  (t) => [index("meal_items_meal_idx").on(t.mealId)],
);

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    name: text("name").notNull(),
    description: text("description"),
    servings: doublePrecision("servings").notNull(),
    cookedWeightG: doublePrecision("cooked_weight_g"),
    sourceUrl: text("source_url"),
    imageId: uuid("image_id").references(() => foodImages.id, { onDelete: "set null" }),
    instructions: text("instructions"),
    ...nutrientColumns(), // totals for the whole recipe, computed by engine
    rawWeightG: doublePrecision("raw_weight_g"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("recipes_user_idx").on(t.userId)],
);

export const recipeIngredients = pgTable(
  "recipe_ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => foodProducts.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull(),
    quantityG: doublePrecision("quantity_g"),
    preparation: text("preparation"),
    verification: verificationEnum("verification").notNull(),
    sourceCode: text("source_code").references(() => nutritionSources.code),
    sourceRecordId: text("source_record_id"),
    ...nutrientColumns(),
  },
  (t) => [index("recipe_ingredients_recipe_idx").on(t.recipeId)],
);

// ---------------------------------------------------------------- diary
export const foodLogs = pgTable(
  "food_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    clientId: uuid("client_id").notNull(), // idempotency key from device (offline sync)
    logDate: date("log_date").notNull(),
    mealType: mealTypeEnum("meal_type").notNull(),
    loggedAt: ts("logged_at"),
    productId: uuid("product_id").references(() => foodProducts.id, { onDelete: "set null" }),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    mealId: uuid("meal_id").references(() => meals.id, { onDelete: "set null" }),
    displayName: text("display_name").notNull(),
    brand: text("brand"),
    quantity: doublePrecision("quantity").notNull(),
    unit: text("unit").notNull(),
    quantityG: doublePrecision("quantity_g"),
    note: text("note"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [
    uniqueIndex("food_logs_user_client_uq").on(t.userId, t.clientId),
    index("food_logs_user_date_idx").on(t.userId, t.logDate),
  ],
);

/** Frozen nutrition for a log entry. Product edits never touch this. */
export const foodLogNutritionSnapshots = pgTable(
  "food_log_nutrition_snapshots",
  {
    foodLogId: uuid("food_log_id")
      .primaryKey()
      .references(() => foodLogs.id, { onDelete: "cascade" }),
    userId: userId(),
    nutritionVersion: integer("nutrition_version"),
    sourceCode: text("source_code").references(() => nutritionSources.code),
    verification: verificationEnum("verification"),
    /** The reference basis used, so quantity edits rescale without re-reading the product. */
    basis: jsonb("basis").notNull(),
    ...nutrientColumns(),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
);

export const waterLogs = pgTable(
  "water_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    clientId: uuid("client_id").notNull(),
    logDate: date("log_date").notNull(),
    amountMl: doublePrecision("amount_ml").notNull(),
    loggedAt: ts("logged_at"),
  },
  (t) => [
    uniqueIndex("water_logs_user_client_uq").on(t.userId, t.clientId),
    index("water_logs_user_date_idx").on(t.userId, t.logDate),
  ],
);

export const weightLogs = pgTable(
  "weight_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    logDate: date("log_date").notNull(),
    weightKg: doublePrecision("weight_kg").notNull(),
    note: text("note"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("weight_logs_user_date_uq").on(t.userId, t.logDate)],
);

export const bodyMeasurements = pgTable(
  "body_measurements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    logDate: date("log_date").notNull(),
    waistCm: doublePrecision("waist_cm"),
    hipsCm: doublePrecision("hips_cm"),
    chestCm: doublePrecision("chest_cm"),
    armCm: doublePrecision("arm_cm"),
    thighCm: doublePrecision("thigh_cm"),
    neckCm: doublePrecision("neck_cm"),
    bodyFatPct: doublePrecision("body_fat_pct"),
    note: text("note"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("body_measurements_user_date_uq").on(t.userId, t.logDate)],
);

/** Calories burned / steps entered manually or imported later (Apple Health). Kept separate from intake. */
export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    logDate: date("log_date").notNull(),
    caloriesBurnedKcal: doublePrecision("calories_burned_kcal"),
    steps: integer("steps"),
    /** "manual" (one per day) or "workout:<uuid>" (one row per logged workout) */
    source: text("source").notNull().default("manual"),
    activity: text("activity"),
    durationMin: doublePrecision("duration_min"),
    intensity: text("intensity"),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("activity_logs_user_date_source_uq").on(t.userId, t.logDate, t.source)],
);

/** Fixed-window rate limiting usable from serverless functions. Accessed only via RPC. */
export const apiRateLimits = pgTable(
  "api_rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/**
 * Portion accuracy test: per meal item, the AI's first gram estimate, the on-device depth
 * estimate (shadow mode) and the weight the user measured. item_name "__total__" holds plate totals.
 * meal_id has only a composite owner FK (added in SQL) so PostgREST never sees two relationships.
 */
export const portionSamples = pgTable(
  "portion_samples",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    mealId: uuid("meal_id").notNull(),
    itemName: text("item_name").notNull(),
    category: text("category"),
    aiG: doublePrecision("ai_g"),
    depthG: doublePrecision("depth_g"),
    depthMeta: jsonb("depth_meta"),
    actualG: doublePrecision("actual_g"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [uniqueIndex("portion_samples_user_meal_item_uq").on(t.userId, t.mealId, t.itemName)],
);

/** "My usual portions": a running average of what the user actually logs per food name. */
export const portionMemory = pgTable(
  "portion_memory",
  {
    userId: userId(),
    nameKey: text("name_key").notNull(),
    grams: doublePrecision("grams").notNull(),
    samples: integer("samples").notNull().default(1),
    updatedAt: ts("updated_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.nameKey] })],
);

/**
 * "Use my food by default": when a meal scan, description or recipe mentions `term_key`
 * (e.g. "whey protein", "milk", "oats"), match it to this product instead of a USDA generic.
 * product_id has only a composite owner FK (added in SQL).
 */
export const foodDefaults = pgTable(
  "food_defaults",
  {
    userId: userId(),
    termKey: text("term_key").notNull(),
    productId: uuid("product_id").notNull(),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.termKey] })],
);

/** Web Push endpoints (one per installed device/browser). */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: ts("created_at"),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_uq").on(t.endpoint)],
);

/** Scheduled reminders ("Creatine · 9:00 · every day"). Sent by /api/push/cron. */
export const reminders = pgTable("reminders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: userId(),
  title: text("title").notNull(),
  body: text("body"),
  timeOfDay: text("time_of_day").notNull(), // "HH:MM" local
  days: integer("days").array().notNull().default(sql`'{0,1,2,3,4,5,6}'::int[]`), // 0 = Sunday
  timezone: text("timezone").notNull().default("UTC"),
  foodTerm: text("food_term"), // e.g. "creatine" → one-tap log screen
  skipIfLogged: boolean("skip_if_logged").notNull().default(true),
  enabled: boolean("enabled").notNull().default(true),
  lastSentOn: date("last_sent_on"), // local date of the last send (prevents duplicates)
  /** custom = user's own text; daily_tip = rotating motivation / health tip picked at send time */
  kind: text("kind").notNull().default("custom"),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

// ---------------------------------------------------------------- coaching
/** One-time invite links a coach shares with a client. Accepted via accept_coach_invite(). */
export const coachInvites = pgTable(
  "coach_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: uuid("coach_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label"), // coach's own note, e.g. "Priya"
    createdAt: ts("created_at"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedBy: uuid("accepted_by").references(() => authUsers.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("coach_invites_code_uq").on(t.code), index("coach_invites_coach_idx").on(t.coachId)],
);

/** Active coach ↔ client access. Either side can delete it; only accept_coach_invite() creates it. */
export const coachLinks = pgTable(
  "coach_links",
  {
    coachId: uuid("coach_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    canEditGoals: boolean("can_edit_goals").notNull().default(true),
    createdAt: ts("created_at"),
  },
  (t) => [primaryKey({ columns: [t.coachId, t.clientId] }), index("coach_links_client_idx").on(t.clientId)],
);

/** Notes from a coach to a client (also pushed as notifications). */
export const coachMessages = pgTable(
  "coach_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    coachId: uuid("coach_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("note"), // note | goals
    body: text("body").notNull(),
    createdAt: ts("created_at"),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [index("coach_messages_client_idx").on(t.clientId, t.createdAt)],
);
