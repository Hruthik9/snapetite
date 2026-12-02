-- Coaching: invites, links, messages and the daily-tip backfill.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c5', 'coach@example.com'),
  ('00000000-0000-0000-0000-0000000000d5', 'client@example.com'),
  ('00000000-0000-0000-0000-0000000000e5', 'stranger@example.com');
set local role authenticated;

-- coach creates invites
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c5';
insert into public.coach_invites (code, label) values ('invitecodeAAAA1', 'Client D');
insert into public.coach_invites (code, expires_at) values ('invitecodeOLD01', now() - interval '1 day');
do $$
declare ok boolean;
begin
  assert (select status from public.preview_coach_invite('invitecodeAAAA1')) = 'self', 'own invite previews as self';
  ok := false;
  begin perform public.accept_coach_invite('invitecodeAAAA1'); exception when others then ok := sqlerrm = 'invite_self'; end;
  assert ok, 'cannot accept own invite';
  ok := false;
  begin insert into public.coach_invites (code, accepted_by) values ('invitecodeBAD01', auth.uid()); exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot insert pre-accepted invite';
  ok := false;
  begin insert into public.coach_links (coach_id, client_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000d5'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'coach cannot create a link directly';
  ok := false;
  begin insert into public.coach_messages (client_id, body) values ('00000000-0000-0000-0000-0000000000d5', 'hi'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'no messages before the client accepts';
end $$;

-- stranger cannot see invites; client previews + accepts
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e5';
do $$ begin
  assert (select count(*) from public.coach_invites) = 0, 'invites are private to the coach';
  assert (select status from public.preview_coach_invite('nope-nope-nope-1')) = 'invalid', 'unknown code';
end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d5';
do $$
declare ok boolean;
begin
  assert (select status from public.preview_coach_invite('invitecodeAAAA1')) = 'ok', 'valid invite';
  assert (select coach_name from public.preview_coach_invite('invitecodeAAAA1')) = 'coach', 'shows coach name';
  assert (select status from public.preview_coach_invite('invitecodeOLD01')) = 'expired', 'expired invite';
  ok := false;
  begin perform public.accept_coach_invite('invitecodeOLD01'); exception when others then ok := sqlerrm = 'invite_expired'; end;
  assert ok, 'expired invite rejected';
  assert public.accept_coach_invite('invitecodeAAAA1') = '00000000-0000-0000-0000-0000000000c5', 'accept returns coach';
  assert public.accept_coach_invite('invitecodeAAAA1') = '00000000-0000-0000-0000-0000000000c5', 'accept is idempotent for the same client';
  assert (select count(*) from public.my_coaches()) = 1, 'client sees coach';
  assert (select count(*) from public.coach_links) = 1, 'client sees link';
end $$;

-- used invite cannot be reused by someone else
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e5';
do $$
declare ok boolean;
begin
  assert (select status from public.preview_coach_invite('invitecodeAAAA1')) = 'used', 'used invite';
  ok := false;
  begin perform public.accept_coach_invite('invitecodeAAAA1'); exception when others then ok := sqlerrm = 'invite_used'; end;
  assert ok, 'used invite rejected';
  assert (select count(*) from public.coach_links) = 0, 'stranger sees no links';
  assert (select count(*) from public.my_clients()) = 0, 'stranger has no clients';
end $$;

-- coach sees client, sends a message
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c5';
insert into public.coach_messages (client_id, body) values ('00000000-0000-0000-0000-0000000000d5', 'Great protein today');
do $$
declare ok boolean;
begin
  assert (select email from public.my_clients()) = 'client@example.com', 'coach sees client email';
  assert (select can_edit_goals from public.my_clients()), 'goal edits allowed by default';
  ok := false;
  begin insert into public.coach_messages (client_id, body) values ('00000000-0000-0000-0000-0000000000e5', 'spam'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot message a non-client';
  ok := false;
  begin perform public.coach_display_name(auth.uid()); exception when insufficient_privilege then ok := true; end;
  assert ok, 'name helper is not callable directly';
  -- coach still cannot read the client's own tables through RLS
  assert (select count(*) from public.food_logs where user_id = '00000000-0000-0000-0000-0000000000d5') = 0, 'no RLS read of client logs';
  assert (select count(*) from public.user_profiles where id = '00000000-0000-0000-0000-0000000000d5') = 0, 'no RLS read of client profile';
end $$;

-- client reads + marks read, turns off goal edits, then removes the coach
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d5';
do $$ begin
  assert (select count(*) from public.coach_messages where read_at is null) = 1, 'client sees unread note';
  assert public.mark_coach_messages_read() = 1, 'marks one read';
  perform public.set_coach_can_edit_goals('00000000-0000-0000-0000-0000000000c5', false);
  assert not (select can_edit_goals from public.my_coaches()), 'client switched off goal edits';
  update public.coach_messages set body = 'tampered';
  assert (select body from public.coach_messages) = 'Great protein today', 'client cannot edit messages';
  delete from public.coach_links;
  assert (select count(*) from public.my_coaches()) = 0, 'client removed coach';
end $$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c5';
do $$
declare ok boolean;
begin
  assert (select count(*) from public.my_clients()) = 0, 'coach lost access';
  ok := false;
  begin insert into public.coach_messages (client_id, body) values ('00000000-0000-0000-0000-0000000000d5', 'still there?'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'no messages after removal';
  ok := false;
  begin insert into public.reminders (title, time_of_day, kind) values ('x', '08:00', 'bogus'); exception when check_violation then ok := true; end;
  assert ok, 'reminder kind is checked';
end $$;

select 'COACH DB TESTS PASSED' as result;
rollback;
