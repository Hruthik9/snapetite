-- Portion accuracy test (shadow-mode depth estimates + measured weights) and "my usual portions".
-- Idempotent: safe to paste into the Supabase SQL editor more than once.
CREATE TABLE IF NOT EXISTS "portion_memory" (
	"user_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"name_key" text NOT NULL,
	"grams" double precision NOT NULL,
	"samples" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portion_memory_user_id_name_key_pk" PRIMARY KEY("user_id","name_key"),
	CONSTRAINT "portion_memory_grams_ck" CHECK ("grams" > 0 AND "grams" < 5000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portion_samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"meal_id" uuid NOT NULL,
	"item_name" text NOT NULL,
	"category" text,
	"ai_g" double precision,
	"depth_g" double precision,
	"depth_meta" jsonb,
	"actual_g" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portion_samples_grams_ck" CHECK (
		("ai_g" IS NULL OR ("ai_g" >= 0 AND "ai_g" < 10000)) AND
		("depth_g" IS NULL OR ("depth_g" >= 0 AND "depth_g" < 10000)) AND
		("actual_g" IS NULL OR ("actual_g" >= 0 AND "actual_g" < 10000)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "portion_samples_user_meal_item_uq" ON "portion_samples" USING btree ("user_id","meal_id","item_name");
--> statement-breakpoint
-- a sample can only point at the caller's own meal (composite owner FK, same pattern as meal_items)
DO $$ BEGIN
  ALTER TABLE public.portion_samples ADD CONSTRAINT portion_samples_meal_owner_fk
    FOREIGN KEY (meal_id, user_id) REFERENCES public.meals (id, user_id) ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "plate_diameter_cm" double precision DEFAULT 26 NOT NULL;
ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "bowl_diameter_cm" double precision DEFAULT 15 NOT NULL;
ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "portion_test_mode" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- RLS: owner-only, forced (same as every private table)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['portion_samples','portion_memory'] LOOP
    EXECUTE format('alter table public.%I enable row level security', t);
    EXECUTE format('alter table public.%I force row level security', t);
    EXECUTE format('drop policy if exists "%s_owner_select" on public.%I', t, t);
    EXECUTE format('drop policy if exists "%s_owner_insert" on public.%I', t, t);
    EXECUTE format('drop policy if exists "%s_owner_update" on public.%I', t, t);
    EXECUTE format('drop policy if exists "%s_owner_delete" on public.%I', t, t);
    EXECUTE format($p$create policy "%s_owner_select" on public.%I for select to authenticated using (user_id = (select auth.uid()))$p$, t, t);
    EXECUTE format($p$create policy "%s_owner_insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))$p$, t, t);
    EXECUTE format($p$create policy "%s_owner_update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t, t);
    EXECUTE format($p$create policy "%s_owner_delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))$p$, t, t);
    EXECUTE format('drop trigger if exists %I_updated_at on public.%I', t, t);
    EXECUTE format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  END LOOP;
END $$;
