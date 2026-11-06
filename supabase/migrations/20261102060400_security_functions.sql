-- =====================================================================
-- Security, integrity, triggers and RPC functions.
-- Hand-written: RLS, storage policies, versioning and transactional RPCs.
-- All RPCs are SECURITY INVOKER (RLS applies) unless noted.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- seed sources
insert into public.nutrition_sources (code, name, priority, url, license) values
  ('user_verified',      'Your verified label',          1, null, null),
  ('manufacturer_label', 'Manufacturer nutrition label', 2, null, null),
  ('usda',               'USDA FoodData Central',        3, 'https://fdc.nal.usda.gov', 'CC0 1.0'),
  ('open_food_facts',    'Open Food Facts',              4, 'https://world.openfoodfacts.org', 'ODbL'),
  ('other_db',           'Other licensed database',      5, null, null),
  ('user_entered',       'Entered by you',               6, null, null),
  ('ai_estimate',        'AI estimate',                  7, null, null)
on conflict (code) do nothing;

-- ---------------------------------------------------------------- integrity
-- Composite keys guarantee a child row can only point at a parent owned by the same user,
-- independently of RLS.
do $$
begin
  alter table public.food_products drop constraint if exists food_products_id_user_uq cascade;
  alter table public.meals drop constraint if exists meals_id_user_uq cascade;
  alter table public.recipes drop constraint if exists recipes_id_user_uq cascade;
  alter table public.food_logs drop constraint if exists food_logs_id_user_uq cascade;
  alter table public.food_images drop constraint if exists food_images_id_user_uq cascade;
  alter table public.scan_history drop constraint if exists scan_history_id_user_uq cascade;

  alter table public.food_products add constraint food_products_id_user_uq unique (id, user_id);
  alter table public.meals add constraint meals_id_user_uq unique (id, user_id);
  alter table public.recipes add constraint recipes_id_user_uq unique (id, user_id);
  alter table public.food_logs add constraint food_logs_id_user_uq unique (id, user_id);
  alter table public.food_images add constraint food_images_id_user_uq unique (id, user_id);
  alter table public.scan_history add constraint scan_history_id_user_uq unique (id, user_id);

  alter table public.product_barcodes drop constraint if exists product_barcodes_owner_fk cascade;
  alter table public.product_barcodes drop constraint if exists product_barcodes_product_id_food_products_id_fk cascade;
  alter table public.product_barcodes add constraint product_barcodes_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete cascade;

  alter table public.product_nutrition drop constraint if exists product_nutrition_owner_fk cascade;
  alter table public.product_nutrition drop constraint if exists product_nutrition_product_id_food_products_id_fk cascade;
  alter table public.product_nutrition add constraint product_nutrition_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete cascade;

  alter table public.product_nutrition_versions drop constraint if exists pnv_owner_fk cascade;
  alter table public.product_nutrition_versions drop constraint if exists product_nutrition_versions_product_id_food_products_id_fk cascade;
  alter table public.product_nutrition_versions add constraint pnv_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete cascade;

  alter table public.saved_foods drop constraint if exists saved_foods_owner_fk cascade;
  alter table public.saved_foods drop constraint if exists saved_foods_product_id_food_products_id_fk cascade;
  alter table public.saved_foods add constraint saved_foods_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete cascade;

  alter table public.meal_items drop constraint if exists meal_items_owner_fk cascade;
  alter table public.meal_items drop constraint if exists meal_items_meal_id_meals_id_fk cascade;
  alter table public.meal_items add constraint meal_items_owner_fk
    foreign key (meal_id, user_id) references public.meals (id, user_id) on delete cascade;

  alter table public.meal_items drop constraint if exists meal_items_product_owner_fk cascade;
  alter table public.meal_items drop constraint if exists meal_items_product_id_food_products_id_fk cascade;
  alter table public.meal_items add constraint meal_items_product_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete set null (product_id);

  alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_owner_fk cascade;
  alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_recipe_id_recipes_id_fk cascade;
  alter table public.recipe_ingredients add constraint recipe_ingredients_owner_fk
    foreign key (recipe_id, user_id) references public.recipes (id, user_id) on delete cascade;

  alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_product_owner_fk cascade;
  alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_product_id_food_products_id_fk cascade;
  alter table public.recipe_ingredients add constraint recipe_ingredients_product_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete set null (product_id);

  alter table public.food_log_nutrition_snapshots drop constraint if exists flns_owner_fk cascade;
  alter table public.food_log_nutrition_snapshots drop constraint if exists food_log_nutrition_snapshots_food_log_id_food_logs_id_fk cascade;
  alter table public.food_log_nutrition_snapshots add constraint flns_owner_fk
    foreign key (food_log_id, user_id) references public.food_logs (id, user_id) on delete cascade;

  alter table public.food_logs drop constraint if exists food_logs_product_owner_fk cascade;
  alter table public.food_logs drop constraint if exists food_logs_product_id_food_products_id_fk cascade;
  alter table public.food_logs add constraint food_logs_product_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete set null (product_id);

  alter table public.food_logs drop constraint if exists food_logs_recipe_owner_fk cascade;
  alter table public.food_logs drop constraint if exists food_logs_recipe_id_recipes_id_fk cascade;
  alter table public.food_logs add constraint food_logs_recipe_owner_fk
    foreign key (recipe_id, user_id) references public.recipes (id, user_id) on delete set null (recipe_id);

  alter table public.food_logs drop constraint if exists food_logs_meal_owner_fk cascade;
  alter table public.food_logs drop constraint if exists food_logs_meal_id_meals_id_fk cascade;
  alter table public.food_logs add constraint food_logs_meal_owner_fk
    foreign key (meal_id, user_id) references public.meals (id, user_id) on delete set null (meal_id);

  alter table public.food_images drop constraint if exists food_images_product_owner_fk cascade;
  alter table public.food_images drop constraint if exists food_images_product_id_food_products_id_fk cascade;
  alter table public.food_images add constraint food_images_product_owner_fk
    foreign key (product_id, user_id) references public.food_products (id, user_id) on delete set null (product_id);

  alter table public.scan_history drop constraint if exists scan_history_image_owner_fk cascade;
  alter table public.scan_history drop constraint if exists scan_history_image_id_food_images_id_fk cascade;
  alter table public.scan_history add constraint scan_history_image_owner_fk
    foreign key (image_id, user_id) references public.food_images (id, user_id) on delete set null (image_id);

  alter table public.scan_history drop constraint if exists scan_history_product_owner_fk cascade;
  alter table public.scan_history drop constraint if exists scan_history_matched_product_id_food_products_id_fk cascade;
  alter table public.scan_history add constraint scan_history_product_owner_fk
    foreign key (matched_product_id, user_id) references public.food_products (id, user_id) on delete set null (matched_product_id);

  alter table public.meals drop constraint if exists meals_image_owner_fk cascade;
  alter table public.meals drop constraint if exists meals_image_id_food_images_id_fk cascade;
  alter table public.meals drop constraint if exists meals_scan_id_scan_history_id_fk cascade;
  alter table public.meals add constraint meals_image_owner_fk
    foreign key (image_id, user_id) references public.food_images (id, user_id) on delete set null (image_id);

  alter table public.recipes drop constraint if exists recipes_image_owner_fk cascade;
  alter table public.recipes drop constraint if exists recipes_image_id_food_images_id_fk cascade;
  alter table public.recipes add constraint recipes_image_owner_fk
    foreign key (image_id, user_id) references public.food_images (id, user_id) on delete set null (image_id);

  -- value sanity
  alter table public.food_logs drop constraint if exists food_logs_quantity_pos;
  alter table public.food_logs add constraint food_logs_quantity_pos check (quantity > 0);

  alter table public.water_logs drop constraint if exists water_logs_amount_pos;
  alter table public.water_logs add constraint water_logs_amount_pos check (amount_ml > 0 and amount_ml <= 10000);

  alter table public.weight_logs drop constraint if exists weight_logs_range;
  alter table public.weight_logs add constraint weight_logs_range check (weight_kg between 20 and 500);

  alter table public.product_nutrition drop constraint if exists product_nutrition_serving_pos;
  alter table public.product_nutrition add constraint product_nutrition_serving_pos check (serving_size > 0);

  alter table public.recipes drop constraint if exists recipes_servings_pos;
  alter table public.recipes add constraint recipes_servings_pos check (servings > 0);

  alter table public.product_barcodes drop constraint if exists product_barcodes_gtin_fmt;
  alter table public.product_barcodes add constraint product_barcodes_gtin_fmt check (gtin ~ '^[0-9]{14}$');
