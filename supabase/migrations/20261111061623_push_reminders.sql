-- Push notifications + reminders. Idempotent: safe to paste into the Supabase SQL editor more than once.
CREATE TABLE IF NOT EXISTS "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_success_at" timestamp with time zone,
	CONSTRAINT "push_subscriptions_endpoint_https_ck" CHECK ("endpoint" LIKE 'https://%' AND char_length("endpoint") < 1000)
);
CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_endpoint_uq" ON "push_subscriptions" USING btree ("endpoint");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"title" text NOT NULL,
	"body" text,
	"time_of_day" text NOT NULL,
	"days" integer[] DEFAULT '{0,1,2,3,4,5,6}'::int[] NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"food_term" text,
	"skip_if_logged" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_sent_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_time_ck" CHECK ("time_of_day" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "reminders_title_ck" CHECK (char_length("title") BETWEEN 1 AND 80),
	CONSTRAINT "reminders_days_ck" CHECK ("days" <@ ARRAY[0,1,2,3,4,5,6] AND cardinality("days") > 0)
);
CREATE INDEX IF NOT EXISTS "reminders_enabled_idx" ON "reminders" ("enabled", "time_of_day");
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['push_subscriptions','reminders'] LOOP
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
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS reminders_updated_at ON public.reminders;
CREATE TRIGGER reminders_updated_at BEFORE UPDATE ON public.reminders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
