-- Portion accuracy tables: owner isolation, owner FK to meals, cascade on meal delete.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'pa@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'pb@example.com');
set local role authenticated;
create temp table t_m (k text primary key, v uuid) on commit drop;
grant all on t_m to authenticated;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
with m as (insert into public.meals (name) values ('Rice bowl') returning id) insert into t_m select 'meal', id from m;
insert into public.portion_samples (meal_id, item_name, category, ai_g) select v, 'White rice', 'grain', 150 from t_m;
insert into public.portion_samples (meal_id, item_name, ai_g) select v, '__total__', 150 from t_m;
insert into public.portion_memory (name_key, grams) values ('white rice', 180);
-- upsert by (user, meal, item)
insert into public.portion_samples (meal_id, item_name, actual_g) select v, 'White rice', 172 from t_m
  on conflict (user_id, meal_id, item_name) do update set actual_g = excluded.actual_g;
do $$ begin
  assert (select actual_g from public.portion_samples where item_name = 'White rice') = 172, 'upsert actual';
  assert (select ai_g from public.portion_samples where item_name = 'White rice') = 150, 'ai kept';
end $$;

-- Bob sees nothing and cannot attach to Alice's meal
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$
declare ok boolean := false;
begin
  assert (select count(*) from public.portion_samples) = 0, 'bob cannot read samples';
  assert (select count(*) from public.portion_memory) = 0, 'bob cannot read memory';
  begin
    insert into public.portion_samples (meal_id, item_name, ai_g) select v, 'x', 1 from t_m;
  exception when foreign_key_violation then ok := true; end;
  assert ok, 'cannot attach a sample to a foreign meal';
  update public.portion_samples set actual_g = 1;
  delete from public.portion_memory;
end $$;

-- Alice: data intact; deleting the meal cascades its samples
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  assert (select actual_g from public.portion_samples where item_name = 'White rice') = 172, 'bob update had no effect';
  assert (select count(*) from public.portion_memory) = 1, 'bob delete had no effect';
  delete from public.meals where name = 'Rice bowl';
  assert (select count(*) from public.portion_samples) = 0, 'samples cascade with meal';
end $$;

select 'PORTION DB TESTS PASSED' as result;
rollback;
