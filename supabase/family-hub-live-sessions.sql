-- Family Hub live sessions: interactive classes (Google Meet) and big live talks (YouTube Live).
-- Project: "Habesha Hub" (habeshahubusa.com). Applied as migration family_hub_live_sessions.
-- Requires supabase/family-hub-phase1.sql.
--
-- How it works
--   * Admins schedule a session: title, kind, teacher or guest, start time, length, an optional
--     teaching part, and the Google Meet or YouTube link.
--   * Every member of an approved family (and every admin) sees upcoming sessions on the
--     Family Hub, in their own time zone. The join link is never shown to anyone else.
--   * Admins invite all families: by email through the fh-invite-session Edge Function, and
--     by a ready-made WhatsApp message for heads of family.
--   * After a session, admins add the recording; it also appears in its teaching part.
-- As in Phase 1, the table is read-only to the API and every change goes through a function.

create table if not exists public.live_sessions (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 120),
  kind text not null check (kind in ('class', 'broadcast')),          -- class: interactive (Google Meet); broadcast: live talk (YouTube Live)
  teacher text not null default '' check (char_length(teacher) <= 100),
  description text not null default '' check (char_length(description) <= 1000),
  starts_at timestamptz not null,
  duration_min int not null default 60 check (duration_min between 15 and 480),
  part smallint check (part between 1 and 10),
  join_url text not null check (join_url ~ '^https://[^\s]+$' and char_length(join_url) <= 500),
  recording_url text not null default '' check (recording_url = '' or (recording_url ~ '^https://[^\s]+$' and char_length(recording_url) <= 500)),
  cancelled boolean not null default false,
  invited_at timestamptz,
  invite_count int not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists live_sessions_starts_idx on public.live_sessions (starts_at);
create index if not exists live_sessions_created_by_idx on public.live_sessions (created_by);

-- Signed in and in an approved family.
create or replace function app_private.in_approved_family() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.families f where f.id = app_private.my_family_id() and f.status = 'approved');
$$;
revoke execute on function app_private.in_approved_family() from public, anon;
grant execute on function app_private.in_approved_family() to authenticated;

alter table public.live_sessions enable row level security;
create policy "Members of approved families and admins see live sessions" on public.live_sessions
  for select to authenticated
  using ((select app_private.in_approved_family()) or (select app_private.is_admin()));
revoke all on public.live_sessions from anon, authenticated;
grant select on public.live_sessions to authenticated;

-- ---------------------------------------------------------------- admins
-- Creates a session (p_id null) or updates one. Returns its id.
create or replace function public.fh_admin_save_session(p_id bigint, p_title text, p_kind text, p_teacher text, p_description text,
  p_starts_at timestamptz, p_duration_min int, p_part int, p_join_url text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare sid bigint;
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'Please give the session a title.'; end if;
  if p_kind not in ('class', 'broadcast') then raise exception 'Choose whether this is an interactive class or a live talk.'; end if;
  if p_starts_at is null then raise exception 'Please choose the date and time.'; end if;
  if p_id is null and p_starts_at < now() - interval '1 hour' then raise exception 'That date and time has already passed.'; end if;
  if p_duration_min is null or p_duration_min not between 15 and 480 then raise exception 'Choose a length between 15 minutes and 8 hours.'; end if;
  if p_part is not null and p_part not between 1 and 10 then raise exception 'Choose a teaching part from 1 to 10, or none.'; end if;
  if coalesce(p_join_url, '') !~ '^https://[^\s]+$' then raise exception 'Paste the Google Meet or YouTube link. It must start with https://'; end if;
  if p_id is null then
    insert into public.live_sessions (title, kind, teacher, description, starts_at, duration_min, part, join_url, created_by)
    values (btrim(p_title), p_kind, btrim(coalesce(p_teacher, '')), btrim(coalesce(p_description, '')), p_starts_at, p_duration_min, p_part, btrim(p_join_url), auth.uid())
    returning id into sid;
  else
    update public.live_sessions set title = btrim(p_title), kind = p_kind, teacher = btrim(coalesce(p_teacher, '')),
      description = btrim(coalesce(p_description, '')), starts_at = p_starts_at, duration_min = p_duration_min, part = p_part, join_url = btrim(p_join_url)
    where id = p_id returning id into sid;
    if sid is null then raise exception 'Session not found.'; end if;
  end if;
  return sid;
end $$;

create or replace function public.fh_admin_cancel_session(p_id bigint, p_cancel boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  update public.live_sessions set cancelled = coalesce(p_cancel, true) where id = p_id;
  if not found then raise exception 'Session not found.'; end if;
end $$;

-- Adds (or clears, with '') the recording link after the session.
create or replace function public.fh_admin_set_recording(p_id bigint, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare u text := btrim(coalesce(p_url, ''));
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  if u <> '' and u !~ '^https://[^\s]+$' then raise exception 'Paste the recording link. It must start with https://'; end if;
  update public.live_sessions set recording_url = u where id = p_id;
  if not found then raise exception 'Session not found.'; end if;
end $$;

create or replace function public.fh_admin_delete_session(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  delete from public.live_sessions where id = p_id;
end $$;

-- How many people an "Invite all families" email would reach.
create or replace function public.fh_admin_member_count() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then raise exception 'Admins only.'; end if;
  return jsonb_build_object(
    'families', (select count(*) from public.families where status = 'approved'),
    'people', (select count(*) from public.family_people p join public.families f on f.id = p.family_id and f.status = 'approved'
               where p.user_id is not null));
end $$;

-- ---------------------------------------------------------------- email invitations (Edge Function only)
-- The fh-invite-session Edge Function checks that the caller is an admin, then calls these with
-- the service role. Nobody else can call them: they reveal members' email addresses.
create or replace function public.fh_session_recipients() returns table (email text, name text)
language sql stable security definer set search_path = '' as $$
  select distinct on (lower(u.email)) u.email::text, p.name
  from public.family_people p
  join public.families f on f.id = p.family_id and f.status = 'approved'
  join auth.users u on u.id = p.user_id
  where p.user_id is not null and coalesce(u.email, '') <> ''
  order by lower(u.email);
$$;

create or replace function public.fh_mark_session_invited(p_id bigint, p_count int) returns void
language sql security definer set search_path = '' as $$
  update public.live_sessions set invited_at = now(), invite_count = invite_count + greatest(coalesce(p_count, 0), 0) where id = p_id;
$$;

-- ---------------------------------------------------------------- who may call what
do $$
declare fn text;
begin
  foreach fn in array array[
    'fh_admin_save_session(bigint,text,text,text,text,timestamptz,int,int,text)', 'fh_admin_cancel_session(bigint,boolean)',
    'fh_admin_set_recording(bigint,text)', 'fh_admin_delete_session(bigint)', 'fh_admin_member_count()']
  loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
  foreach fn in array array['fh_session_recipients()', 'fh_mark_session_invited(bigint,int)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', fn);
    -- service_role exists on Supabase; the local test database creates it too.
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
