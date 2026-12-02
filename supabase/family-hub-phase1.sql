-- Family Hub Phase 1: families, heads of family, invites and members with real logins.
-- Project: "Habesha Hub" (habeshahubusa.com). Applied as migration family_hub_phase1.
--
-- How it works
--   * A head of family signs up, accepts the responsibilities and registers a family.
--     The family waits for approval by a hub admin (app_private.is_admin()).
--   * Once approved, the head (or co-head) shares an invite link. Anyone with a valid
--     link joins the family straight away, with no approval step.
--   * Each person belongs to one family. Children are names only, with no login.
--   * Members can see only their own family's people. Admins see everything.
--
-- Every write goes through the functions below (security definer). The tables are
-- read-only to the API, so the rules live in one place and cannot be bypassed.
-- The old public.family_members list is left as it was.

-- ---------------------------------------------------------------- tables
create table if not exists public.families (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 60),
  head_id uuid not null references auth.users (id) on delete restrict,
  co_head_id uuid references auth.users (id) on delete set null,
  country text not null check (char_length(country) between 2 and 80),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  state text not null default '' check (char_length(state) <= 100),
  city text not null check (char_length(city) between 1 and 100),
  parish text not null default '' check (char_length(parish) <= 100),
  intro text not null default '' check (char_length(intro) <= 1200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'paused')),
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);
create index if not exists families_status_idx on public.families (status, created_at desc);
create index if not exists families_head_idx on public.families (head_id);
create index if not exists families_co_head_idx on public.families (co_head_id);
create index if not exists families_reviewed_by_idx on public.families (reviewed_by);

create table if not exists public.family_people (
  id bigint generated always as identity primary key,
  family_id bigint not null references public.families (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  relationship text not null default '' check (relationship in ('', 'spouse', 'son', 'daughter', 'brother', 'sister', 'parent',
    'grandparent', 'grandchild', 'cousin', 'aunt', 'uncle', 'niece', 'nephew', 'in-law', 'child', 'other')),
  is_child boolean not null default false,
  country text not null default '' check (char_length(country) <= 80),
  country_code text not null default '' check (country_code = '' or country_code ~ '^[A-Z]{2}$'),
  state text not null default '' check (char_length(state) <= 100),
  city text not null default '' check (char_length(city) <= 100),
  joined_at timestamptz not null default now(),
  -- Adults have a login and a location; children are a first name only.
  check ((is_child and user_id is null and country = '' and city = '' and state = '')
      or (not is_child and user_id is not null and country <> '' and city <> ''))
);
create index if not exists family_people_family_idx on public.family_people (family_id);

create table if not exists public.family_invites (
  code text primary key check (code ~ '^[A-Z]{1,8}-[A-Z2-9]{6}$'),
  family_id bigint not null references public.families (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false
);
create index if not exists family_invites_family_idx on public.family_invites (family_id);
create index if not exists family_invites_created_by_idx on public.family_invites (created_by);

-- ---------------------------------------------------------------- helpers (not exposed)
create or replace function app_private.my_family_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_people where user_id = auth.uid();
$$;
create or replace function app_private.leads_family(fid bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.families f where f.id = fid and auth.uid() in (f.head_id, f.co_head_id));
$$;
revoke execute on function app_private.my_family_id(), app_private.leads_family(bigint) from public, anon;
grant execute on function app_private.my_family_id(), app_private.leads_family(bigint) to authenticated;

-- ---------------------------------------------------------------- read access
alter table public.families enable row level security;
alter table public.family_people enable row level security;
alter table public.family_invites enable row level security;

create policy "Members see their own family; admins see all" on public.families
  for select to authenticated
  using (id = (select app_private.my_family_id()) or (select app_private.is_admin()));
create policy "Members see their own family's people; admins see all" on public.family_people
  for select to authenticated
  using (family_id = (select app_private.my_family_id()) or (select app_private.is_admin()));
create policy "Heads see their family's invites; admins see all" on public.family_invites
  for select to authenticated
  using ((select app_private.leads_family(family_id)) or (select app_private.is_admin()));

revoke all on public.families, public.family_people, public.family_invites from anon, authenticated;
grant select on public.families, public.family_people, public.family_invites to authenticated;

-- ---------------------------------------------------------------- shared checks
create or replace function app_private.need_login() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.' using errcode = '28000'; end if;
  return auth.uid();
end $$;

-- "Ayele family" and "The Ayele Family" are both stored as "Ayele".
create or replace function app_private.clean_family_name(n text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(btrim(coalesce(n, '')), '^the\s+', '', 'i'), '\s+family$', '', 'i'));
$$;

create or replace function app_private.new_invite_code(fname text) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  prefix text := left(regexp_replace(upper(fname), '[^A-Z]', '', 'g'), 8);
  b bytea; s text; i int; c text;
begin
  if prefix = '' then prefix := 'FAMILY'; end if;
  loop
    b := extensions.gen_random_bytes(6); s := '';
    for i in 0..5 loop s := s || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;
    c := prefix || '-' || s;
    exit when not exists (select 1 from public.family_invites where code = c);
  end loop;
  return c;
end $$;

revoke execute on function app_private.need_login(), app_private.clean_family_name(text), app_private.new_invite_code(text) from public, anon;
grant execute on function app_private.need_login(), app_private.clean_family_name(text), app_private.new_invite_code(text) to authenticated;

-- ---------------------------------------------------------------- my status
-- What the page needs after sign-in: am I an admin, and which family am I in.
create or replace function public.fh_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); r jsonb;
begin
  select jsonb_build_object(
    'family_id', f.id, 'family', f.name, 'status', f.status, 'intro', f.intro, 'parish', f.parish,
    'city', f.city, 'state', f.state, 'country', f.country,
    'role', case when f.head_id = uid then 'head' when f.co_head_id = uid then 'co-head' else 'member' end,
    'person_id', p.id, 'name', p.name)
  into r
  from public.family_people p join public.families f on f.id = p.family_id
  where p.user_id = uid;
  return coalesce(r, '{}'::jsonb) || jsonb_build_object('is_admin', app_private.is_admin(), 'user_id', uid);
