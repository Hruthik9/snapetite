-- Coaching (coach ↔ client sharing), coach messages, and daily-tip reminders.
-- Idempotent: safe to paste into the Supabase SQL editor more than once.
--
-- Access model
--   * A coach creates an invite (coach_invites). The client accepts it with accept_coach_invite(code),
--     which is the ONLY way a coach_links row is created.
--   * Existing tables keep owner-only RLS. Coaches never read a client's rows through RLS; the server
--     checks coach_links (RLS-visible to both sides) and then reads that one client's rows explicitly.
--   * Either side can remove a link at any time (delete from coach_links).

CREATE TABLE IF NOT EXISTS "coach_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"code" text NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT (now() + interval '14 days') NOT NULL,
	"accepted_by" uuid REFERENCES "auth"."users"("id") ON DELETE set null,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "coach_invites_code_ck" CHECK ("code" ~ '^[A-Za-z0-9_-]{12,64}$'),
	CONSTRAINT "coach_invites_label_ck" CHECK ("label" IS NULL OR char_length("label") <= 60)
);
CREATE UNIQUE INDEX IF NOT EXISTS "coach_invites_code_uq" ON "coach_invites" USING btree ("code");
CREATE INDEX IF NOT EXISTS "coach_invites_coach_idx" ON "coach_invites" USING btree ("coach_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coach_links" (
	"coach_id" uuid NOT NULL REFERENCES "auth"."users"("id") ON DELETE cascade,
	"client_id" uuid NOT NULL REFERENCES "auth"."users"("id") ON DELETE cascade,
	"can_edit_goals" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coach_links_coach_id_client_id_pk" PRIMARY KEY("coach_id","client_id"),
	CONSTRAINT "coach_links_not_self_ck" CHECK ("coach_id" <> "client_id")
);
CREATE INDEX IF NOT EXISTS "coach_links_client_idx" ON "coach_links" USING btree ("client_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL DEFAULT auth.uid() REFERENCES "auth"."users"("id") ON DELETE cascade,
	"client_id" uuid NOT NULL REFERENCES "auth"."users"("id") ON DELETE cascade,
	"kind" text DEFAULT 'note' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "coach_messages_kind_ck" CHECK ("kind" IN ('note', 'goals')),
	CONSTRAINT "coach_messages_body_ck" CHECK (char_length("body") BETWEEN 1 AND 1000)
);
CREATE INDEX IF NOT EXISTS "coach_messages_client_idx" ON "coach_messages" USING btree ("client_id","created_at");
--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'custom' NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reminders_kind_ck') THEN
    ALTER TABLE "reminders" ADD CONSTRAINT "reminders_kind_ck" CHECK ("kind" IN ('custom', 'daily_tip'));
  END IF;
END $$;
--> statement-breakpoint
-- ---------------------------------------------------------------- RLS
ALTER TABLE public.coach_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_invites FORCE ROW LEVEL SECURITY;
ALTER TABLE public.coach_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_links FORCE ROW LEVEL SECURITY;
ALTER TABLE public.coach_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coach_invites_coach_select" ON public.coach_invites;
DROP POLICY IF EXISTS "coach_invites_coach_insert" ON public.coach_invites;
DROP POLICY IF EXISTS "coach_invites_coach_delete" ON public.coach_invites;
CREATE POLICY "coach_invites_coach_select" ON public.coach_invites FOR SELECT TO authenticated USING (coach_id = (select auth.uid()));
CREATE POLICY "coach_invites_coach_insert" ON public.coach_invites FOR INSERT TO authenticated
  WITH CHECK (coach_id = (select auth.uid()) AND accepted_by IS NULL AND accepted_at IS NULL AND expires_at <= now() + interval '31 days');
CREATE POLICY "coach_invites_coach_delete" ON public.coach_invites FOR DELETE TO authenticated USING (coach_id = (select auth.uid()));

-- no insert/update policies: links are created only by accept_coach_invite()
DROP POLICY IF EXISTS "coach_links_party_select" ON public.coach_links;
DROP POLICY IF EXISTS "coach_links_party_delete" ON public.coach_links;
CREATE POLICY "coach_links_party_select" ON public.coach_links FOR SELECT TO authenticated
  USING (coach_id = (select auth.uid()) OR client_id = (select auth.uid()));
CREATE POLICY "coach_links_party_delete" ON public.coach_links FOR DELETE TO authenticated
  USING (coach_id = (select auth.uid()) OR client_id = (select auth.uid()));

-- coaches write only to clients currently linked to them; clients mark read via mark_coach_messages_read()
DROP POLICY IF EXISTS "coach_messages_party_select" ON public.coach_messages;
DROP POLICY IF EXISTS "coach_messages_coach_insert" ON public.coach_messages;
DROP POLICY IF EXISTS "coach_messages_coach_delete" ON public.coach_messages;
CREATE POLICY "coach_messages_party_select" ON public.coach_messages FOR SELECT TO authenticated
  USING (coach_id = (select auth.uid()) OR client_id = (select auth.uid()));
CREATE POLICY "coach_messages_coach_insert" ON public.coach_messages FOR INSERT TO authenticated
  WITH CHECK (
    coach_id = (select auth.uid()) AND read_at IS NULL
    AND EXISTS (SELECT 1 FROM public.coach_links l WHERE l.coach_id = (select auth.uid()) AND l.client_id = coach_messages.client_id)
  );
CREATE POLICY "coach_messages_coach_delete" ON public.coach_messages FOR DELETE TO authenticated USING (coach_id = (select auth.uid()));
--> statement-breakpoint
-- ---------------------------------------------------------------- functions
CREATE OR REPLACE FUNCTION public.coach_display_name(p_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(nullif(trim(p.display_name), ''), split_part(u.email, '@', 1), 'Someone')
  FROM auth.users u LEFT JOIN public.user_profiles p ON p.id = u.id
  WHERE u.id = p_user
$$;
REVOKE ALL ON FUNCTION public.coach_display_name(uuid) FROM public, anon, authenticated;

-- What a client sees before accepting. status: ok | expired | used | invalid | self | linked
CREATE OR REPLACE FUNCTION public.preview_coach_invite(p_code text)
RETURNS TABLE (status text, coach_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); i public.coach_invites;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '28000'; END IF;
  SELECT * INTO i FROM public.coach_invites WHERE code = p_code;
  IF NOT FOUND THEN RETURN QUERY SELECT 'invalid'::text, NULL::text; RETURN; END IF;
  RETURN QUERY SELECT
    CASE
      WHEN i.coach_id = v_uid THEN 'self'
      WHEN EXISTS (SELECT 1 FROM public.coach_links l WHERE l.coach_id = i.coach_id AND l.client_id = v_uid) THEN 'linked'
      WHEN i.accepted_by IS NOT NULL THEN 'used'
      WHEN i.expires_at < now() THEN 'expired'
      ELSE 'ok'
    END,
    public.coach_display_name(i.coach_id);
END $$;
REVOKE ALL ON FUNCTION public.preview_coach_invite(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.preview_coach_invite(text) TO authenticated;

-- Accept: one-time use, not expired, not your own. Returns the coach's id.
CREATE OR REPLACE FUNCTION public.accept_coach_invite(p_code text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); i public.coach_invites;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '28000'; END IF;
  SELECT * INTO i FROM public.coach_invites WHERE code = p_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite_invalid'; END IF;
  IF i.coach_id = v_uid THEN RAISE EXCEPTION 'invite_self'; END IF;
  IF EXISTS (SELECT 1 FROM public.coach_links l WHERE l.coach_id = i.coach_id AND l.client_id = v_uid) THEN RETURN i.coach_id; END IF;
  IF i.accepted_by IS NOT NULL THEN RAISE EXCEPTION 'invite_used'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'invite_expired'; END IF;
  IF (SELECT count(*) FROM public.coach_links WHERE coach_id = i.coach_id) >= 500 THEN RAISE EXCEPTION 'coach_full'; END IF;
  INSERT INTO public.coach_links (coach_id, client_id) VALUES (i.coach_id, v_uid) ON CONFLICT DO NOTHING;
  UPDATE public.coach_invites SET accepted_by = v_uid, accepted_at = now() WHERE id = i.id;
  RETURN i.coach_id;
END $$;
REVOKE ALL ON FUNCTION public.accept_coach_invite(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_coach_invite(text) TO authenticated;

-- People I coach (names + emails are shared with the coach once the client accepts).
CREATE OR REPLACE FUNCTION public.my_clients()
RETURNS TABLE (client_id uuid, name text, email text, timezone text, can_edit_goals boolean, since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.client_id, public.coach_display_name(l.client_id), u.email::text, coalesce(p.timezone, 'UTC'), l.can_edit_goals, l.created_at
  FROM public.coach_links l
  JOIN auth.users u ON u.id = l.client_id
  LEFT JOIN public.user_profiles p ON p.id = l.client_id
  WHERE l.coach_id = auth.uid()
  ORDER BY 2
$$;
REVOKE ALL ON FUNCTION public.my_clients() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_clients() TO authenticated;

-- People who can see my logs.
CREATE OR REPLACE FUNCTION public.my_coaches()
RETURNS TABLE (coach_id uuid, name text, can_edit_goals boolean, since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.coach_id, public.coach_display_name(l.coach_id), l.can_edit_goals, l.created_at
  FROM public.coach_links l
  WHERE l.client_id = auth.uid()
  ORDER BY l.created_at
$$;
REVOKE ALL ON FUNCTION public.my_coaches() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_coaches() TO authenticated;

-- Client toggles whether a coach may change their targets.
CREATE OR REPLACE FUNCTION public.set_coach_can_edit_goals(p_coach uuid, p_allowed boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.coach_links SET can_edit_goals = p_allowed WHERE coach_id = p_coach AND client_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.set_coach_can_edit_goals(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_coach_can_edit_goals(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_coach_messages_read() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  UPDATE public.coach_messages SET read_at = now() WHERE client_id = auth.uid() AND read_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.mark_coach_messages_read() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mark_coach_messages_read() TO authenticated;
--> statement-breakpoint
-- ---------------------------------------------------------------- daily tips
-- Everyone who already turned on notifications gets the daily motivation push at 08:30 local
-- (they can switch it off in Reminders). Later runs skip users who already have one.
INSERT INTO public.reminders (user_id, title, body, time_of_day, timezone, kind, skip_if_logged)
SELECT DISTINCT ON (s.user_id) s.user_id, 'Daily motivation', NULL, '08:30', coalesce(p.timezone, 'UTC'), 'daily_tip', false
FROM public.push_subscriptions s
LEFT JOIN public.user_profiles p ON p.id = s.user_id
WHERE NOT EXISTS (SELECT 1 FROM public.reminders r WHERE r.user_id = s.user_id AND r.kind = 'daily_tip');
