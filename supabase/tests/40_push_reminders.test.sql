-- Push subscriptions + reminders: owner isolation and input checks.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a3', 'ra@example.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'rb@example.com');
set local role authenticated;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
insert into public.reminders (title, time_of_day, timezone, food_term) values ('Creatine', '09:00', 'America/Chicago', 'creatine');
insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://web.push.apple.com/abc', 'key', 'auth');
do $$
declare ok boolean;
begin
  ok := false;
  begin insert into public.reminders (title, time_of_day) values ('Bad', '25:00'); exception when check_violation then ok := true; end;
  assert ok, 'time must be HH:MM';
  ok := false;
  begin insert into public.reminders (title, time_of_day, days) values ('Bad', '09:00', '{7}'); exception when check_violation then ok := true; end;
  assert ok, 'days must be 0..6';
  ok := false;
  begin insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://insecure', 'k', 'a'); exception when check_violation then ok := true; end;
  assert ok, 'endpoint must be https';
end $$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b3';
do $$ begin
  assert (select count(*) from public.reminders) = 0, 'bob cannot read reminders';
  assert (select count(*) from public.push_subscriptions) = 0, 'bob cannot read subscriptions';
  update public.reminders set enabled = false;
  delete from public.push_subscriptions;
end $$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
do $$ begin
  assert (select enabled from public.reminders where title = 'Creatine'), 'bob update had no effect';
  assert (select count(*) from public.push_subscriptions) = 1, 'bob delete had no effect';
end $$;

select 'PUSH/REMINDER DB TESTS PASSED' as result;
rollback;
