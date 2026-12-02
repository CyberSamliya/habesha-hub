// Tests supabase/family-hub-phase1.sql against a local Postgres (PGlite) with a stub of
// Requires: npm i -D @electric-sql/pglite (and playwright-core + axe-core for the browser test).
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
// Supabase's auth schema, roles and the project's existing profiles / is_admin().
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const sql = readFileSync(REPO_ROOT + '/supabase/family-hub-phase1.sql', 'utf8');
await db.exec(`
create role anon; create role authenticated;
create schema auth; create schema extensions; create schema app_private;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
  select decode(string_agg(lpad(to_hex((random()*255)::int), 2, '0'), ''), 'hex') from generate_series(1, n) $$;
grant usage on schema extensions to anon, authenticated; grant execute on function extensions.gen_random_bytes(int) to anon, authenticated;
create type user_role as enum ('member','business_owner','contributor','admin');
create type member_status as enum ('pending','approved','active','suspended','rejected');
create table public.profiles (id uuid primary key references auth.users(id), full_name text, city text, state text, role user_role default 'member', status member_status default 'pending');
create function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active') $$;
grant usage on schema app_private to authenticated; grant usage on schema public to anon, authenticated;
grant execute on function app_private.is_admin() to authenticated;
`);
await db.exec(sql);

const U = { admin: '00000000-0000-0000-0000-00000000000a', head: '00000000-0000-0000-0000-000000000001', rel: '00000000-0000-0000-0000-000000000002',
  other: '00000000-0000-0000-0000-000000000003', stranger: '00000000-0000-0000-0000-000000000004', rel2: '00000000-0000-0000-0000-000000000005' };
for (const [k, id] of Object.entries(U)) {
  await db.query('insert into auth.users values ($1, $2)', [id, k + '@example.com']);
  await db.query('insert into public.profiles (id, role, status) values ($1, $2, $3)', [id, k === 'admin' ? 'admin' : 'member', k === 'admin' ? 'active' : 'pending']);
}

let pass = 0, fail = 0;
async function as(who, q, params = []) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? U[who] : '']);
  await db.exec('set role ' + (who ? 'authenticated' : 'anon'));
  try { return { rows: (await db.query(q, params)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); }
}
function ok(name, cond, extra) { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } }

// Signed-out visitors
ok('anon cannot read families', !!(await as(null, 'select * from public.families')).error);
ok('anon cannot register', !!(await as(null, "select public.fh_register_family('Ayele','Samra Ayele','United States','US','Ohio','Columbus','',true)")).error);

// Head registers
let r = await as('head', "select public.fh_register_family('The Ayele Family','Samra Ayele','United States','US','Ohio','Columbus','St Mary',false) id");
ok('must accept responsibilities', !!r.error && /accept/.test(r.error), r);
r = await as('head', "select public.fh_register_family('The Ayele Family','Samra Ayele','United States','US','Ohio','Columbus','St Mary',true) id");
ok('register works', r.rows && r.rows[0].id, r);
const fid = r.rows[0].id;
r = await as('head', 'select name, status from public.families');
ok('name cleaned, pending', r.rows.length === 1 && r.rows[0].name === 'Ayele' && r.rows[0].status === 'pending', r);
r = await as('other', "select public.fh_family_name_taken('ayele family','columbus','us') t");
ok('duplicate detected', r.rows[0].t === true, r);
r = await as('head', "select public.fh_register_family('Second','Samra Ayele','United States','US','Ohio','Columbus','',true)");
ok('one family per person', /already in a family/.test(r.error || ''), r);
r = await as('head', 'select public.fh_get_invite() i');
ok('no invite before approval', /approved/.test(r.error || ''), r);
r = await as('head', 'select public.fh_me() m');
ok('me shows head + pending', r.rows[0].m.role === 'head' && r.rows[0].m.status === 'pending' && r.rows[0].m.is_admin === false, r);

// Admin
r = await as('head', 'select * from public.fh_admin_families()');
ok('non-admin blocked from admin list', !!r.error, r);
r = await as('admin', 'select * from public.fh_admin_families()');
ok('admin sees families with head email', r.rows.length === 1 && r.rows[0].head_email === 'head@example.com' && Number(r.rows[0].people) === 1, r);
r = await as('head', `select public.fh_admin_set_status(${fid}, 'approved')`);
ok('head cannot approve self', !!r.error, r);
r = await as('admin', `select public.fh_admin_set_status(${fid}, 'approved')`);
ok('admin approves', !r.error, r);

// Invites
r = await as('head', 'select public.fh_get_invite() i');
ok('invite created', r.rows && /^AYELE-[A-Z2-9]{6}$/.test(r.rows[0].i.code), r);
const code = r.rows[0].i.code;
r = await as('head', 'select public.fh_get_invite() i');
ok('same invite returned', r.rows[0].i.code === code, r);
r = await as(null, 'select public.fh_invite_preview($1) p', [code.toLowerCase()]);
ok('anon preview works', r.rows[0].p && r.rows[0].p.family === 'Ayele' && r.rows[0].p.head === 'Samra', r);
r = await as(null, "select public.fh_invite_preview('AYELE-ZZZZZZ') p");
ok('bad code gives nothing', r.rows[0].p === null, r);
r = await as('stranger', 'select * from public.family_invites');
ok('stranger cannot list invites', r.rows && r.rows.length === 0, r);

