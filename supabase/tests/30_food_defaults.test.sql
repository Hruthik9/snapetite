-- Food defaults: owner isolation, owner FK to food_products, one product per term, cascade on delete.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a2', 'da@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'db@example.com');
set local role authenticated;
create temp table t_p (k text primary key, v uuid) on commit drop;
grant all on t_p to authenticated;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
with p as (insert into public.food_products (name) values ('Gold Standard Whey') returning id) insert into t_p select 'w1', id from p;
with p as (insert into public.food_products (name) values ('Impact Whey') returning id) insert into t_p select 'w2', id from p;
insert into public.food_defaults (term_key, product_id) select 'whey protein', v from t_p where k = 'w1';
-- re-pointing the same term replaces the default (one product per term)
insert into public.food_defaults (term_key, product_id) select 'whey protein', v from t_p where k = 'w2'
  on conflict (user_id, term_key) do update set product_id = excluded.product_id;
do $$ begin
  assert (select count(*) from public.food_defaults) = 1, 'one row per term';
  assert (select product_id from public.food_defaults) = (select v from t_p where k = 'w2'), 'repointed';
end $$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$
declare ok boolean := false;
begin
  assert (select count(*) from public.food_defaults) = 0, 'bob cannot read defaults';
  begin
    insert into public.food_defaults (term_key, product_id) select 'milk', v from t_p where k = 'w1';
  exception when foreign_key_violation then ok := true; end;
  assert ok, 'cannot point a default at a foreign product';
  delete from public.food_defaults;
end $$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  assert (select count(*) from public.food_defaults) = 1, 'bob delete had no effect';
  delete from public.food_products where name = 'Impact Whey';
  assert (select count(*) from public.food_defaults) = 0, 'default removed with its product';
end $$;

select 'FOOD DEFAULTS DB TESTS PASSED' as result;
rollback;
