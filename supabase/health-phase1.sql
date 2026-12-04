-- Habesha Health & Wellness Center: account sync schema, version 1 (NOT APPLIED; needs owner approval).
-- Target: the Habesha Hub Supabase project, in its own schema `health`, separate from the
-- directory and Family Hub tables in `public`.
--
-- Principles
--   * Every personal row belongs to exactly one user (user_id = auth.uid()). There is no admin
--     read policy: directory and Family Hub admins cannot see anyone's health data through the API.
--   * Nothing personal is stored until the person grants the 'core_storage' consent. Withdrawing
--     it stops new writes; health.delete_my_data() erases everything.
--   * Signed-out visitors (anon) have no access to this schema at all.
--   * The audit log records what happened (consent changed, export, deletion), never health values.
--   * Clinical measurements (blood pressure, glucose, labs) are NOT part of this schema. They stay out
--     until the privacy, security, legal and clinical-safety reviews in docs/health are done.
--   * Mood check-ins, mood notes, gratitude notes, reminders and display settings have no tables on
--     purpose: they stay in the person's browser even if sync is approved.
--   * Columns mirror the page's own data model (my-health.js sanitize()); see docs/health/ARCHITECTURE.md
--     section 5 for the mapping and the values the sync code must not send (out-of-range or empty).
--
-- Deploy notes: add `health` to API > Exposed schemas only when the feature is approved.
-- Re-run tools/test-health-db.mjs after any change to this file.

create schema if not exists health;
revoke all on schema health from public, anon;
grant usage on schema health to authenticated;

-- ---------------------------------------------------------------- consent
create table if not exists health.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('core_storage', 'reminders_email', 'ai_assistant', 'health_records')),
  policy_version text not null check (policy_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  granted boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists consents_user_idx on health.consents (user_id, purpose, created_at desc);

-- Latest decision for a purpose wins. security definer so policies can call it cheaply.
create or replace function health.has_consent(p_purpose text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.granted from health.consents c
                   where c.user_id = auth.uid() and c.purpose = p_purpose
                   order by c.created_at desc, c.id desc limit 1), false)
$$;
revoke all on function health.has_consent(text) from public, anon;
grant execute on function health.has_consent(text) to authenticated;

-- ---------------------------------------------------------------- profile (one row per person)
create table if not exists health.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  birth_year int check (birth_year between 1900 and extract(year from now())::int - 18),
  -- Born in the boundary year: the page asks whether the 18th birthday has passed.
  had_18 boolean not null default false,
  height_cm numeric(5,1) check (height_cm between 120 and 230),
  weight_kg numeric(5,1) check (weight_kg between 30 and 300),
  sex text not null default 'unspecified' check (sex in ('female', 'male', 'unspecified')),
  activity text not null default 'sedentary' check (activity in ('sedentary', 'light', 'moderate', 'active', 'veryActive')),
  units text not null default 'imperial' check (units in ('imperial', 'metric')),
  goals text[] not null default '{}' check (cardinality(goals) <= 12),
  diet_patterns text[] not null default '{}' check (cardinality(diet_patterns) <= 10),
  allergens text[] not null default '{}' check (cardinality(allergens) <= 30),
  other_allergies text[] not null default '{}' check (cardinality(other_allergies) <= 10),
  intolerances text[] not null default '{}' check (cardinality(intolerances) <= 30),
  considerations jsonb not null default '{}' check (jsonb_typeof(considerations) = 'object' and pg_column_size(considerations) < 2000),
  track_calories boolean not null default true,
  track_weight boolean not null default true,
  updated_at timestamptz not null default now(),
  check (birth_year is null or birth_year < extract(year from now())::int - 18 or had_18),
  -- Same rule as the page: an eating-disorder answer switches calorie and weight features off.
  check ((considerations -> 'eatingDisorder') is distinct from 'true'::jsonb or (not track_calories and not track_weight))
);

-- ---------------------------------------------------------------- logs
create table if not exists health.diary_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_on date not null check (eaten_on between date '2020-01-01' and current_date + 1),
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack', 'beverage')),
  item_kind text not null check (item_kind in ('food', 'dish', 'custom', 'barcode')),
  item_ref text not null check (char_length(item_ref) between 1 and 80),
  label text not null check (char_length(label) between 1 and 160),
  grams numeric(7,1) not null check (grams > 0 and grams <= 5000),
  nutrients jsonb not null default '{}' check (jsonb_typeof(nutrients) = 'object' and pg_column_size(nutrients) < 4000),
  data_quality text not null check (data_quality in ('reference', 'survey-recipe', 'proxy', 'estimate-medium', 'estimate-low', 'user-entered', 'label')),
  created_at timestamptz not null default now()
);
create index if not exists diary_user_day_idx on health.diary_entries (user_id, eaten_on);