// Relative joins
r = await as('rel', "select public.fh_join_family($1,'Biruk Ayele','brother','United States','US','Maryland','Greenbelt') id", [code]);
ok('relative joins directly', !r.error, r);
r = await as('rel', "select public.fh_join_family($1,'Biruk Ayele','brother','United States','US','Maryland','Greenbelt') id", [code]);
ok('cannot join twice', /already in a family/.test(r.error || ''), r);
r = await as('rel2', "select public.fh_join_family($1,'X','king','United States','US','Ohio','Columbus') id", [code]);
ok('bad relationship rejected', !!r.error, r);
r = await as('rel', 'select name, relationship from public.family_people order by id');
ok('member sees own family', r.rows.length === 2, r);
r = await as('stranger', 'select * from public.family_people');
ok('stranger sees no people', r.rows.length === 0, r);
r = await as('stranger', 'select * from public.families');
ok('stranger sees no families', r.rows.length === 0, r);
r = await as('rel', 'select public.fh_get_invite() i');
ok('member cannot invite', !!r.error, r);
r = await as('rel', 'select public.fh_add_child($1)', ['Liya']);
ok('member cannot add child', !!r.error, r);
r = await as('rel', 'select * from public.fh_family_directory()');
ok('member sees directory', r.rows.length === 1, r);
r = await as('stranger', 'select * from public.fh_family_directory()');
ok('stranger directory empty', r.rows.length === 0, r);
r = await as('rel', "insert into public.families (name, head_id, country, country_code, city) values ('Hack', $1, 'US', 'US', 'X')", [U.rel]);
ok('no direct inserts', !!r.error, r);
r = await as('rel', "update public.family_people set relationship = 'other'");
ok('no direct updates', !!r.error, r);

// Head tools
r = await as('head', "select public.fh_add_child('Liya') id");
ok('head adds child', !r.error, r);
const childId = r.rows[0].id;
r = await as('head', 'select id from public.family_people where user_id = $1', [U.rel]);
const relPid = r.rows[0].id;
r = await as('head', 'select public.fh_set_co_head($1)', [relPid]);
ok('head sets co-head', !r.error, r);
r = await as('head', 'select public.fh_set_co_head($1)', [childId]);
ok('child cannot be co-head', !!r.error, r);
r = await as('rel', 'select (public.fh_me())->>\'role\' role');
ok('co-head role', r.rows[0].role === 'co-head', r);
r = await as('rel', 'select public.fh_get_invite() i');
ok('co-head can invite', !r.error && r.rows[0].i.code === code, r);
r = await as('rel', "select public.fh_update_family('We are the Ayele family.','St Mary')");
ok('co-head edits intro', !r.error, r);
r = await as('rel', 'select public.fh_set_co_head(null)');
ok('co-head cannot change co-head', !!r.error, r);
r = await as('head', 'select public.fh_get_invite(true) i');
ok('renew gives new code', r.rows[0].i.code !== code, r);
r = await as(null, 'select public.fh_invite_preview($1) p', [code]);
ok('old code revoked', r.rows[0].p === null, r);
const code2 = (await as('head', 'select public.fh_get_invite() i')).rows[0].i.code;
r = await as('other', "select public.fh_join_family($1,'Hana Ayele','sister','Ethiopia','ET','Addis Ababa','Addis Ababa') id", [code2]);
ok('second relative joins', !r.error, r);
r = await as('head', 'select id from public.family_people where user_id = $1', [U.other]);
const otherPid = r.rows[0].id;
r = await as('rel', 'select public.fh_remove_person($1)', [otherPid]);
ok('co-head removes member', !r.error, r);
r = await as('rel', 'select public.fh_remove_person(id) from public.family_people where user_id = $1', [U.head]);
ok('cannot remove head', /cannot be removed/.test(r.error || ''), r);
r = await as('head', 'select public.fh_leave_family()');
ok('head cannot leave', !!r.error, r);
r = await as('head', 'select public.fh_transfer_head($1)', [relPid]);
ok('transfer head', !r.error, r);
r = await as('rel', 'select public.fh_me() m');
ok('new head; co-head cleared', r.rows[0].m.role === 'head', r);
r = await as('head', 'select public.fh_leave_family()');
ok('old head can now leave', !r.error, r);
r = await as('head', 'select public.fh_me() m');
ok('left family', r.rows[0].m.family_id === undefined, r);

// Admin tools
r = await as('admin', 'select public.fh_admin_replace_head($1, $2)', [fid, childId]);
ok('cannot make child head', !!r.error, r);
r = await as('admin', "select public.fh_admin_make_admin('STRANGER@example.com') ok");
ok('make admin', r.rows[0].ok === true, r);
r = await as('stranger', "select (public.fh_me())->>'is_admin' a");
ok('stranger now admin', r.rows[0].a === 'true', r);
r = await as('rel', "select public.fh_admin_make_admin('head@example.com') ok");
ok('non-admin cannot make admin', !!r.error, r);

// Declined head can start again
r = await as('rel2', "select public.fh_register_family('Tesfaye','Abel Tesfaye','Canada','CA','Ontario','Toronto','',true) id");
const f2 = r.rows[0].id;
await as('admin', `select public.fh_admin_set_status(${f2}, 'declined')`);
r = await as('rel2', "select public.fh_register_family('Tesfaye','Abel Tesfaye','Canada','CA','Ontario','Toronto','',true) id");
ok('declined head re-registers', !r.error, r);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
