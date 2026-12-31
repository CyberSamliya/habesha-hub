-- Habesha Free Finds: offers, visitor submissions, partner requests, issue reports, daily counts and audit log.
-- Project: "Habesha Hub" (habeshahubusa.com). Everything is new and starts with ff_; no existing table,
-- function or policy is changed. Undo with supabase/free-finds-rollback.sql.
--
-- How it works
--   * Visitors (no account) can read published, unexpired offers. Nothing else can be read without being staff.
--   * Visitors send submissions, partner requests, issue reports and counts only through the four functions
--     ff_submit_offer, ff_submit_partner, ff_report_issue and ff_track, which check every field and limit how
--     often one connection can call them. Submissions never publish anything.
--   * Staff are the people in ff_staff. Family Hub admins do not get access automatically.
--     role 'editor' manages offers and reviews; role 'admin' can also delete, and manage staff.
--   * The database refuses to publish an offer whose costs contradict its label, that is high risk, or that
--     nobody has checked in the last 90 days.
--   * Every change by staff is written to ff_audit by triggers. Nobody can edit the audit log through the API.

create table public.ff_staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'editor' check (role in ('editor', 'admin')),
  added_at timestamptz not null default now()
);

create or replace function app_private.ff_role() returns text
language sql stable security definer set search_path = '' as $$
  select s.role from public.ff_staff s join public.profiles p on p.id = s.user_id and p.status = 'active' where s.user_id = auth.uid();
$$;
revoke execute on function app_private.ff_role() from public, anon;
grant execute on function app_private.ff_role() to authenticated;

-- "Today" for expiry is the date in the Eastern time zone, where the pilot is.
create or replace function app_private.ff_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/New_York')::date $$;
grant usage on schema app_private to anon;
revoke execute on function app_private.ff_today() from public;
grant execute on function app_private.ff_today() to anon, authenticated;

create or replace function app_private.ff_url_ok(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u is not null and char_length(u) <= 500
    and u ~ '^https://[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}(/[^[:space:]<>"''`\\]*|\?[^[:space:]<>"''`\\]*)?$'
    and u !~* '^https://([^/?]*\.)?xn--'
    and u !~* '^https://(www\.)?(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|rb\.gy|t\.ly|lnkd\.in|tiny\.cc|s\.id)([/?]|$)';
$$;
revoke execute on function app_private.ff_url_ok(text) from public;
grant execute on function app_private.ff_url_ok(text) to authenticated;

-- ---------------------------------------------------------------- tables
create table public.ff_sources (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 2 and 120),
  website text not null check (app_private.ff_url_ok(website)),
  kind text not null default 'manual' check (kind in ('manual', 'rss', 'api', 'affiliate', 'newsletter', 'partner')),
  feed_url text check (feed_url is null or app_private.ff_url_ok(feed_url)),
  permission text not null default '' check (char_length(permission) <= 500),   -- why we may use it, with a link to the terms
  reliability text not null default 'unrated' check (reliability in ('unrated', 'high', 'medium', 'low', 'blocked')),
  notes text not null default '' check (char_length(notes) <= 2000),
  last_reviewed date,
  created_at timestamptz not null default now()
);

