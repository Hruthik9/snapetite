/** Request schemas shared by API routes and client forms. */
import { z } from "zod";
import { ALL_UNITS } from "./nutrition/units";
import { NUTRIENT_KEYS } from "./nutrition/nutrients";

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const uuid = z.string().uuid();
export const unitSchema = z.enum(ALL_UNITS as [string, ...string[]]);
export const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);
const qty = z.number().finite().positive().max(100000);
const nutrientValue = z.number().finite().min(0).max(100000).nullable();

export const nutrientsInput = z.object(
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, nutrientValue.optional()])) as Record<
    (typeof NUTRIENT_KEYS)[number],
    z.ZodOptional<typeof nutrientValue>
  >,
);

export const foodRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), productId: uuid }),
  z.object({ kind: z.literal("usda"), fdcId: z.string().regex(/^\d{1,10}$/) }),
  z.object({ kind: z.literal("off"), code: z.string().regex(/^\d{6,14}$/) }),
  z.object({ kind: z.literal("philfct"), id: z.string().regex(/^[A-Za-z]\d{3}$/) }),
  z.object({ kind: z.literal("recipe"), recipeId: uuid }),
  z.object({ kind: z.literal("meal"), mealId: uuid }),
]);

export const portionSchema = z.object({
  unit: z.string().min(1).max(20),
  amount: z.number().positive(),
  grams: z.number().positive().optional(),
  ml: z.number().positive().optional(),
});

export const productInput = z.object({
  productId: uuid.optional(),
  expectedVersion: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(120).nullish(),
  category: z.string().trim().max(120).nullish(),
  flavor: z.string().trim().max(120).nullish(),
  packageSize: z.number().positive().max(100000).nullish(),
  packageUnit: z.string().max(20).nullish(),
  ingredientsText: z.string().max(5000).nullish(),
  allergens: z.array(z.string().max(60)).max(30).nullish(),
  imageId: uuid.nullish(),
  externalImageUrl: z.string().url().max(1000).nullish(),
  ocrText: z.string().max(8000).nullish(),
  barcodes: z
    .array(z.object({ code: z.string().min(6).max(20), format: z.string().max(20).nullish() }))
    .max(10)
    .default([]),
  replaceBarcodes: z.boolean().default(false),
  reassignBarcodes: z.boolean().default(false),
  saveToLibrary: z.boolean().default(true),
  nutrition: z.object({
    servingSize: qty,
    servingUnit: unitSchema,
    servingLabel: z.string().max(80).nullish(),
    servingSizeG: z.number().positive().max(100000).nullish(),
    servingSizeMl: z.number().positive().max(100000).nullish(),
    servingsPerContainer: z.number().positive().max(10000).nullish(),
    densityGPerMl: z.number().positive().max(5).nullish(),
    portions: z.array(portionSchema).max(20).default([]),
    nutrients: nutrientsInput,
    sourceCode: z.enum(["user_verified", "manufacturer_label", "usda", "open_food_facts", "other_db", "user_entered", "ai_estimate"]),
    sourceRecordId: z.string().max(100).nullish(),
    sourceUrl: z.string().url().max(1000).nullish(),
    verification: z.enum(["verified", "database", "estimated", "user_entered"]),
    confidence: z.number().min(0).max(1).nullish(),
    changeNote: z.string().max(300).nullish(),
  }),
});
export type ProductInput = z.infer<typeof productInput>;

export const logInput = z.object({
  clientId: uuid,
  date: isoDate,
  mealType: mealTypeSchema,
  loggedAt: z.string().datetime({ offset: true }).optional(),
  ref: foodRefSchema.optional(),
  quickAdd: z
    .object({ name: z.string().trim().min(1).max(200), nutrients: nutrientsInput })
    .optional(),
  quantity: qty,
  unit: unitSchema,
  note: z.string().max(500).nullish(),
}).refine((v) => Boolean(v.ref) !== Boolean(v.quickAdd), { message: "Provide either ref or quickAdd" });
export type LogInput = z.infer<typeof logInput>;

export const logPatch = z.object({
  date: isoDate.optional(),
  mealType: mealTypeSchema.optional(),
  quantity: qty.optional(),
  unit: unitSchema.optional(),
  note: z.string().max(500).nullish(),
  /** re-read the product's current nutrition instead of the frozen snapshot basis */
  recalculate: z.boolean().optional(),
});

