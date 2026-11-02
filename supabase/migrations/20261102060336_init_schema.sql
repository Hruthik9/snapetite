CREATE TYPE "public"."activity_level" AS ENUM('sedentary', 'light', 'moderate', 'active', 'very_active');--> statement-breakpoint
CREATE TYPE "public"."goal_type" AS ENUM('lose', 'maintain', 'gain', 'custom');--> statement-breakpoint
CREATE TYPE "public"."image_kind" AS ENUM('product', 'label', 'meal', 'recipe', 'other');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('breakfast', 'lunch', 'dinner', 'snack');--> statement-breakpoint
CREATE TYPE "public"."scan_mode" AS ENUM('barcode', 'product', 'label', 'meal', 'recipe');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('pending', 'processing', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('male', 'female');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('verified', 'database', 'estimated', 'user_entered');--> statement-breakpoint
CREATE TABLE "activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"calories_burned_kcal" double precision,
	"steps" integer,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "body_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"waist_cm" double precision,
	"hips_cm" double precision,
	"chest_cm" double precision,
	"arm_cm" double precision,
	"thigh_cm" double precision,
	"neck_cm" double precision,
	"body_fat_pct" double precision,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid,
	"storage_path" text NOT NULL,
	"kind" "image_kind" NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_log_nutrition_snapshots" (
	"food_log_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"nutrition_version" integer,
	"source_code" text,
	"verification" "verification_status",
	"basis" jsonb NOT NULL,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"meal_type" "meal_type" NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"product_id" uuid,
	"recipe_id" uuid,
	"meal_id" uuid,
	"display_name" text NOT NULL,
	"brand" text,
	"quantity" double precision NOT NULL,
	"unit" text NOT NULL,
	"quantity_g" double precision,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"category" text,
	"flavor" text,
	"kind" text DEFAULT 'product' NOT NULL,
	"package_size" double precision,
	"package_unit" text,
	"ingredients_text" text,
	"allergens" text[],
	"image_path" text,
	"external_image_url" text,
	"fingerprint" text,
	"ocr_text" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"meal_id" uuid NOT NULL,
	"product_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"quantity" double precision NOT NULL,
	"unit" text NOT NULL,
	"quantity_g" double precision,
	"preparation" text,
	"confidence" double precision,
	"verification" "verification_status" NOT NULL,
	"source_code" text,
	"source_record_id" text,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision
);
--> statement-breakpoint
CREATE TABLE "meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"image_id" uuid,
	"scan_id" uuid,
	"notes" text,
	"is_saved" boolean DEFAULT false NOT NULL,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision,
	"total_weight_g" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nutrition_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"method" text DEFAULT 'calculated' NOT NULL,
	"equation" text,
	"bmr_kcal" double precision,
	"tdee_kcal" double precision,
	"calorie_target_kcal" double precision NOT NULL,
	"protein_g" double precision NOT NULL,
	"carbs_g" double precision NOT NULL,
	"fat_g" double precision NOT NULL,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"sodium_mg" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nutrition_sources" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"priority" smallint NOT NULL,
	"url" text,
	"license" text
);
--> statement-breakpoint
CREATE TABLE "product_barcodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"gtin" text NOT NULL,
	"raw_value" text NOT NULL,
	"format" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_nutrition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"serving_size" double precision NOT NULL,
	"serving_unit" text NOT NULL,
	"serving_label" text,
	"serving_size_g" double precision,
	"serving_size_ml" double precision,
	"servings_per_container" double precision,
	"density_g_per_ml" double precision,
	"portions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision,
	"per_100" jsonb,
	"per_100_basis" text,
	"source_code" text NOT NULL,
	"source_record_id" text,
	"source_url" text,
	"retrieved_at" timestamp with time zone,
	"verification" "verification_status" NOT NULL,
	"confidence" double precision,
	"completeness" double precision,
	"change_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_nutrition_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"change_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipe_ingredients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"recipe_id" uuid NOT NULL,
	"product_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"quantity" double precision NOT NULL,
	"unit" text NOT NULL,
	"quantity_g" double precision,
	"preparation" text,
	"verification" "verification_status" NOT NULL,
	"source_code" text,
	"source_record_id" text,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"servings" double precision NOT NULL,
	"cooked_weight_g" double precision,
	"source_url" text,
	"image_id" uuid,
	"instructions" text,
	"energy_kcal" double precision,
	"protein_g" double precision,
	"carbs_g" double precision,
	"fat_g" double precision,
	"sat_fat_g" double precision,
	"trans_fat_g" double precision,
	"cholesterol_mg" double precision,
	"sodium_mg" double precision,
	"fiber_g" double precision,
	"sugars_g" double precision,
	"added_sugars_g" double precision,
	"vitamin_d_mcg" double precision,
	"calcium_mg" double precision,
	"iron_mg" double precision,
	"potassium_mg" double precision,
	"alcohol_g" double precision,
	"raw_weight_g" double precision,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_foods" (
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"default_quantity" double precision,
	"default_unit" text,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_foods_user_id_product_id_pk" PRIMARY KEY("user_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "scan_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" "scan_mode" NOT NULL,
	"status" "scan_status" DEFAULT 'pending' NOT NULL,
	"barcode" text,
	"image_id" uuid,
	"matched_product_id" uuid,
	"result" jsonb,
	"provider" text,
	"model" text,
	"latency_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"unit_system" text DEFAULT 'metric' NOT NULL,
	"show_micros" boolean DEFAULT true NOT NULL,
	"insights_enabled" boolean DEFAULT true NOT NULL,
	"water_goal_ml" integer DEFAULT 2500 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"birth_date" date,
	"sex" "sex",
	"height_cm" double precision,
	"weight_kg" double precision,
	"activity_level" "activity_level",
	"goal_type" "goal_type",
	"target_weight_kg" double precision,
	"weekly_rate_kg" double precision,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"onboarded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "water_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"amount_ml" double precision NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weight_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"weight_kg" double precision NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_images" ADD CONSTRAINT "food_images_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_images" ADD CONSTRAINT "food_images_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_nutrition_snapshots" ADD CONSTRAINT "food_log_nutrition_snapshots_food_log_id_food_logs_id_fk" FOREIGN KEY ("food_log_id") REFERENCES "public"."food_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_nutrition_snapshots" ADD CONSTRAINT "food_log_nutrition_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_nutrition_snapshots" ADD CONSTRAINT "food_log_nutrition_snapshots_source_code_nutrition_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."nutrition_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_meal_id_meals_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_products" ADD CONSTRAINT "food_products_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_meal_id_meals_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_source_code_nutrition_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."nutrition_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_image_id_food_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."food_images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_scan_id_scan_history_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."scan_history"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutrition_goals" ADD CONSTRAINT "nutrition_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_nutrition" ADD CONSTRAINT "product_nutrition_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_nutrition" ADD CONSTRAINT "product_nutrition_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_nutrition" ADD CONSTRAINT "product_nutrition_source_code_nutrition_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."nutrition_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_nutrition_versions" ADD CONSTRAINT "product_nutrition_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_nutrition_versions" ADD CONSTRAINT "product_nutrition_versions_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_source_code_nutrition_sources_code_fk" FOREIGN KEY ("source_code") REFERENCES "public"."nutrition_sources"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_image_id_food_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."food_images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_foods" ADD CONSTRAINT "saved_foods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_foods" ADD CONSTRAINT "saved_foods_product_id_food_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."food_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_history" ADD CONSTRAINT "scan_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_history" ADD CONSTRAINT "scan_history_image_id_food_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."food_images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_history" ADD CONSTRAINT "scan_history_matched_product_id_food_products_id_fk" FOREIGN KEY ("matched_product_id") REFERENCES "public"."food_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "water_logs" ADD CONSTRAINT "water_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weight_logs" ADD CONSTRAINT "weight_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_logs_user_date_source_uq" ON "activity_logs" USING btree ("user_id","log_date","source");--> statement-breakpoint
