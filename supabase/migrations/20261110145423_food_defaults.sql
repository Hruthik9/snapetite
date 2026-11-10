-- Default foods: map a generic term ("whey protein", "milk", "oats") to one of your own products.
-- Idempotent: safe to paste into the Supabase SQL editor more than once.
CREATE TABLE IF NOT EXISTS "food_defaults" (
	"user_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"term_key" text NOT NULL,
	"product_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "food_defaults_user_id_term_key_pk" PRIMARY KEY("user_id","term_key"),
	CONSTRAINT "food_defaults_term_ck" CHECK (char_length("term_key") BETWEEN 2 AND 60)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "food_defaults_product_idx" ON "food_defaults" ("user_id", "product_id");
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE public.food_defaults ADD CONSTRAINT food_defaults_product_owner_fk
    FOREIGN KEY (product_id, user_id) REFERENCES public.food_products (id, user_id) ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
ALTER TABLE public.food_defaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_defaults FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "food_defaults_owner_select" ON public.food_defaults;
DROP POLICY IF EXISTS "food_defaults_owner_insert" ON public.food_defaults;
DROP POLICY IF EXISTS "food_defaults_owner_update" ON public.food_defaults;
DROP POLICY IF EXISTS "food_defaults_owner_delete" ON public.food_defaults;
CREATE POLICY "food_defaults_owner_select" ON public.food_defaults FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "food_defaults_owner_insert" ON public.food_defaults FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "food_defaults_owner_update" ON public.food_defaults FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "food_defaults_owner_delete" ON public.food_defaults FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
DROP TRIGGER IF EXISTS food_defaults_updated_at ON public.food_defaults;
CREATE TRIGGER food_defaults_updated_at BEFORE UPDATE ON public.food_defaults FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
