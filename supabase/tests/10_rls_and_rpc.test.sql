-- Integration test for RLS isolation and transactional RPCs.
-- Run with: npm run test:db   (applies stub + migrations to a scratch database first)
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com');

do $$ begin
  assert (select count(*) from public.user_profiles) = 2, 'profiles bootstrapped by trigger';
  assert (select count(*) from public.user_preferences) = 2, 'preferences bootstrapped by trigger';
end $$;

set local role authenticated;

-- ============================ Alice saves a verified product
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
create temp table t_ids (k text primary key, v text) on commit drop;
grant all on t_ids to authenticated;

insert into t_ids select 'p1', (public.save_product('{
  "product": {"name": "Protein Yogurt", "brand": "Acme", "fingerprint": "acme protein yogurt"},
  "nutrition": {"serving_size": 170, "serving_unit": "g", "serving_size_g": 170, "energy_kcal": 130,
                "protein_g": 17, "carbs_g": 9, "fat_g": 3, "source_code": "user_verified", "verification": "verified"},
  "barcodes": [{"gtin": "00012345678905", "raw_value": "012345678905", "format": "UPC_A"}]
}'::jsonb)) ->> 'product_id';

do $$
declare v_pid uuid := (select v::uuid from t_ids where k = 'p1');
begin
  assert (select version from public.product_nutrition where product_id = v_pid) = 1, 'v1';
  assert (select count(*) from public.product_nutrition_versions where product_id = v_pid) = 1, 'history v1';
  assert (select count(*) from public.saved_foods where product_id = v_pid) = 1, 'in library';
end $$;

-- log 85 g (snapshot computed by the TS engine; here supplied directly)
do $$
declare v_pid uuid := (select v::uuid from t_ids where k = 'p1'); r jsonb;
begin
  r := public.log_food(jsonb_build_object(
    'log', jsonb_build_object('client_id', '11111111-1111-1111-1111-111111111111', 'log_date', '2026-11-01',
            'meal_type', 'breakfast', 'product_id', v_pid, 'display_name', 'Protein Yogurt',
            'quantity', 85, 'unit', 'g', 'quantity_g', 85),
    'snapshot', jsonb_build_object('nutrition_version', 1, 'source_code', 'user_verified', 'verification', 'verified',
            'basis', '{"per":"serving"}'::jsonb, 'energy_kcal', 65, 'protein_g', 8.5, 'carbs_g', 4.5, 'fat_g', 1.5)));
  assert (r ->> 'duplicate')::boolean = false, 'first log inserted';
  -- replay of the same offline entry is idempotent
  r := public.log_food(jsonb_build_object(
    'log', jsonb_build_object('client_id', '11111111-1111-1111-1111-111111111111', 'log_date', '2026-11-01',
            'meal_type', 'breakfast', 'display_name', 'Protein Yogurt', 'quantity', 85, 'unit', 'g'),
    'snapshot', jsonb_build_object('basis', '{}'::jsonb)));
  assert (r ->> 'duplicate')::boolean = true, 'replay detected';
  assert (select count(*) from public.food_logs) = 1, 'no duplicate log';
  assert (select use_count from public.saved_foods where product_id = v_pid) = 1, 'use count';
end $$;

-- silent overwrite of verified profile is refused
do $$
declare v_pid uuid := (select v::uuid from t_ids where k = 'p1'); ok boolean := false;
begin
  begin
    perform public.save_product(jsonb_build_object('product_id', v_pid,
      'product', '{"name":"Protein Yogurt","brand":"Acme"}'::jsonb,
      'nutrition', '{"serving_size":170,"serving_unit":"g","energy_kcal":140,"protein_g":20,"source_code":"user_verified","verification":"verified"}'::jsonb));
  exception when others then
    ok := sqlerrm = 'version_conflict';
  end;
  assert ok, 'version_conflict raised';
end $$;

-- explicit edit with expected_version succeeds, history grows, old diary snapshot untouched
do $$
declare v_pid uuid := (select v::uuid from t_ids where k = 'p1'); r jsonb;
begin
  r := public.save_product(jsonb_build_object('product_id', v_pid, 'expected_version', 1,
      'product', '{"name":"Protein Yogurt","brand":"Acme"}'::jsonb,
      'nutrition', '{"serving_size":170,"serving_unit":"g","serving_size_g":170,"energy_kcal":140,"protein_g":20,"carbs_g":9,"fat_g":3,"source_code":"user_verified","verification":"verified","change_note":"new formula"}'::jsonb));
  assert (r ->> 'version')::int = 2, 'v2';
  assert (select count(*) from public.product_nutrition_versions where product_id = v_pid) = 2, 'history v2';
  assert (select protein_g from public.food_log_nutrition_snapshots) = 8.5, 'historical snapshot preserved';
  assert public.revert_product_nutrition(v_pid, 1) = 3, 'revert creates v3';
  assert (select protein_g from public.product_nutrition where product_id = v_pid) = 17, 'reverted values';
end $$;

-- history cannot be edited
do $$
declare ok boolean := false;
begin
  begin
    update public.product_nutrition_versions set change_note = 'tamper';
  exception when others then ok := true; end;
  -- either blocked by missing policy (0 rows) or by trigger
  assert ok or (select count(*) from public.product_nutrition_versions where change_note = 'tamper') = 0, 'immutable';
end $$;

-- copy & search & rate limit
do $$
begin
  assert public.copy_food_logs('2026-11-01', '2026-11-02') = 1, 'copied';
  assert (select count(*) from public.food_logs where log_date = '2026-11-02') = 1, 'copied row';
  assert (select count(*) from public.search_my_foods('yogurt', 10)) = 1, 'search hit';
  assert (select count(*) from public.search_my_foods('acme yog', 10)) = 1, 'search brand+name';
  assert (select count(*) from public.daily_nutrition_totals) = 2, 'daily view';
  assert public.check_rate_limit('test', 2, 60) and public.check_rate_limit('test', 2, 60), 'within limit';
  assert not public.check_rate_limit('test', 2, 60), 'limit exceeded';
end $$;

insert into storage.objects (bucket_id, name) values ('food-images', '00000000-0000-0000-0000-00000000000a/label.jpg');

-- ============================ Bob cannot see or touch Alice's data
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare v_pid uuid := (select v::uuid from t_ids where k = 'p1'); n int; ok boolean := false;
begin
  assert (select count(*) from public.food_products) = 0, 'bob sees no products';
  assert (select count(*) from public.food_logs) = 0, 'bob sees no logs';
  assert (select count(*) from public.food_log_nutrition_snapshots) = 0, 'bob sees no snapshots';
  assert (select count(*) from public.product_nutrition_versions) = 0, 'bob sees no history';
  assert (select count(*) from public.user_profiles) = 1, 'bob sees only own profile';
  assert (select count(*) from public.search_my_foods('', 50)) = 0, 'search isolated';
  assert (select count(*) from public.daily_nutrition_totals) = 0, 'view isolated';
  assert (select count(*) from storage.objects) = 0, 'storage isolated';

  update public.food_products set name = 'hacked' where id = v_pid;
  get diagnostics n = row_count;
  assert n = 0, 'cannot update alice product';
  delete from public.food_logs;
  get diagnostics n = row_count;
  assert n = 0, 'cannot delete alice logs';

  begin
    insert into public.product_barcodes (user_id, product_id, gtin, raw_value)
    values ('00000000-0000-0000-0000-00000000000b', v_pid, '00000000000017', '17');
  exception when foreign_key_violation then ok := true; end;
  assert ok, 'cannot attach to foreign product';

  ok := false;
  begin
    insert into public.food_products (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'spoof');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot insert as another user';

  ok := false;
  begin
    perform public.revert_product_nutrition(v_pid, 1);
  exception when others then ok := sqlerrm = 'version_not_found'; end;
  assert ok, 'cannot revert foreign product';

  -- same barcode is fine in Bob's own library
  perform public.save_product('{
    "product": {"name": "Bob Yogurt"},
    "nutrition": {"serving_size": 100, "serving_unit": "g", "energy_kcal": 60, "source_code": "open_food_facts", "verification": "database"},
    "barcodes": [{"gtin": "00012345678905"}]}'::jsonb);
  assert (select count(*) from public.food_products) = 1, 'bob product saved';
end $$;

-- Bob deletes his account
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.delete_my_account();
reset role;
do $$ begin
  assert (select count(*) from auth.users) = 1, 'bob removed';
  assert (select count(*) from public.food_products where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'cascade';
  assert (select count(*) from public.food_products where user_id = '00000000-0000-0000-0000-00000000000a') = 1, 'alice intact';
end $$;

select 'ALL DB TESTS PASSED' as result;
rollback;