CREATE UNIQUE INDEX "body_measurements_user_date_uq" ON "body_measurements" USING btree ("user_id","log_date");--> statement-breakpoint
CREATE INDEX "food_images_user_idx" ON "food_images" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "food_logs_user_client_uq" ON "food_logs" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "food_logs_user_date_idx" ON "food_logs" USING btree ("user_id","log_date");--> statement-breakpoint
CREATE INDEX "food_products_user_idx" ON "food_products" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "food_products_fingerprint_idx" ON "food_products" USING btree ("user_id","fingerprint");--> statement-breakpoint
CREATE INDEX "meal_items_meal_idx" ON "meal_items" USING btree ("meal_id");--> statement-breakpoint
CREATE INDEX "meals_user_idx" ON "meals" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nutrition_goals_user_date_uq" ON "nutrition_goals" USING btree ("user_id","effective_from");--> statement-breakpoint
CREATE UNIQUE INDEX "product_barcodes_user_gtin_uq" ON "product_barcodes" USING btree ("user_id","gtin");--> statement-breakpoint
CREATE INDEX "product_barcodes_product_idx" ON "product_barcodes" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_nutrition_product_uq" ON "product_nutrition" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pnv_product_version_uq" ON "product_nutrition_versions" USING btree ("product_id","version");--> statement-breakpoint
CREATE INDEX "recipe_ingredients_recipe_idx" ON "recipe_ingredients" USING btree ("recipe_id");--> statement-breakpoint
CREATE INDEX "recipes_user_idx" ON "recipes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "scan_history_user_created_idx" ON "scan_history" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "water_logs_user_client_uq" ON "water_logs" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "water_logs_user_date_idx" ON "water_logs" USING btree ("user_id","log_date");--> statement-breakpoint
CREATE UNIQUE INDEX "weight_logs_user_date_uq" ON "weight_logs" USING btree ("user_id","log_date");