end $$;

-- search indexes
create index if not exists food_products_name_trgm on public.food_products
  using gin ((lower(name || ' ' || coalesce(brand, ''))) extensions.gin_trgm_ops);
create index if not exists recipes_name_trgm on public.recipes using gin (lower(name) extensions.gin_trgm_ops);
create index if not exists saved_foods_user_use_idx on public.saved_foods (user_id, use_count desc);

-- ---------------------------------------------------------------- updated_at
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['user_profiles','user_preferences','food_products','product_nutrition',
                           'meals','recipes','food_logs','food_log_nutrition_snapshots']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- nutrition versioning
create or replace function public.bump_nutrition_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end $$;

drop trigger if exists product_nutrition_bump_version on public.product_nutrition;
create trigger product_nutrition_bump_version
  before update on public.product_nutrition
  for each row execute function public.bump_nutrition_version();

create or replace function public.record_nutrition_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.product_nutrition_versions (user_id, product_id, version, data, change_note)
  values (new.user_id, new.product_id, new.version,
          to_jsonb(new) - 'id' - 'user_id' - 'created_at' - 'updated_at', new.change_note);
  return new;
end $$;

drop trigger if exists product_nutrition_record_version on public.product_nutrition;
create trigger product_nutrition_record_version
  after insert or update on public.product_nutrition
  for each row execute function public.record_nutrition_version();

