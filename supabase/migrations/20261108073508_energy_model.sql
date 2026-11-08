-- Energy model inputs on the profile: body fat (Katch-McArdle), daily movement + workouts
-- (replaces the classic activity multipliers), and an optional measured/adaptive maintenance.
-- Idempotent: safe to paste into the Supabase SQL editor more than once.
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "body_fat_pct" double precision;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "daily_movement" text;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "workouts_per_week" integer;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "workout_minutes" integer;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "workout_intensity" text;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "maintenance_method" text;
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "maintenance_kcal" double precision;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_energy_model_ck CHECK (
    (body_fat_pct IS NULL OR (body_fat_pct >= 3 AND body_fat_pct <= 60)) AND
    (daily_movement IS NULL OR daily_movement IN ('sedentary','light','active','very_active')) AND
    (workouts_per_week IS NULL OR (workouts_per_week >= 0 AND workouts_per_week <= 14)) AND
    (workout_minutes IS NULL OR (workout_minutes >= 0 AND workout_minutes <= 240)) AND
    (workout_intensity IS NULL OR workout_intensity IN ('light','moderate','hard')) AND
    (maintenance_method IS NULL OR maintenance_method IN ('calculated','manual','adaptive')) AND
    (maintenance_kcal IS NULL OR (maintenance_kcal >= 1000 AND maintenance_kcal <= 6000)));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
