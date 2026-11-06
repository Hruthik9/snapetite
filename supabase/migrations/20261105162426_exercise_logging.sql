ALTER TABLE "activity_logs" ADD COLUMN "activity" text;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD COLUMN "duration_min" double precision;--> statement-breakpoint
ALTER TABLE "activity_logs" ADD COLUMN "intensity" text;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "add_exercise_to_budget" boolean DEFAULT false NOT NULL;