export const copyInput = z.object({
  fromDate: isoDate,
  toDate: isoDate,
  fromMeal: mealTypeSchema.nullish(),
  toMeal: mealTypeSchema.nullish(),
});

export const itemRefInput = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1).max(200),
  ref: foodRefSchema.nullish(),
  quantity: qty,
  unit: unitSchema,
  preparation: z.string().max(80).nullish(),
  confidence: z.number().min(0).max(1).nullish(),
});

export const mealUpdateInput = z.object({
  name: z.string().trim().min(1).max(200),
  items: z.array(itemRefInput).min(1).max(40),
  save: z.boolean().optional(),
  notes: z.string().max(1000).nullish(),
  /** fold the final grams into "my usual portions" (sent when the meal is logged) */
  remember: z.boolean().optional(),
});

export const recipeInput = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullish(),
  servings: z.number().positive().max(1000),
  cookedWeightG: z.number().positive().max(100000).nullish(),
  sourceUrl: z.string().url().max(1000).nullish(),
  instructions: z.string().max(20000).nullish(),
  imageId: uuid.nullish(),
  ingredients: z.array(itemRefInput).min(1).max(80),
});

export const goalsInput = z.object({
  calorieTargetKcal: z.number().min(800).max(10000),
  proteinG: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(2000),
  fatG: z.number().min(0).max(1000),
  fiberG: z.number().min(0).max(200).nullish(),
  sugarsG: z.number().min(0).max(1000).nullish(),
  sodiumMg: z.number().min(0).max(20000).nullish(),
  method: z.enum(["calculated", "custom"]),
  effectiveFrom: isoDate.optional(),
});

export const profileInput = z.object({
  displayName: z.string().trim().max(80).nullish(),
  birthDate: isoDate.nullish(),
  sex: z.enum(["male", "female"]).nullish(),
  heightCm: z.number().min(90).max(260).nullish(),
  weightKg: z.number().min(25).max(400).nullish(),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]).nullish(),
  goalType: z.enum(["lose", "maintain", "gain", "custom"]).nullish(),
  targetWeightKg: z.number().min(25).max(400).nullish(),
  weeklyRateKg: z.number().min(-1).max(0.5).nullish(),
  bodyFatPct: z.number().min(3).max(60).nullish(),
  dailyMovement: z.enum(["sedentary", "light", "active", "very_active"]).nullish(),
  workoutsPerWeek: z.number().int().min(0).max(14).nullish(),
  workoutMinutes: z.number().int().min(0).max(240).nullish(),
  workoutIntensity: z.enum(["light", "moderate", "hard"]).nullish(),
  maintenanceMethod: z.enum(["calculated", "manual", "adaptive"]).nullish(),
  maintenanceKcal: z.number().min(1000).max(6000).nullish(),
  timezone: z.string().max(60).optional(),
  isCoach: z.boolean().optional(),
  completeOnboarding: z.boolean().optional(),
});

export const preferencesInput = z.object({
  theme: z.enum(["system", "light", "dark"]).optional(),
  unitSystem: z.enum(["metric", "imperial"]).optional(),
  showMicros: z.boolean().optional(),
  insightsEnabled: z.boolean().optional(),
  waterGoalMl: z.number().int().min(250).max(10000).optional(),
  addExerciseToBudget: z.boolean().optional(),
  plateDiameterCm: z.number().min(10).max(45).optional(),
  bowlDiameterCm: z.number().min(8).max(35).optional(),
  portionTestMode: z.boolean().optional(),
});

export const reminderInput = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().max(200).nullish(),
  timeOfDay: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM"),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  timezone: z.string().max(60),
  foodTerm: z.string().trim().max(60).nullish(),
  skipIfLogged: z.boolean().optional(),
  enabled: z.boolean().optional(),
  kind: z.enum(["custom", "daily_tip"]).optional(),
});

// ---------------------------------------------------------------- coaching
export const inviteInput = z.object({ label: z.string().trim().max(60).nullish() });
export const coachNoteInput = z.object({ body: z.string().trim().min(1, "Write a message").max(1000) });
export const sharingPatch = z.object({ coachId: z.string().uuid(), canEditGoals: z.boolean() });
