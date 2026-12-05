/** Client/server shared DTOs. */
import type { Nutrients } from "./nutrition/nutrients";
import type { Portion } from "./nutrition/engine";

export type SourceCode =
  | "user_verified"
  | "manufacturer_label"
  | "usda"
  | "open_food_facts"
  | "other_db"
  | "user_entered"
  | "ai_estimate";

export type Verification = "verified" | "database" | "estimated" | "user_entered";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};

export const SOURCE_LABELS: Record<SourceCode, string> = {
  user_verified: "Your verified label",
  manufacturer_label: "Manufacturer label",
  usda: "USDA FoodData Central",
  open_food_facts: "Open Food Facts",
  other_db: "DOST-FNRI PhilFCT",
  user_entered: "Entered by you",
  ai_estimate: "AI estimate",
};

/** Serializable FoodBasis. */
export interface BasisDTO {
  servingSize: number;
  servingUnit: string;
  servingLabel?: string | null;
  servingSizeG?: number | null;
  servingSizeMl?: number | null;
  servingsPerContainer?: number | null;
  densityGPerMl?: number | null;
  /** set when densityGPerMl is a typical value for this kind of liquid (e.g. milk 1.03), not from the label */
  assumedDensity?: { density: number; label: string };
  portions?: Portion[];
  nutrients: Nutrients;
}

/** A food the user can log: personal product, or an external database record. */
export interface FoodCandidate {
  key: string; // stable id: "p:<uuid>" | "usda:<fdcId>" | "off:<code>"
  origin: "personal" | "external";
  productId?: string;
  version?: number;
  sourceCode: SourceCode;
  sourceRecordId?: string | null;
  sourceUrl?: string | null;
  name: string;
  brand?: string | null;
  imageUrl?: string | null;
  barcode?: string | null;
  basis: BasisDTO;
  verification: Verification;
  confidence?: number | null;
  completeness: number;
  ingredientsText?: string | null;
  allergens?: string[];
  category?: string | null;
  packageSize?: number | null;
  packageUnit?: string | null;
  retrievedAt?: string;
  isSaved?: boolean;
  isFavorite?: boolean;
  useCount?: number;
  dataType?: string | null; // USDA dataType
  /** generic terms this food is the user's default for (e.g. ["whey protein"]) */
  defaultFor?: string[];
}

export interface SourceConflict {
  a: string; // candidate keys
  b: string;
  fields: { key: string; a: number; b: number; diffPct: number }[];
}

export interface BarcodeLookupResult {
  gtin: string;
  barcode: string;
  personal: FoodCandidate | null;
  candidates: FoodCandidate[];
  conflicts: SourceConflict[];
  /** true when no candidate has complete core nutrition → ask user to scan the label */
  needsLabel: boolean;
  message?: string;
}

/** Reference to a nutrition record the server can re-resolve (client never supplies numbers). */
export type FoodRef =
  | { kind: "product"; productId: string }
  | { kind: "usda"; fdcId: string }
  | { kind: "off"; code: string }
  | { kind: "philfct"; id: string }
  | { kind: "recipe"; recipeId: string }
  | { kind: "meal"; mealId: string };

/** Build a FoodRef from a search/scan FoodCandidate without duplicating source mapping. */
export function refFromFoodCandidate(c: FoodCandidate): FoodRef {
  if (c.origin === "personal" && c.productId) return { kind: "product", productId: c.productId };
  if (c.sourceCode === "usda") return { kind: "usda", fdcId: c.sourceRecordId! };
  if (c.sourceCode === "other_db" && c.sourceRecordId?.startsWith("philfct:")) {
    return { kind: "philfct", id: c.sourceRecordId.slice("philfct:".length) };
  }
  return { kind: "off", code: c.sourceRecordId! };
}

export interface DiaryEntry {
  id: string;
  clientId: string;
  logDate: string;
  mealType: MealType;
  loggedAt: string;
  productId: string | null;
  recipeId: string | null;
  mealId: string | null;
  displayName: string;
  brand: string | null;
  quantity: number;
  unit: string;
  quantityG: number | null;
  note: string | null;
  nutrients: Nutrients;
  sourceCode: SourceCode | null;
  verification: Verification | null;
  nutritionVersion: number | null;
  pending?: boolean; // offline, not yet synced
  imageUrl?: string | null;
}

export interface Goals {
  calorieTargetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  sugarsG: number | null;
  sodiumMg: number | null;
  method: string;
  effectiveFrom: string;
  bmrKcal?: number | null;
  tdeeKcal?: number | null;
}

export type ScanStatus = "pending" | "processing" | "completed" | "failed";

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
