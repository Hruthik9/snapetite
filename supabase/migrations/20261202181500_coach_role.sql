-- Role gate for coach tools: disabled for regular users by default, enabled via onboarding,
-- Settings, or automatically for the primary owner account.
-- Idempotent: safe to paste into the Supabase SQL editor more than once.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS "is_coach" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
INSERT INTO public.user_profiles (id, is_coach)
SELECT u.id, true
FROM auth.users u
WHERE lower(u.email) = 'hruthik.mani23@gmail.com'
ON CONFLICT (id) DO UPDATE SET is_coach = true;