create table public.ff_offers (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  title text not null check (char_length(title) between 4 and 120),
  provider text not null check (char_length(provider) between 2 and 100),
  url text not null check (app_private.ff_url_ok(url)),
  terms_url text check (terms_url is null or app_private.ff_url_ok(terms_url)),
  category text not null check (category in ('samples', 'baby-family', 'food', 'personal-care', 'household', 'education', 'software', 'books', 'events', 'giveaways', 'local-business', 'community-assistance')),
  classification text not null check (classification in ('free', 'sample', 'shipping', 'testing', 'assistance', 'giveaway', 'conditional')),
  summary text not null check (char_length(summary) between 20 and 400),
  cost_note text check (char_length(cost_note) <= 200),
  shipping_fee numeric(7, 2) check (shipping_fee >= 0),
  purchase_required boolean, subscription_required boolean, card_required boolean, registration_required boolean,
  eligibility text check (char_length(eligibility) <= 300),
  family boolean not null default false,
  scope text not null check (scope in ('nationwide', 'state', 'local')),
  states text[] not null default '{}' check (array_to_string(states, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$' and cardinality(states) <= 51),
  city text check (char_length(city) <= 80), metro text check (char_length(metro) <= 80),
  mode text check (mode in ('online', 'mail', 'in-person')),
  end_date date, recurring boolean not null default false,
  data_collected text check (char_length(data_collected) <= 200),
  sponsored boolean not null default false, affiliate boolean not null default false, featured boolean not null default false,
  risk text not null default 'medium' check (risk in ('low', 'medium', 'high')),
  verified_date date, evidence text check (char_length(evidence) <= 400),
  added_date date not null default app_private.ff_today(),
  status text not null default 'draft' check (status in ('draft', 'pending', 'published', 'rejected', 'archived')),
  updated_at timestamptz not null default now(),
  check (scope = 'nationwide' or cardinality(states) > 0),
  -- A label can never hide a cost.
  check (classification = 'conditional' or (purchase_required is not true and subscription_required is not true and card_required is not true)),
  check (classification in ('conditional', 'shipping') or coalesce(shipping_fee, 0) = 0),
  -- Assistance is never paid for by anyone.
  check ((category <> 'community-assistance' and classification <> 'assistance') or (not sponsored and not affiliate)),
  check (status <> 'published' or (risk <> 'high' and verified_date is not null))
);
create index ff_offers_live_idx on public.ff_offers (verified_date desc) where status = 'published';
create index ff_offers_status_idx on public.ff_offers (status, updated_at desc);

-- Internal notes live apart from the offer, because visitors may read every column of a published offer.
create table public.ff_offer_notes (
  offer_id text primary key references public.ff_offers (id) on update cascade on delete cascade,
  source_id bigint references public.ff_sources (id) on delete set null,
  notes text not null default '' check (char_length(notes) <= 4000)
);
create index ff_offer_notes_source_idx on public.ff_offer_notes (source_id);

create table public.ff_verifications (
  id bigint generated always as identity primary key,
  offer_id text not null references public.ff_offers (id) on update cascade on delete cascade,
  result text not null check (result in ('confirmed', 'changed', 'ended', 'broken')),
  note text not null default '' check (char_length(note) <= 500),
  checked_by uuid default auth.uid() references auth.users (id) on delete set null,
  checked_at timestamptz not null default now()
);
create index ff_verifications_offer_idx on public.ff_verifications (offer_id, checked_at desc);
create index ff_verifications_by_idx on public.ff_verifications (checked_by);

create table public.ff_submissions (
  id bigint generated always as identity primary key,
  title text not null, provider text not null, url text not null, category text not null, description text not null,
  conditions text not null default '', place text not null default '', end_date date, contact_email text,
  status text not null default 'new' check (status in ('new', 'reviewing', 'approved', 'rejected', 'spam')),
  reviewer_notes text not null default '' check (char_length(reviewer_notes) <= 2000),
  created_at timestamptz not null default now()
);
create index ff_submissions_status_idx on public.ff_submissions (status, created_at desc);

create table public.ff_partner_requests (
  id bigint generated always as identity primary key,
  company text not null, website text not null, contact_name text not null, contact_email text not null, contact_phone text not null default '',
  partner_type text not null, promotion_type text not null, description text not null, quantity text not null default '',
  coverage text not null, eligibility text not null default '', starts date, ends date, shipping text not null default '',
  terms text not null default '', assets_permission boolean not null default false, assets_url text,
  status text not null default 'new' check (status in ('new', 'contacted', 'approved', 'declined', 'spam')),
  reviewer_notes text not null default '' check (char_length(reviewer_notes) <= 2000),
  created_at timestamptz not null default now()
);
create index ff_partner_requests_status_idx on public.ff_partner_requests (status, created_at desc);

create table public.ff_reports (
  id bigint generated always as identity primary key,
  offer_id text not null, reason text not null, details text not null default '',
  status text not null default 'new' check (status in ('new', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);
create index ff_reports_status_idx on public.ff_reports (status, created_at desc);

-- Counts per day only. No visitor id, address, device or cookie is stored.
create table public.ff_daily (
  day date not null default app_private.ff_today(),
  event text not null, item text not null default '', source text not null default '',
  n int not null default 1,
  primary key (day, event, item, source)
);

create table public.ff_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid, tbl text not null, row_id text not null, action text not null, changed jsonb not null default '{}'
);
create index ff_audit_at_idx on public.ff_audit (at desc);

-- Rate limiting: a one-way code for the connection, salted with a secret that is replaced every day.
create table app_private.ff_salt (day date primary key, salt text not null);
create table app_private.ff_rate (bucket text not null, who text not null, hour timestamptz not null, n int not null default 1, primary key (bucket, who, hour));

-- ---------------------------------------------------------------- access rules
alter table app_private.ff_salt enable row level security;
alter table app_private.ff_rate enable row level security;
do $$ declare t text; begin
  foreach t in array array['ff_staff', 'ff_sources', 'ff_offers', 'ff_offer_notes', 'ff_verifications', 'ff_submissions', 'ff_partner_requests', 'ff_reports', 'ff_daily', 'ff_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy "Staff read" on public.%I for select to authenticated using ((select app_private.ff_role()) is not null)', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['ff_sources', 'ff_offers', 'ff_offer_notes', 'ff_verifications'] loop
    execute format('create policy "Staff add" on public.%I for insert to authenticated with check ((select app_private.ff_role()) is not null)', t);
    execute format('grant insert on public.%I to authenticated', t);
  end loop;
  foreach t in array array['ff_sources', 'ff_offers', 'ff_offer_notes', 'ff_submissions', 'ff_partner_requests', 'ff_reports'] loop
    execute format('create policy "Staff change" on public.%I for update to authenticated using ((select app_private.ff_role()) is not null) with check ((select app_private.ff_role()) is not null)', t);
  end loop;
  foreach t in array array['ff_staff', 'ff_sources', 'ff_offers', 'ff_submissions', 'ff_partner_requests', 'ff_reports'] loop
    execute format('create policy "Admins delete" on public.%I for delete to authenticated using ((select app_private.ff_role()) = ''admin'')', t);
    execute format('grant delete on public.%I to authenticated', t);
  end loop;
end $$;
grant update on public.ff_sources, public.ff_offers, public.ff_offer_notes to authenticated;
-- What people sent stays as they sent it: staff can only change the status and their own notes.
grant update (status, reviewer_notes) on public.ff_submissions, public.ff_partner_requests to authenticated;
grant update (status) on public.ff_reports to authenticated;
create policy "Admins add staff" on public.ff_staff for insert to authenticated with check ((select app_private.ff_role()) = 'admin');
grant insert on public.ff_staff to authenticated;

create policy "Anyone reads published offers" on public.ff_offers for select to anon, authenticated
  using (status = 'published' and (end_date is null or end_date >= (select app_private.ff_today())));
grant select on public.ff_offers to anon;

-- ---------------------------------------------------------------- triggers
create or replace function app_private.ff_offer_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if new.verified_date is null or new.verified_date < app_private.ff_today() - 90 then
      raise exception 'Check the official page and set today''s date as "last checked" before publishing.';
    end if;
    if new.verified_date > app_private.ff_today() + 1 then raise exception 'The "last checked" date is in the future.'; end if;
    if new.end_date < app_private.ff_today() then raise exception 'This offer has already ended.'; end if;
  end if;
  return new;
end $$;
create trigger ff_offer_guard before insert or update on public.ff_offers for each row execute function app_private.ff_offer_guard();

create or replace function app_private.ff_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op = 'INSERT' then '{}' else to_jsonb(old) end; n jsonb := case when tg_op = 'DELETE' then '{}' else to_jsonb(new) end; d jsonb;
begin
  -- Records which fields changed. Contact details and message text are never copied into the log.
  select coalesce(jsonb_object_agg(k, case when tg_table_name in ('ff_offers', 'ff_sources', 'ff_staff') or k in ('status') then jsonb_build_array(o -> k, n -> k) else '"changed"'::jsonb end), '{}')
    into d from (select jsonb_object_keys(o || n) k) x where (o -> k) is distinct from (n -> k) and k <> 'updated_at';
  if tg_op = 'UPDATE' and d = '{}' then return null; end if;
  insert into public.ff_audit (actor, tbl, row_id, action, changed)
  values (auth.uid(), tg_table_name, coalesce(n ->> 'id', o ->> 'id', n ->> 'offer_id', o ->> 'offer_id', n ->> 'user_id', o ->> 'user_id', ''), lower(tg_op), case when tg_op = 'INSERT' and tg_table_name <> 'ff_staff' then '{}' else d end);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['ff_staff', 'ff_sources', 'ff_offers', 'ff_offer_notes', 'ff_verifications'] loop
    execute format('create trigger ff_log after insert or update or delete on public.%I for each row execute function app_private.ff_log()', t);
  end loop;
  foreach t in array array['ff_submissions', 'ff_partner_requests', 'ff_reports'] loop
    execute format('create trigger ff_log after update or delete on public.%I for each row execute function app_private.ff_log()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- visitor functions
create or replace function app_private.ff_limit(p_bucket text, p_each int, p_all int) returns void
language plpgsql security definer set search_path = '' as $$
declare h json := nullif(current_setting('request.headers', true), '')::json; ip text; s text; w text; c int; t date := app_private.ff_today(); hr timestamptz := date_trunc('hour', now());
begin
  -- cf-connecting-ip is set by Supabase's edge and cannot be chosen by the caller.
  ip := coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), 'unknown');
  insert into app_private.ff_salt values (t, gen_random_uuid()::text || gen_random_uuid()::text) on conflict (day) do nothing;
  select salt into s from app_private.ff_salt where day = t;
  w := encode(sha256(convert_to(s || ip, 'UTF8')), 'hex');
  insert into app_private.ff_rate as r (bucket, who, hour) values (p_bucket, w, hr) on conflict (bucket, who, hour) do update set n = r.n + 1 returning n into c;
  if c > p_each then raise exception 'Too many requests from this connection. Please try again in an hour.' using errcode = 'P0429'; end if;
  insert into app_private.ff_rate as r (bucket, who, hour) values (p_bucket, '*', hr) on conflict (bucket, who, hour) do update set n = r.n + 1 returning n into c;
  if c > p_all then raise exception 'We are receiving too many requests right now. Please try again later.' using errcode = 'P0429'; end if;
  if c = 1 then
    delete from app_private.ff_rate where hour < now() - interval '1 day';
    delete from app_private.ff_salt where day < t;
  end if;
end $$;
revoke execute on function app_private.ff_limit(text, int, int) from public, anon, authenticated;

-- Reads one text field: trims it, refuses HTML, control characters and anything too long or missing.
create or replace function app_private.ff_field(p jsonb, k text, label text, min_len int, max_len int) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(coalesce(p ->> k, ''));
begin
  if char_length(v) < min_len then raise exception 'Please fill in: %.', label; end if;
  if char_length(v) > max_len then raise exception '% is too long (% characters at most).', label, max_len; end if;
  if v ~* '<[a-z!/]' or v ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then raise exception '% contains characters that are not allowed.', label; end if;
  return v;
end $$;
revoke execute on function app_private.ff_field(jsonb, text, text, int, int) from public, anon, authenticated;

create or replace function app_private.ff_email(v text, required boolean) returns text
language plpgsql immutable set search_path = '' as $$
begin
  v := btrim(coalesce(v, ''));
  if v = '' and not required then return null; end if;
  if v !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' or char_length(v) > 254 then raise exception 'Please enter a valid email address.'; end if;
  return v;
end $$;
revoke execute on function app_private.ff_email(text, boolean) from public, anon, authenticated;

create or replace function public.ff_submit_offer(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare u text; cat text; d text;
begin
  if coalesce(p ->> 'website2', '') <> '' then return; end if;  -- spam trap: look successful, keep nothing
  perform app_private.ff_limit('submit', 5, 100);
  u := app_private.ff_field(p, 'url', 'Official web address', 10, 500);
  if not app_private.ff_url_ok(u) then raise exception 'Use the full official web address, starting with https://. Shortened links are not accepted.'; end if;
  cat := p ->> 'category';
  if cat is null or cat not in ('samples', 'baby-family', 'food', 'personal-care', 'household', 'education', 'software', 'books', 'events', 'giveaways', 'local-business', 'community-assistance') then raise exception 'Please choose a category.'; end if;
  d := nullif(btrim(coalesce(p ->> 'end_date', '')), '');
  if d is not null and d !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Use a date for when the offer ends.'; end if;
  if exists (select 1 from public.ff_submissions where url = u and created_at > now() - interval '7 days') then return; end if; -- already waiting for review
  insert into public.ff_submissions (title, provider, url, category, description, conditions, place, end_date, contact_email)
  values (app_private.ff_field(p, 'title', 'Name of the offer', 4, 120), app_private.ff_field(p, 'provider', 'Who provides it', 2, 100), u, cat,
    app_private.ff_field(p, 'description', 'What people get', 10, 800), app_private.ff_field(p, 'conditions', 'Costs and conditions', 0, 500),
    app_private.ff_field(p, 'place', 'Where it is available', 0, 120), d::date, app_private.ff_email(p ->> 'contact_email', false));
end $$;

create or replace function public.ff_submit_partner(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare w text; a text; s text; e text;
begin
  if coalesce(p ->> 'website2', '') <> '' then return; end if;
  perform app_private.ff_limit('partner', 3, 50);
  w := app_private.ff_field(p, 'website', 'Official website', 10, 500);
  if not app_private.ff_url_ok(w) then raise exception 'Use the full official website address, starting with https://.'; end if;
  a := nullif(app_private.ff_field(p, 'assets_url', 'Link to promotional materials', 0, 500), '');
  if a is not null and not app_private.ff_url_ok(a) then raise exception 'The link to promotional materials must be a full https:// address.'; end if;
  if coalesce(p ->> 'partner_type', '') not in ('national-brand', 'local-business', 'community-support', 'education', 'nonprofit', 'sponsored-campaign') then raise exception 'Please choose a partnership type.'; end if;
  s := nullif(p ->> 'starts', ''); e := nullif(p ->> 'ends', '');
  if s !~ '^\d{4}-\d{2}-\d{2}$' or e !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Use dates for the campaign start and end.'; end if;
  if e::date < s::date then raise exception 'The campaign ends before it starts. Please check the dates.'; end if;
  insert into public.ff_partner_requests (company, website, contact_name, contact_email, contact_phone, partner_type, promotion_type, description, quantity, coverage, eligibility, starts, ends, shipping, terms, assets_permission, assets_url)
  values (app_private.ff_field(p, 'company', 'Company name', 2, 120), w, app_private.ff_field(p, 'contact_name', 'Contact name', 2, 100), app_private.ff_email(p ->> 'contact_email', true),
    app_private.ff_field(p, 'contact_phone', 'Phone', 0, 30), p ->> 'partner_type', app_private.ff_field(p, 'promotion_type', 'Type of promotion', 2, 60), app_private.ff_field(p, 'description', 'Product or service', 20, 1500),
    app_private.ff_field(p, 'quantity', 'Quantity', 0, 80), app_private.ff_field(p, 'coverage', 'Where it is available', 2, 200), app_private.ff_field(p, 'eligibility', 'Who can take part', 0, 500),
    s::date, e::date, app_private.ff_field(p, 'shipping', 'Who pays shipping', 0, 80), app_private.ff_field(p, 'terms', 'Terms and conditions', 0, 1500), coalesce((p ->> 'assets_permission') = 'true', false), a);
end $$;

create or replace function public.ff_report_issue(p_offer text, p_reason text, p_details text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ff_limit('report', 10, 300);
  if p_offer is null or p_offer !~ '^[a-z0-9-]{1,80}$' then raise exception 'Unknown offer.'; end if;
  if coalesce(p_reason, '') not in ('expired', 'broken-link', 'cost', 'suspicious', 'wrong-details', 'other') then raise exception 'Please choose what is wrong.'; end if;
  insert into public.ff_reports (offer_id, reason, details) values (p_offer, p_reason, app_private.ff_field(jsonb_build_object('d', p_details), 'd', 'Details', 0, 500));
end $$;

-- Adds one to a daily count. Unknown values are ignored, so the table cannot be filled with junk.
create or replace function public.ff_track(p_event text, p_item text default '', p_source text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_event, '') not in ('visit', 'new-visitor', 'returning', 'view', 'out', 'share', 'save', 'hub-link') then return; end if;
  if coalesce(p_source, '') not in ('', 'direct', 'search', 'whatsapp', 'telegram', 'facebook', 'other-social', 'qr', 'copy', 'native', 'card', 'newsletter', 'hub', 'other-site') then return; end if;
  if p_event in ('view', 'out', 'share', 'save') and not exists (select 1 from public.ff_offers where id = p_item) then return; end if;
  if p_event = 'hub-link' and coalesce(p_item, '') not in ('directory', 'family-hub', 'my-health', 'embassy', 'resources', 'add-listing', 'ewket-kids', 'newsletter') then return; end if;
  perform app_private.ff_limit('track', 300, 20000);
  insert into public.ff_daily as d (event, item, source) values (p_event, case when p_event in ('visit', 'new-visitor', 'returning') then '' else coalesce(p_item, '') end, coalesce(p_source, ''))
  on conflict (day, event, item, source) do update set n = d.n + 1;
end $$;

-- ---------------------------------------------------------------- management page
create or replace function public.ff_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare t date := app_private.ff_today(); since date := t - least(greatest(coalesce(p_days, 30), 1), 400);
begin
  if app_private.ff_role() is null then raise exception 'Free Finds staff only.' using errcode = '42501'; end if;
  return jsonb_build_object('role', app_private.ff_role(), 'today', t,
    'active', (select count(*) from public.ff_offers where status = 'published' and (end_date is null or end_date >= t)),
    'verified_recent', (select count(*) from public.ff_offers where status = 'published' and verified_date >= t - 30 and (end_date is null or end_date >= t)),
    'expired', (select count(*) from public.ff_offers where status = 'published' and end_date < t),
    'waiting', (select count(*) from public.ff_offers where status in ('draft', 'pending')),
    'submissions', (select count(*) from public.ff_submissions where status in ('new', 'reviewing')),
    'partners', (select count(*) from public.ff_partner_requests where status = 'new'),
    'partners_approved', (select count(*) from public.ff_partner_requests where status = 'approved'),
    'reports', (select count(*) from public.ff_reports where status = 'new'),
    'flagged', (select count(distinct offer_id) from public.ff_reports where status = 'new' and reason in ('suspicious', 'cost')),
    'totals', (select coalesce(jsonb_object_agg(event, s), '{}') from (select event, sum(n) s from public.ff_daily where day > since group by event) x),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'event', event, 'n', s) order by day), '[]') from (select day, event, sum(n) s from public.ff_daily where day > since and event in ('visit', 'out') group by day, event) x),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'n', s) order by s desc), '[]') from (select source, sum(n) s from public.ff_daily where day > since and event = 'visit' group by source) x),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('item', item, 'event', event, 'n', s) order by s desc), '[]') from (select item, event, sum(n) s from public.ff_daily where day > since and event in ('view', 'out', 'share', 'hub-link') group by item, event order by 3 desc limit 40) x));
end $$;

revoke execute on function public.ff_submit_offer(jsonb), public.ff_submit_partner(jsonb), public.ff_report_issue(text, text, text), public.ff_track(text, text, text), public.ff_dashboard(int) from public, anon;
grant execute on function public.ff_submit_offer(jsonb), public.ff_submit_partner(jsonb), public.ff_report_issue(text, text, text), public.ff_track(text, text, text) to anon, authenticated;
grant execute on function public.ff_dashboard(int) to authenticated;

-- First staff member: whoever is an active admin on the day this is installed. Review with: select * from ff_staff;
insert into public.ff_staff (user_id, role) select id, 'admin' from public.profiles where role = 'admin' and status = 'active' on conflict do nothing;