-- history is append-only for clients
create or replace function public.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'immutable_history' using errcode = 'P0001';
end $$;

drop trigger if exists pnv_immutable on public.product_nutrition_versions;
create trigger pnv_immutable before update on public.product_nutrition_versions
  for each row execute function public.forbid_mutation();

-- ---------------------------------------------------------------- new user bootstrap
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- RLS
do $$
declare t text;
begin
  foreach t in array array['nutrition_goals','food_products','product_barcodes','product_nutrition',
    'product_nutrition_versions','saved_foods','food_images','scan_history','meals','meal_items',
    'recipes','recipe_ingredients','food_logs','food_log_nutrition_snapshots','water_logs',
    'weight_logs','body_measurements','activity_logs','user_preferences']
  loop
    execute format('alter table public.%I alter column user_id set default auth.uid()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists "%s_owner_select" on public.%I', t, t);
    execute format('drop policy if exists "%s_owner_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_owner_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_owner_delete" on public.%I', t, t);
    execute format($p$create policy "%s_owner_select" on public.%I for select to authenticated
                      using (user_id = (select auth.uid()))$p$, t, t);
    execute format($p$create policy "%s_owner_insert" on public.%I for insert to authenticated
                      with check (user_id = (select auth.uid()))$p$, t, t);
    execute format($p$create policy "%s_owner_update" on public.%I for update to authenticated
                      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t, t);
    execute format($p$create policy "%s_owner_delete" on public.%I for delete to authenticated
                      using (user_id = (select auth.uid()))$p$, t, t);
  end loop;
end $$;

-- version history: no client updates/deletes (inserts only by trigger as invoker; product delete cascades)
drop policy if exists "product_nutrition_versions_owner_update" on public.product_nutrition_versions;

alter table public.user_profiles enable row level security;
alter table public.user_profiles force row level security;
drop policy if exists "user_profiles_owner_select" on public.user_profiles;
create policy "user_profiles_owner_select" on public.user_profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists "user_profiles_owner_insert" on public.user_profiles;
create policy "user_profiles_owner_insert" on public.user_profiles for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists "user_profiles_owner_update" on public.user_profiles;
create policy "user_profiles_owner_update" on public.user_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter table public.nutrition_sources enable row level security;
drop policy if exists "nutrition_sources_read" on public.nutrition_sources;
create policy "nutrition_sources_read" on public.nutrition_sources for select to authenticated using (true);

