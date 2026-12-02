// Tests supabase/family-hub-live-sessions.sql (on top of family-hub-phase1.sql) against a
// local Postgres (PGlite) with a stub of Supabase's auth schema, roles and is_admin().
// Requires: npm i -D @electric-sql/pglite
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');

const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create schema extensions; create schema app_private;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
  select decode(string_agg(lpad(to_hex((random()*255)::int), 2, '0'), ''), 'hex') from generate_series(1, n) $$;
grant usage on schema extensions to anon, authenticated; grant execute on function extensions.gen_random_bytes(int) to anon, authenticated;
create type user_role as enum ('member','business_owner','contributor','admin');
create type member_status as enum ('pending','approved','active','suspended','rejected');
create table public.profiles (id uuid primary key references auth.users(id), full_name text, city text, state text, role user_role default 'member', status member_status default 'pending');
create function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active') $$;
grant usage on schema app_private to authenticated; grant usage on schema public to anon, authenticated, service_role;
grant execute on function app_private.is_admin() to authenticated;
`);
await db.exec(readFileSync(ROOT + '/supabase/family-hub-phase1.sql', 'utf8'));
await db.exec(readFileSync(ROOT + '/supabase/family-hub-live-sessions.sql', 'utf8'));

const U = { admin: 'a0000000-0000-0000-0000-00000000000a', head: 'a0000000-0000-0000-0000-000000000001', rel: 'a0000000-0000-0000-0000-000000000002',
  phead: 'a0000000-0000-0000-0000-000000000003', stranger: 'a0000000-0000-0000-0000-000000000004' };
for (const [k, id] of Object.entries(U)) {
  await db.query('insert into auth.users values ($1, $2)', [id, k + '@example.com']);
  await db.query('insert into public.profiles (id, role, status) values ($1, $2, $3)', [id, k === 'admin' ? 'admin' : 'member', k === 'admin' ? 'active' : 'pending']);
}
let pass = 0, fail = 0;
async function as(who, q, params = []) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who && who !== 'service' ? U[who] : '']);
  await db.exec('set role ' + (who === 'service' ? 'service_role' : who ? 'authenticated' : 'anon'));
  try { return { rows: (await db.query(q, params)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); }
}
function ok(name, cond, extra) { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } }

// Families: one approved (head + relative), one still pending.
let r = await as('head', "select public.fh_register_family('Ayele','Samra Ayele','United States','US','Ohio','Columbus','',true) id");
const fid = r.rows[0].id;
await as('admin', `select public.fh_admin_set_status(${fid}, 'approved')`);
r = await as('head', 'select public.fh_get_invite() i');
await as('rel', `select public.fh_join_family($1,'Biruk Ayele','brother','United States','US','Ohio','Columbus')`, [r.rows[0].i.code]);
await as('phead', "select public.fh_register_family('Tesfaye','Abel Tesfaye','Canada','CA','Ontario','Toronto','',true) id");

const save = (who, args) => as(who, 'select public.fh_admin_save_session($1,$2,$3,$4,$5,$6,$7,$8,$9) id', args);
const future = new Date(Date.now() + 3 * 86400000).toISOString(), past = new Date(Date.now() - 3 * 86400000).toISOString();

// Who can schedule
r = await save('head', [null, 'Advent class', 'class', 'Biruk', '', future, 60, 6, 'https://meet.google.com/abc-defg-hij']);
ok('head of family cannot schedule', /Admins only/.test(r.error || ''), r);
r = await save(null, [null, 'Advent class', 'class', 'Biruk', '', future, 60, 6, 'https://meet.google.com/abc-defg-hij']);
ok('signed-out visitor cannot schedule', !!r.error, r);
r = await save('admin', [null, 'Advent class', 'class', 'Biruk', '', future, 60, 6, 'http://meet.google.com/x']);
ok('join link must be https', /https/.test(r.error || ''), r);
r = await save('admin', [null, 'Old', 'class', '', '', past, 60, null, 'https://meet.google.com/x']);
ok('cannot schedule in the past', /passed/.test(r.error || ''), r);
r = await save('admin', [null, 'Advent class', 'webinar', '', '', future, 60, null, 'https://meet.google.com/x']);
ok('kind must be class or broadcast', !!r.error, r);
r = await save('admin', [null, 'Advent class', 'class', 'Biruk Ayele', 'Bring questions.', future, 60, 6, 'https://meet.google.com/abc-defg-hij']);
ok('admin schedules a class', r.rows && r.rows[0].id, r);
const s1 = r.rows[0].id;
r = await save('admin', [null, 'Talk by Abba Gebre Mariam', 'broadcast', 'Abba Gebre Mariam', '', future, 120, null, 'https://www.youtube.com/live/xyz']);
const s2 = r.rows[0].id;
r = await save('admin', [s1, 'Advent class (updated)', 'class', 'Biruk Ayele', 'Bring questions.', future, 90, 6, 'https://meet.google.com/abc-defg-hij']);
ok('admin edits a session', !r.error && r.rows[0].id === s1, r);

// Who can see sessions and join links
r = await as('rel', 'select id, title, join_url from public.live_sessions order by id');
ok('member of approved family sees sessions with join link', r.rows && r.rows.length === 2 && r.rows[0].title === 'Advent class (updated)' && r.rows[0].join_url.includes('meet.google.com'), r);
r = await as('phead', 'select id from public.live_sessions');
ok('pending family sees nothing', r.rows && r.rows.length === 0, r);
r = await as('stranger', 'select id from public.live_sessions');
ok('signed-in person with no family sees nothing', r.rows && r.rows.length === 0, r);
r = await as(null, 'select id from public.live_sessions');
ok('signed-out visitor cannot read sessions', !!r.error, r);
r = await as('rel', `update public.live_sessions set title = 'x' where id = ${s1}`);
ok('members cannot change sessions directly', !!r.error, r);
r = await as('admin', 'select count(*)::int n from public.live_sessions');
ok('admin sees all sessions', r.rows[0].n === 2, r);

// Cancel, recording, delete
r = await as('rel', `select public.fh_admin_cancel_session(${s2}, true)`);
ok('member cannot cancel', !!r.error, r);
r = await as('admin', `select public.fh_admin_cancel_session(${s2}, true)`);
r = await as('rel', `select cancelled from public.live_sessions where id = ${s2}`);
ok('admin cancels; members see it as cancelled', r.rows[0].cancelled === true, r);
r = await as('admin', `select public.fh_admin_set_recording(${s1}, 'not a link')`);
ok('recording must be a link', /https/.test(r.error || ''), r);
r = await as('admin', `select public.fh_admin_set_recording(${s1}, 'https://youtu.be/rec1')`);
r = await as('rel', `select recording_url from public.live_sessions where id = ${s1}`);
ok('recording added', r.rows[0].recording_url === 'https://youtu.be/rec1', r);

// Inviting everyone: counts for admins, email list only for the service role (Edge Function)
r = await as('admin', 'select public.fh_admin_member_count() c');
ok('admin sees how many people an email reaches', r.rows[0].c.families === 1 && r.rows[0].c.people === 2, r);
r = await as('head', 'select public.fh_admin_member_count() c');
ok('non-admin cannot count members', !!r.error, r);
r = await as('admin', 'select * from public.fh_session_recipients()');
ok('even admins cannot read the email list directly', !!r.error, r);
r = await as('rel', 'select * from public.fh_session_recipients()');
ok('members cannot read the email list', !!r.error, r);
r = await as(null, 'select * from public.fh_session_recipients()');
ok('signed-out visitors cannot read the email list', !!r.error, r);
r = await as('service', 'select email from public.fh_session_recipients()');
ok('service role gets approved families\' members only', r.rows && r.rows.map(x => x.email).sort().join() === 'head@example.com,rel@example.com', r);
r = await as('rel', `select public.fh_mark_session_invited(${s1}, 2)`);
ok('members cannot mark a session invited', !!r.error, r);
r = await as('service', `select public.fh_mark_session_invited(${s1}, 2)`);
r = await as('admin', `select invite_count from public.live_sessions where id = ${s1}`);
ok('invite count recorded', r.rows[0].invite_count === 2, r);

r = await as('admin', `select public.fh_admin_delete_session(${s2})`);
r = await as('admin', 'select count(*)::int n from public.live_sessions');
ok('admin deletes a session', r.rows[0].n === 1, r);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