end $$;

-- ---------------------------------------------------------------- heads of family
create or replace function public.fh_family_name_taken(p_family text, p_city text, p_country_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.families
    where lower(name) = lower(app_private.clean_family_name(p_family)) and lower(city) = lower(btrim(p_city))
      and country_code = upper(p_country_code) and status in ('pending', 'approved', 'paused'));
$$;

create or replace function public.fh_register_family(p_family text, p_head_name text, p_country text, p_country_code text,
  p_state text, p_city text, p_parish text, p_accept boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); fid bigint; old record; fname text := app_private.clean_family_name(p_family);
begin
  if p_accept is not true then raise exception 'Please read and accept the Head of Family responsibilities first.'; end if;
  if char_length(fname) < 2 then raise exception 'Please enter your family name.'; end if;
  if char_length(btrim(coalesce(p_head_name, ''))) < 2 then raise exception 'Please enter your full name.'; end if;
  select f.id, f.status, f.head_id into old from public.family_people p join public.families f on f.id = p.family_id where p.user_id = uid;
  if found then
    -- A head whose family was declined may start again; everyone else is already in a family.
    if old.status = 'declined' and old.head_id = uid then delete from public.families where id = old.id;
    else raise exception 'You are already in a family. Each person can belong to one family.'; end if;
  end if;
  insert into public.families (name, head_id, country, country_code, state, city, parish)
  values (fname, uid, btrim(p_country), upper(p_country_code), btrim(coalesce(p_state, '')), btrim(p_city), btrim(coalesce(p_parish, '')))
  returning id into fid;
  insert into public.family_people (family_id, user_id, name, country, country_code, state, city)
  values (fid, uid, btrim(p_head_name), btrim(p_country), upper(p_country_code), btrim(coalesce(p_state, '')), btrim(p_city));
  update public.profiles set full_name = btrim(p_head_name) where id = uid;
  return fid;
end $$;

-- Returns the family's current invite, creating one (valid 7 days) if there is none.
create or replace function public.fh_get_invite(p_renew boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); f record; inv record;
begin
  select fam.* into f from public.families fam where uid in (fam.head_id, fam.co_head_id);
  if not found then raise exception 'Only the head or co-head of a family can invite.'; end if;
  if f.status <> 'approved' then raise exception 'You can invite relatives once your family is approved.'; end if;
  if p_renew then update public.family_invites set revoked = true where family_id = f.id and not revoked; end if;
  select * into inv from public.family_invites where family_id = f.id and not revoked and expires_at > now() order by created_at desc limit 1;
  if not found then
    insert into public.family_invites (code, family_id, created_by, expires_at)
    values (app_private.new_invite_code(f.name), f.id, uid, now() + interval '7 days') returning * into inv;
  end if;
  return jsonb_build_object('code', inv.code, 'expires_at', inv.expires_at);