create table if not exists health.water_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null check (logged_on between date '2020-01-01' and current_date + 1),
  -- One total per day, as on the page.
  ml int not null check (ml between 1 and 20000),
  created_at timestamptz not null default now(),
  unique (user_id, logged_on)
);

create table if not exists health.activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null check (logged_on between date '2020-01-01' and current_date + 1),
  activity text not null check (char_length(activity) between 1 and 40),
  minutes int check (minutes between 1 and 1440),
  steps int check (steps between 1 and 200000),
  source text not null default 'manual' check (source in ('manual')),
  check (minutes is not null or steps is not null),
  created_at timestamptz not null default now()
);
create index if not exists activity_user_day_idx on health.activity_logs (user_id, logged_on);

create table if not exists health.sleep_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  night_of date not null check (night_of between date '2020-01-01' and current_date + 1),
  bed_time time not null, wake_time time not null,
  quality smallint check (quality between 1 and 5),
  created_at timestamptz not null default now(),
  unique (user_id, night_of)
);

create table if not exists health.weight_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null check (logged_on between date '2020-01-01' and current_date + 1),
  weight_kg numeric(5,1) not null check (weight_kg between 30 and 300),
  created_at timestamptz not null default now(),
  unique (user_id, logged_on)
);

create table if not exists health.custom_foods (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  ingredients_text text not null default '' check (char_length(ingredients_text) <= 3000),
  allergens text[] not null default '{}' check (cardinality(allergens) <= 30),
  may_contain text[] not null default '{}' check (cardinality(may_contain) <= 30),
  -- false means "allergen information unknown": allergy screening then says so instead of "not found".
  allergens_known boolean not null default false,
  source text not null default 'user' check (source in ('user', 'open_food_facts')),
  per100g jsonb not null default '{}' check (jsonb_typeof(per100g) = 'object' and pg_column_size(per100g) < 4000),
  portions jsonb not null default '[]' check (jsonb_typeof(portions) = 'array' and pg_column_size(portions) < 2000),
  created_at timestamptz not null default now()
);

-- "My recipes" from the recipe calculator.
create table if not exists health.saved_recipes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  per100g jsonb not null default '{}' check (jsonb_typeof(per100g) = 'object' and pg_column_size(per100g) < 4000),
  serving_grams numeric(6,1) not null check (serving_grams between 1 and 5000),
  allergens text[] not null default '{}' check (cardinality(allergens) <= 30),
  created_at timestamptz not null default now()
);

create table if not exists health.meal_plans (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  starts_on date not null,
  days smallint not null check (days between 1 and 30),
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 60000),
  created_at timestamptz not null default now()
);