alter table public.api_rate_limits enable row level security; -- no policies: RPC only

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('food-images', 'food-images', false, 8388608,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

drop policy if exists "food_images_owner_select" on storage.objects;
create policy "food_images_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "food_images_owner_insert" on storage.objects;
create policy "food_images_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "food_images_owner_update" on storage.objects;
create policy "food_images_owner_update" on storage.objects for update to authenticated
  using (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "food_images_owner_delete" on storage.objects;
create policy "food_images_owner_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- rate limiting
-- Key is always scoped to the caller, so a user can only consume their own budget.
create or replace function public.check_rate_limit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_window timestamptz;
  v_count int;
begin
  if v_uid is null then return false; end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.api_rate_limits (key, window_start, count)
  values (v_uid::text || ':' || p_bucket, v_window, 1)
  on conflict (key, window_start) do update set count = public.api_rate_limits.count + 1
  returning count into v_count;
  -- opportunistic cleanup
  if random() < 0.01 then
    delete from public.api_rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_count <= p_limit;
end $$;
revoke all on function public.check_rate_limit(text, int, int) from public, anon;
grant execute on function public.check_rate_limit(text, int, int) to authenticated;

-- ---------------------------------------------------------------- save_product
-- Creates or updates a product, its current nutrition (versioned by trigger),
-- barcodes and library membership in one transaction.
-- Refuses to overwrite a verified profile unless the caller echoes its current version.
create or replace function public.save_product(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_pid uuid := nullif(p ->> 'product_id', '')::uuid;
  v_prod public.food_products;
  v_nut public.product_nutrition;
  v_existing public.product_nutrition;
  v_bc jsonb;
  v_owner uuid;
  v_version int;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  v_prod := jsonb_populate_record(null::public.food_products, p -> 'product');
  v_nut  := jsonb_populate_record(null::public.product_nutrition, p -> 'nutrition');

  if v_pid is null then
    insert into food_products (user_id, name, brand, category, flavor, kind, package_size, package_unit,
                               ingredients_text, allergens, image_path, external_image_url, fingerprint, ocr_text)
    values (v_uid, v_prod.name, v_prod.brand, v_prod.category, v_prod.flavor, coalesce(v_prod.kind, 'product'),
            v_prod.package_size, v_prod.package_unit, v_prod.ingredients_text, v_prod.allergens,
            v_prod.image_path, v_prod.external_image_url, v_prod.fingerprint, v_prod.ocr_text)
    returning id into v_pid;
  else
    update food_products set
      name = v_prod.name, brand = v_prod.brand, category = v_prod.category, flavor = v_prod.flavor,
      kind = coalesce(v_prod.kind, kind), package_size = v_prod.package_size, package_unit = v_prod.package_unit,
      ingredients_text = v_prod.ingredients_text, allergens = v_prod.allergens,
      image_path = coalesce(v_prod.image_path, image_path),
      external_image_url = coalesce(v_prod.external_image_url, external_image_url),
      fingerprint = v_prod.fingerprint, ocr_text = coalesce(v_prod.ocr_text, ocr_text), archived_at = null
    where id = v_pid;
    if not found then raise exception 'product_not_found' using errcode = 'P0002'; end if;
  end if;

  if p ? 'nutrition' then
    select * into v_existing from product_nutrition where product_id = v_pid for update;
    if found then
      if v_existing.verification = 'verified'
         and coalesce((p ->> 'expected_version')::int, -1) <> v_existing.version then
        raise exception 'version_conflict' using errcode = 'P0001',
          detail = format('current version is %s', v_existing.version);
      end if;
      update product_nutrition set
        serving_size = v_nut.serving_size, serving_unit = v_nut.serving_unit, serving_label = v_nut.serving_label,
        serving_size_g = v_nut.serving_size_g, serving_size_ml = v_nut.serving_size_ml,
        servings_per_container = v_nut.servings_per_container, density_g_per_ml = v_nut.density_g_per_ml,
        portions = coalesce(v_nut.portions, '[]'::jsonb),
        energy_kcal = v_nut.energy_kcal, protein_g = v_nut.protein_g, carbs_g = v_nut.carbs_g, fat_g = v_nut.fat_g,
        sat_fat_g = v_nut.sat_fat_g, trans_fat_g = v_nut.trans_fat_g, cholesterol_mg = v_nut.cholesterol_mg,
        sodium_mg = v_nut.sodium_mg, fiber_g = v_nut.fiber_g, sugars_g = v_nut.sugars_g,
        added_sugars_g = v_nut.added_sugars_g, vitamin_d_mcg = v_nut.vitamin_d_mcg, calcium_mg = v_nut.calcium_mg,
        iron_mg = v_nut.iron_mg, potassium_mg = v_nut.potassium_mg, alcohol_g = v_nut.alcohol_g,
        per_100 = v_nut.per_100, per_100_basis = v_nut.per_100_basis,
        source_code = v_nut.source_code, source_record_id = v_nut.source_record_id, source_url = v_nut.source_url,
        retrieved_at = v_nut.retrieved_at, verification = v_nut.verification, confidence = v_nut.confidence,
        completeness = v_nut.completeness, change_note = v_nut.change_note
      where product_id = v_pid
      returning version into v_version;
    else
      insert into product_nutrition (user_id, product_id, serving_size, serving_unit, serving_label, serving_size_g,
        serving_size_ml, servings_per_container, density_g_per_ml, portions, energy_kcal, protein_g, carbs_g, fat_g,
        sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg, fiber_g, sugars_g, added_sugars_g, vitamin_d_mcg,
        calcium_mg, iron_mg, potassium_mg, alcohol_g, per_100, per_100_basis, source_code, source_record_id,
        source_url, retrieved_at, verification, confidence, completeness, change_note)
      values (v_uid, v_pid, v_nut.serving_size, v_nut.serving_unit, v_nut.serving_label, v_nut.serving_size_g,
        v_nut.serving_size_ml, v_nut.servings_per_container, v_nut.density_g_per_ml, coalesce(v_nut.portions, '[]'::jsonb),
        v_nut.energy_kcal, v_nut.protein_g, v_nut.carbs_g, v_nut.fat_g, v_nut.sat_fat_g, v_nut.trans_fat_g,
        v_nut.cholesterol_mg, v_nut.sodium_mg, v_nut.fiber_g, v_nut.sugars_g, v_nut.added_sugars_g,
        v_nut.vitamin_d_mcg, v_nut.calcium_mg, v_nut.iron_mg, v_nut.potassium_mg, v_nut.alcohol_g, v_nut.per_100,
        v_nut.per_100_basis, v_nut.source_code, v_nut.source_record_id, v_nut.source_url, v_nut.retrieved_at,
        v_nut.verification, v_nut.confidence, v_nut.completeness, v_nut.change_note)
      returning version into v_version;
    end if;
  else
    select version into v_version from product_nutrition where product_id = v_pid;
  end if;

  if coalesce((p ->> 'replace_barcodes')::boolean, false) then
    delete from product_barcodes
    where product_id = v_pid
      and gtin not in (select x ->> 'gtin' from jsonb_array_elements(coalesce(p -> 'barcodes', '[]')) x);
  end if;

  for v_bc in select * from jsonb_array_elements(coalesce(p -> 'barcodes', '[]'::jsonb)) loop
    select product_id into v_owner from product_barcodes where gtin = v_bc ->> 'gtin';
    if v_owner is null then
      insert into product_barcodes (user_id, product_id, gtin, raw_value, format)
      values (v_uid, v_pid, v_bc ->> 'gtin', coalesce(v_bc ->> 'raw_value', v_bc ->> 'gtin'), v_bc ->> 'format');
    elsif v_owner <> v_pid then
      if coalesce((p ->> 'reassign_barcodes')::boolean, false) then
        update product_barcodes set product_id = v_pid where gtin = v_bc ->> 'gtin';
      else
        raise exception 'barcode_in_use' using errcode = 'P0001', detail = v_owner::text;
      end if;
    end if;
  end loop;

  if coalesce((p ->> 'save_to_library')::boolean, true) then
    insert into saved_foods (user_id, product_id, default_quantity, default_unit)
    values (v_uid, v_pid, (p ->> 'default_quantity')::float8, p ->> 'default_unit')
    on conflict (user_id, product_id) do update set
      default_quantity = coalesce(excluded.default_quantity, saved_foods.default_quantity),
      default_unit = coalesce(excluded.default_unit, saved_foods.default_unit);
  end if;

  return jsonb_build_object('product_id', v_pid, 'version', v_version);
end $$;

-- ---------------------------------------------------------------- revert
create or replace function public.revert_product_nutrition(p_product_id uuid, p_version int) returns int
language plpgsql security invoker set search_path = public as $$
declare
  v_data jsonb;
  v_r public.product_nutrition;
  v_new int;
begin
  select data into v_data from product_nutrition_versions where product_id = p_product_id and version = p_version;
  if v_data is null then raise exception 'version_not_found' using errcode = 'P0002'; end if;
  v_r := jsonb_populate_record(null::public.product_nutrition, v_data);
  update product_nutrition set
    serving_size = v_r.serving_size, serving_unit = v_r.serving_unit, serving_label = v_r.serving_label,
    serving_size_g = v_r.serving_size_g, serving_size_ml = v_r.serving_size_ml,
    servings_per_container = v_r.servings_per_container, density_g_per_ml = v_r.density_g_per_ml,
    portions = v_r.portions, energy_kcal = v_r.energy_kcal, protein_g = v_r.protein_g, carbs_g = v_r.carbs_g,
    fat_g = v_r.fat_g, sat_fat_g = v_r.sat_fat_g, trans_fat_g = v_r.trans_fat_g, cholesterol_mg = v_r.cholesterol_mg,
    sodium_mg = v_r.sodium_mg, fiber_g = v_r.fiber_g, sugars_g = v_r.sugars_g, added_sugars_g = v_r.added_sugars_g,
    vitamin_d_mcg = v_r.vitamin_d_mcg, calcium_mg = v_r.calcium_mg, iron_mg = v_r.iron_mg,
    potassium_mg = v_r.potassium_mg, alcohol_g = v_r.alcohol_g, per_100 = v_r.per_100,
    per_100_basis = v_r.per_100_basis, source_code = v_r.source_code, source_record_id = v_r.source_record_id,
    source_url = v_r.source_url, retrieved_at = v_r.retrieved_at, verification = v_r.verification,
    confidence = v_r.confidence, completeness = v_r.completeness,
    change_note = format('Reverted to version %s', p_version)
  where product_id = p_product_id
  returning version into v_new;
  return v_new;
end $$;

-- ---------------------------------------------------------------- log_food (idempotent)
create or replace function public.log_food(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_log public.food_logs;
  v_snap public.food_log_nutrition_snapshots;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  v_log := jsonb_populate_record(null::public.food_logs, p -> 'log');
  v_snap := jsonb_populate_record(null::public.food_log_nutrition_snapshots, p -> 'snapshot');

  select id into v_id from food_logs where client_id = v_log.client_id;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'duplicate', true);
  end if;

  insert into food_logs (user_id, client_id, log_date, meal_type, logged_at, product_id, recipe_id, meal_id,
                         display_name, brand, quantity, unit, quantity_g, note)
  values (v_uid, v_log.client_id, v_log.log_date, v_log.meal_type, coalesce(v_log.logged_at, now()),
          v_log.product_id, v_log.recipe_id, v_log.meal_id, v_log.display_name, v_log.brand, v_log.quantity,
          v_log.unit, v_log.quantity_g, v_log.note)
  on conflict (user_id, client_id) do nothing
  returning id into v_id;

  if v_id is null then -- lost a race with a concurrent sync of the same entry
    select id into v_id from food_logs where client_id = v_log.client_id;
    return jsonb_build_object('id', v_id, 'duplicate', true);
  end if;

  insert into food_log_nutrition_snapshots (food_log_id, user_id, nutrition_version, source_code, verification, basis,
    energy_kcal, protein_g, carbs_g, fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg, fiber_g, sugars_g,
    added_sugars_g, vitamin_d_mcg, calcium_mg, iron_mg, potassium_mg, alcohol_g)
  values (v_id, v_uid, v_snap.nutrition_version, v_snap.source_code, v_snap.verification, v_snap.basis,
    v_snap.energy_kcal, v_snap.protein_g, v_snap.carbs_g, v_snap.fat_g, v_snap.sat_fat_g, v_snap.trans_fat_g,
    v_snap.cholesterol_mg, v_snap.sodium_mg, v_snap.fiber_g, v_snap.sugars_g, v_snap.added_sugars_g,
    v_snap.vitamin_d_mcg, v_snap.calcium_mg, v_snap.iron_mg, v_snap.potassium_mg, v_snap.alcohol_g);

  if v_log.product_id is not null then
    update saved_foods set use_count = use_count + 1, last_used_at = now()
    where product_id = v_log.product_id;
  end if;

  return jsonb_build_object('id', v_id, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------- update_food_log
create or replace function public.update_food_log(p_id uuid, p jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_log public.food_logs;
  v_snap public.food_log_nutrition_snapshots;
begin
  v_log := jsonb_populate_record(null::public.food_logs, p -> 'log');
  update food_logs set
    log_date = coalesce(v_log.log_date, log_date),
    meal_type = coalesce(v_log.meal_type, meal_type),
    quantity = coalesce(v_log.quantity, quantity),
    unit = coalesce(v_log.unit, unit),
    quantity_g = case when p -> 'log' ? 'quantity_g' then v_log.quantity_g else quantity_g end,
    note = case when p -> 'log' ? 'note' then v_log.note else note end
  where id = p_id;
  if not found then raise exception 'log_not_found' using errcode = 'P0002'; end if;

  if p ? 'snapshot' then
    v_snap := jsonb_populate_record(null::public.food_log_nutrition_snapshots, p -> 'snapshot');
    update food_log_nutrition_snapshots set
      nutrition_version = coalesce(v_snap.nutrition_version, nutrition_version),
      source_code = coalesce(v_snap.source_code, source_code),
      verification = coalesce(v_snap.verification, verification),
      basis = coalesce(v_snap.basis, basis),
      energy_kcal = v_snap.energy_kcal, protein_g = v_snap.protein_g, carbs_g = v_snap.carbs_g, fat_g = v_snap.fat_g,
      sat_fat_g = v_snap.sat_fat_g, trans_fat_g = v_snap.trans_fat_g, cholesterol_mg = v_snap.cholesterol_mg,
      sodium_mg = v_snap.sodium_mg, fiber_g = v_snap.fiber_g, sugars_g = v_snap.sugars_g,
      added_sugars_g = v_snap.added_sugars_g, vitamin_d_mcg = v_snap.vitamin_d_mcg, calcium_mg = v_snap.calcium_mg,
      iron_mg = v_snap.iron_mg, potassium_mg = v_snap.potassium_mg, alcohol_g = v_snap.alcohol_g
    where food_log_id = p_id;
  end if;
end $$;

-- ---------------------------------------------------------------- copy logs
create or replace function public.copy_food_logs(
  p_from_date date, p_to_date date, p_from_meal meal_type default null, p_to_meal meal_type default null
) returns int
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r record;
  v_new uuid;
  v_n int := 0;
begin
  for r in
    select l.*, s.nutrition_version, s.source_code, s.verification, s.basis, s.energy_kcal, s.protein_g, s.carbs_g,
           s.fat_g, s.sat_fat_g, s.trans_fat_g, s.cholesterol_mg, s.sodium_mg, s.fiber_g, s.sugars_g,
           s.added_sugars_g, s.vitamin_d_mcg, s.calcium_mg, s.iron_mg, s.potassium_mg, s.alcohol_g
    from food_logs l join food_log_nutrition_snapshots s on s.food_log_id = l.id
    where l.log_date = p_from_date and (p_from_meal is null or l.meal_type = p_from_meal)
    order by l.logged_at
  loop
    insert into food_logs (user_id, client_id, log_date, meal_type, product_id, recipe_id, meal_id,
                           display_name, brand, quantity, unit, quantity_g, note)
    values (v_uid, gen_random_uuid(), p_to_date, coalesce(p_to_meal, r.meal_type), r.product_id, r.recipe_id,
            r.meal_id, r.display_name, r.brand, r.quantity, r.unit, r.quantity_g, r.note)
    returning id into v_new;
    insert into food_log_nutrition_snapshots (food_log_id, user_id, nutrition_version, source_code, verification,
      basis, energy_kcal, protein_g, carbs_g, fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg, fiber_g,
      sugars_g, added_sugars_g, vitamin_d_mcg, calcium_mg, iron_mg, potassium_mg, alcohol_g)
    values (v_new, v_uid, r.nutrition_version, r.source_code, r.verification, r.basis, r.energy_kcal, r.protein_g,
      r.carbs_g, r.fat_g, r.sat_fat_g, r.trans_fat_g, r.cholesterol_mg, r.sodium_mg, r.fiber_g, r.sugars_g,
      r.added_sugars_g, r.vitamin_d_mcg, r.calcium_mg, r.iron_mg, r.potassium_mg, r.alcohol_g);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------- search
create or replace function public.search_my_foods(p_query text, p_limit int default 25)
returns table (
  product_id uuid, name text, brand text, image_path text, external_image_url text, kind text,
  is_saved boolean, is_favorite boolean, use_count int, last_used_at timestamptz,
  serving_size float8, serving_unit text, serving_label text, serving_size_g float8,
  energy_kcal float8, protein_g float8, carbs_g float8, fat_g float8,
  source_code text, verification verification_status, version int, score float4
)
language sql stable security invoker set search_path = public, extensions as $$
  select p.id, p.name, p.brand, p.image_path, p.external_image_url, p.kind,
         sf.product_id is not null, coalesce(sf.is_favorite, false), coalesce(sf.use_count, 0), sf.last_used_at,
         n.serving_size, n.serving_unit, n.serving_label, n.serving_size_g,
         n.energy_kcal, n.protein_g, n.carbs_g, n.fat_g, n.source_code, n.verification, n.version,
         case when coalesce(p_query, '') = '' then 0
              else similarity(lower(p.name || ' ' || coalesce(p.brand, '')), lower(p_query)) end as score
  from food_products p
  join product_nutrition n on n.product_id = p.id
  left join saved_foods sf on sf.product_id = p.id
  where p.archived_at is null
    and (coalesce(p_query, '') = ''
         or lower(p.name || ' ' || coalesce(p.brand, '')) like '%' || lower(p_query) || '%'
         or lower(p.name || ' ' || coalesce(p.brand, '')) % lower(p_query))
  order by (sf.product_id is not null) desc, coalesce(sf.is_favorite, false) desc,
           score desc, coalesce(sf.use_count, 0) desc, sf.last_used_at desc nulls last
  limit least(greatest(p_limit, 1), 100);
$$;

-- ---------------------------------------------------------------- daily totals
create or replace view public.daily_nutrition_totals with (security_invoker = true) as
select l.user_id, l.log_date,
  count(*)::int as entries,
  sum(s.energy_kcal) as energy_kcal, sum(s.protein_g) as protein_g, sum(s.carbs_g) as carbs_g,
  sum(s.fat_g) as fat_g, sum(s.fiber_g) as fiber_g, sum(s.sugars_g) as sugars_g, sum(s.sodium_mg) as sodium_mg,
  sum(s.sat_fat_g) as sat_fat_g, sum(s.added_sugars_g) as added_sugars_g,
  count(distinct l.meal_type)::int as meals_logged
from public.food_logs l
join public.food_log_nutrition_snapshots s on s.food_log_id = l.id
group by l.user_id, l.log_date;

-- ---------------------------------------------------------------- account deletion
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  delete from auth.users where id = v_uid; -- cascades to every user-owned table
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