end $$;

create or replace function public.fh_add_child(p_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare fid bigint := app_private.my_family_id(); pid bigint;
begin
  perform app_private.need_login();
  if fid is null or not app_private.leads_family(fid) then raise exception 'Only the head or co-head can add children.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then raise exception 'Please enter the child''s first name.'; end if;
  insert into public.family_people (family_id, name, relationship, is_child) values (fid, btrim(p_name), 'child', true) returning id into pid;
  return pid;
end $$;

create or replace function public.fh_remove_person(p_person_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare fid bigint := app_private.my_family_id(); per record; f record;
begin
  perform app_private.need_login();
  select * into per from public.family_people where id = p_person_id and family_id = fid;
  if not found or not app_private.leads_family(fid) then raise exception 'Only the head or co-head can remove people from the family.'; end if;
  select * into f from public.families where id = fid;
  if per.user_id = f.head_id then raise exception 'The head of family cannot be removed. Hand the role to someone else first.'; end if;
  if per.user_id = f.co_head_id and auth.uid() <> f.head_id then raise exception 'Only the head can remove the co-head.'; end if;
  if per.user_id = f.co_head_id then update public.families set co_head_id = null where id = fid; end if;
  delete from public.family_people where id = per.id;
end $$;

-- Head only: choose (or clear, with null) a co-head.
create or replace function public.fh_set_co_head(p_person_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); fid bigint := app_private.my_family_id(); target uuid;
begin
  if not exists (select 1 from public.families where id = fid and head_id = uid) then raise exception 'Only the head of family can choose a co-head.'; end if;
  if p_person_id is not null then
    select user_id into target from public.family_people where id = p_person_id and family_id = fid and not is_child;
    if target is null or target = uid then raise exception 'Choose an adult member of your family.'; end if;
  end if;
  update public.families set co_head_id = target where id = fid;
end $$;

-- Head only: hand the head role to another adult member.
create or replace function public.fh_transfer_head(p_person_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); fid bigint := app_private.my_family_id(); target uuid;
begin
  if not exists (select 1 from public.families where id = fid and head_id = uid) then raise exception 'Only the head of family can hand over the role.'; end if;
  select user_id into target from public.family_people where id = p_person_id and family_id = fid and not is_child;
  if target is null or target = uid then raise exception 'Choose an adult member of your family.'; end if;
  update public.families set head_id = target, co_head_id = case when co_head_id = target then null else co_head_id end where id = fid;
end $$;

create or replace function public.fh_update_family(p_intro text, p_parish text) returns void
language plpgsql security definer set search_path = '' as $$
declare fid bigint := app_private.my_family_id();
begin
  perform app_private.need_login();
  if fid is null or not app_private.leads_family(fid) then raise exception 'Only the head or co-head can edit the family details.'; end if;
  update public.families set intro = left(btrim(coalesce(p_intro, '')), 1200), parish = left(btrim(coalesce(p_parish, '')), 100) where id = fid;
end $$;

-- ---------------------------------------------------------------- relatives
-- Shown on the invite page before signing up, so it works without a login.
-- It reveals only what the invite link is meant to show.
create or replace function public.fh_invite_preview(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('family', f.name, 'head', split_part(hp.name, ' ', 1), 'city', f.city, 'state', f.state, 'country', f.country)
  from public.family_invites i
  join public.families f on f.id = i.family_id and f.status = 'approved'
  join public.family_people hp on hp.user_id = f.head_id
  where i.code = upper(btrim(p_code)) and not i.revoked and i.expires_at > now();
$$;

create or replace function public.fh_join_family(p_code text, p_name text, p_relationship text, p_country text,
  p_country_code text, p_state text, p_city text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); fid bigint;
begin
  select i.family_id into fid from public.family_invites i join public.families f on f.id = i.family_id and f.status = 'approved'
  where i.code = upper(btrim(p_code)) and not i.revoked and i.expires_at > now();
  if fid is null then raise exception 'This invite link has expired or is not valid. Ask your head of family for a new one.'; end if;
  if exists (select 1 from public.family_people where user_id = uid) then raise exception 'You are already in a family. Each person can belong to one family.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Please enter your full name.'; end if;
  if p_relationship not in ('spouse', 'son', 'daughter', 'brother', 'sister', 'parent', 'grandparent', 'grandchild', 'cousin', 'aunt', 'uncle', 'niece', 'nephew', 'in-law', 'other') then
    raise exception 'Please choose how you are related to the family.'; end if;
  insert into public.family_people (family_id, user_id, name, relationship, country, country_code, state, city)
  values (fid, uid, btrim(p_name), p_relationship, btrim(p_country), upper(p_country_code), btrim(coalesce(p_state, '')), btrim(p_city));
  update public.profiles set full_name = btrim(p_name) where id = uid;
  return fid;
end $$;

-- Members (not the head) can leave their family.
create or replace function public.fh_leave_family() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := app_private.need_login(); fid bigint := app_private.my_family_id();
begin
  if fid is null then return; end if;
  if exists (select 1 from public.families where id = fid and head_id = uid) then
    raise exception 'As head of family, hand the role to another adult before you leave.'; end if;
  update public.families set co_head_id = null where id = fid and co_head_id = uid;
  delete from public.family_people where user_id = uid;
end $$;

-- "Our families": approved families' introductions, for members of approved families and admins.
create or replace function public.fh_family_directory() returns table (name text, city text, state text, country text, parish text, intro text, people bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.need_login();
  if not app_private.is_admin() and not exists (select 1 from public.families where id = app_private.my_family_id() and status = 'approved') then return; end if;
  return query select f.name, f.city, f.state, f.country, f.parish, f.intro, (select count(*) from public.family_people p where p.family_id = f.id)
    from public.families f where f.status = 'approved' order by f.name;
end $$;

-- ---------------------------------------------------------------- admins
create or replace function public.fh_admin_families() returns table (id bigint, name text, status text, city text, state text, country text,
  parish text, intro text, head_name text, head_email text, people bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  return query select f.id, f.name, f.status, f.city, f.state, f.country, f.parish, f.intro, hp.name, u.email::text,
    (select count(*) from public.family_people p where p.family_id = f.id), f.created_at
    from public.families f left join public.family_people hp on hp.user_id = f.head_id left join auth.users u on u.id = f.head_id
    order by f.created_at desc;
end $$;

create or replace function public.fh_admin_set_status(p_family_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  if p_status not in ('pending', 'approved', 'declined', 'paused') then raise exception 'Unknown status.'; end if;
  update public.families set status = p_status, reviewed_at = now(), reviewed_by = auth.uid() where id = p_family_id;
  if not found then raise exception 'Family not found.'; end if;
end $$;

-- Admins can replace a head who has left or cannot continue.
create or replace function public.fh_admin_replace_head(p_family_id bigint, p_person_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  select user_id into target from public.family_people where id = p_person_id and family_id = p_family_id and not is_child;
  if target is null then raise exception 'Choose an adult member of that family.'; end if;
  update public.families set head_id = target, co_head_id = case when co_head_id = target then null else co_head_id end where id = p_family_id;
end $$;

-- Admins can make another signed-up person an admin (for example the hub owner).
create or replace function public.fh_admin_make_admin(p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  select id into target from auth.users where lower(email) = lower(btrim(p_email));
  if target is null then return false; end if;
  insert into public.profiles (id) values (target) on conflict (id) do nothing;
  update public.profiles set role = 'admin', status = 'active' where id = target;
  return true;
end $$;

-- ---------------------------------------------------------------- who may call what
do $$
declare fn text;
begin
  foreach fn in array array[
    'fh_me()', 'fh_family_name_taken(text,text,text)', 'fh_register_family(text,text,text,text,text,text,text,boolean)',
    'fh_get_invite(boolean)', 'fh_add_child(text)', 'fh_remove_person(bigint)', 'fh_set_co_head(bigint)', 'fh_transfer_head(bigint)',
    'fh_update_family(text,text)', 'fh_invite_preview(text)', 'fh_join_family(text,text,text,text,text,text,text)', 'fh_leave_family()',
    'fh_family_directory()', 'fh_admin_families()', 'fh_admin_set_status(bigint,text)', 'fh_admin_replace_head(bigint,bigint)',
    'fh_admin_make_admin(text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
-- The invite preview is the only function a signed-out visitor can call.
grant execute on function public.fh_invite_preview(text) to anon;
