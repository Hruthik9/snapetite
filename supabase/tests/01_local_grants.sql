-- Supabase grants these by default; emulate for plain Postgres.
grant usage on schema public, extensions to anon, authenticated;
grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.coach_display_name(uuid) from authenticated;