-- Audit: event names only. No health values, no free text from the user.
create table if not exists health.audit_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  event text not null check (event in ('consent_granted', 'consent_withdrawn', 'data_exported', 'data_deleted')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['profiles', 'diary_entries', 'water_logs', 'activity_logs', 'sleep_logs', 'weight_logs', 'custom_foods', 'saved_recipes', 'meal_plans'] loop
    execute format('alter table health.%I enable row level security', t);
    execute format('alter table health.%I force row level security', t);
    execute format('drop policy if exists own_read on health.%I', t);
    execute format('drop policy if exists own_insert on health.%I', t);
    execute format('drop policy if exists own_update on health.%I', t);
    execute format('drop policy if exists own_delete on health.%I', t);
    -- Read and delete your own rows. Write only with current consent, and only as yourself.
    execute format('create policy own_read on health.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy own_delete on health.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy own_insert on health.%I for insert to authenticated with check (user_id = (select auth.uid()) and (select health.has_consent(''core_storage'')))', t);
    execute format('create policy own_update on health.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select health.has_consent(''core_storage'')))', t);
    execute format('revoke all on health.%I from public, anon', t);
    execute format('grant select, insert, update, delete on health.%I to authenticated', t);
  end loop;
end $$;

alter table health.consents enable row level security;
alter table health.consents force row level security;
drop policy if exists own_read on health.consents;
create policy own_read on health.consents for select to authenticated using (user_id = (select auth.uid()));
-- Consent rows are written only through health.set_consent (keeps the audit trail complete).
revoke all on health.consents from public, anon, authenticated;
grant select on health.consents to authenticated;

alter table health.audit_events enable row level security;
alter table health.audit_events force row level security;
drop policy if exists own_read on health.audit_events;
create policy own_read on health.audit_events for select to authenticated using (user_id = (select auth.uid()));
revoke all on health.audit_events from public, anon, authenticated;
grant select on health.audit_events to authenticated;

grant usage on all sequences in schema health to authenticated;

-- ---------------------------------------------------------------- functions the page calls
create or replace function health.set_consent(p_purpose text, p_granted boolean, p_policy_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into health.consents (user_id, purpose, policy_version, granted) values (auth.uid(), p_purpose, p_policy_version, p_granted);
  insert into health.audit_events (user_id, event) values (auth.uid(), case when p_granted then 'consent_granted' else 'consent_withdrawn' end);
end $$;

create or replace function health.export_my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'user_id' from health.profiles p where p.user_id = uid),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.id) from health.consents c where c.user_id = uid), '[]'),
    'diary', coalesce((select jsonb_agg(to_jsonb(d) - 'user_id' order by d.id) from health.diary_entries d where d.user_id = uid), '[]'),
    'water', coalesce((select jsonb_agg(to_jsonb(w) - 'user_id' order by w.id) from health.water_logs w where w.user_id = uid), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) - 'user_id' order by a.id) from health.activity_logs a where a.user_id = uid), '[]'),
    'sleep', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' order by s.id) from health.sleep_logs s where s.user_id = uid), '[]'),
    'weight', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.id) from health.weight_logs x where x.user_id = uid), '[]'),
    'custom_foods', coalesce((select jsonb_agg(to_jsonb(f) - 'user_id' order by f.id) from health.custom_foods f where f.user_id = uid), '[]'),
    'saved_recipes', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.id) from health.saved_recipes x where x.user_id = uid), '[]'),
    'meal_plans', coalesce((select jsonb_agg(to_jsonb(m) - 'user_id' order by m.id) from health.meal_plans m where m.user_id = uid), '[]')
  ) into result;
  insert into health.audit_events (user_id, event) values (uid, 'data_exported');
  return result;
end $$;

-- Erases every health row for the signed-in person, including consents and their audit trail.
-- One anonymous 'data_deleted' event (no user id) remains as evidence the request was honored.
create or replace function health.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  delete from health.diary_entries where user_id = uid;
  delete from health.water_logs where user_id = uid;
  delete from health.activity_logs where user_id = uid;
  delete from health.sleep_logs where user_id = uid;
  delete from health.weight_logs where user_id = uid;
  delete from health.custom_foods where user_id = uid;
  delete from health.saved_recipes where user_id = uid;
  delete from health.meal_plans where user_id = uid;
  delete from health.profiles where user_id = uid;
  delete from health.consents where user_id = uid;
  delete from health.audit_events where user_id = uid;
  insert into health.audit_events (user_id, event) values (null, 'data_deleted');
end $$;

-- Retention: removes data of people inactive for `p_days` (default about 2 years). Not callable from
-- the API; run by the owner (service role) on a schedule once a retention period is approved.
create or replace function health.purge_inactive(p_days int default 730) returns int
language plpgsql security definer set search_path = '' as $$
declare n int := 0; r record;
begin
  for r in select p.user_id from health.profiles p
           where p.updated_at < now() - make_interval(days => p_days)
             and not exists (select 1 from health.diary_entries d where d.user_id = p.user_id and d.created_at > now() - make_interval(days => p_days)) loop
    delete from health.diary_entries where user_id = r.user_id; delete from health.water_logs where user_id = r.user_id;
    delete from health.activity_logs where user_id = r.user_id; delete from health.sleep_logs where user_id = r.user_id;
    delete from health.weight_logs where user_id = r.user_id; delete from health.custom_foods where user_id = r.user_id;
    delete from health.saved_recipes where user_id = r.user_id;
    delete from health.meal_plans where user_id = r.user_id; delete from health.profiles where user_id = r.user_id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function health.set_consent(text, boolean, text), health.export_my_data(), health.delete_my_data(), health.purge_inactive(int) from public, anon;
grant execute on function health.set_consent(text, boolean, text), health.export_my_data(), health.delete_my_data() to authenticated;
-- purge_inactive: no grant to authenticated (owner / service role only).
