// Tests supabase/health-phase1.sql against a local Postgres (PGlite) with a stub of Supabase's
// auth schema and roles. Synthetic users only. Focus: cross-account isolation, consent gating,
// admin separation, export and deletion.
//   node tools/test-health-db.mjs
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const db = new PGlite();
await db.exec(`
create role anon; create role authenticated;
create schema auth; create schema app_private;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
-- The existing directory admin rule, to prove it grants nothing here.
create table public.profiles (id uuid primary key, role text, status text);
create function app_private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active') $$;
grant usage on schema app_private to authenticated; grant execute on function app_private.is_admin() to authenticated;
`);
await db.exec(readFileSync(ROOT + 'supabase/health-phase1.sql', 'utf8'));

const U = { a: '00000000-0000-0000-0000-0000000000a1', b: '00000000-0000-0000-0000-0000000000b2', admin: '00000000-0000-0000-0000-0000000000ad' };
for (const [k, id] of Object.entries(U)) {
  await db.query('insert into auth.users values ($1, $2)', [id, k + '@example.test']);
  await db.query('insert into public.profiles values ($1, $2, $3)', [id, k === 'admin' ? 'admin' : 'member', 'active']);
}

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
async function as(who, q, params = []) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? U[who] : '']);
  await db.exec('set role ' + (who ? 'authenticated' : 'anon'));
  try { return { rows: (await db.query(q, params)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); }
}
const today = new Date().toISOString().slice(0, 10);
const diary = (who, label = 'Misir wat') => as(who, `insert into health.diary_entries (eaten_on, meal, item_kind, item_ref, label, grams, nutrients, data_quality)
  values ($1, 'lunch', 'dish', 'misir-wat', $2, 260, '{"kcal":330}', 'estimate-medium') returning id`, [today, label]);

// ---- signed-out visitors have no access at all
ok('anon cannot read diary', !!(await as(null, 'select * from health.diary_entries')).error);
ok('anon cannot insert diary', !!(await diary(null)).error);
ok('anon cannot call set_consent', !!(await as(null, "select health.set_consent('core_storage', true, '2026-12-03')")).error);
ok('anon cannot export', !!(await as(null, 'select health.export_my_data()')).error);

// ---- consent gating
let r = await diary('a');
ok('no consent, no storage', !!r.error, r);
ok('users cannot write consent rows directly', !!(await as('a', "insert into health.consents (purpose, policy_version, granted) values ('core_storage','2026-12-03',true)")).error);
r = await as('a', "select health.set_consent('core_storage', true, '2026-12-03')");
ok('grant consent via function', !r.error, r);
ok('bad policy version rejected', !!(await as('a', "select health.set_consent('core_storage', true, 'v1')")).error);
ok('unknown purpose rejected', !!(await as('a', "select health.set_consent('advertising', true, '2026-12-03')")).error);
r = await diary('a');
ok('with consent, A can log', r.rows && r.rows.length === 1, r);
const aEntry = r.rows[0].id;
await as('a', `insert into health.profiles (birth_year, height_cm, weight_kg, sex, allergens, considerations) values (1990, 170, 70, 'female', '{peanut}', '{"diabetesMeds": true}')`);
await as('a', `insert into health.water_logs (logged_on, ml) values ($1, 500)`, [today]);
r = await as('a', `insert into health.custom_foods (name, ingredients_text, allergens, may_contain) values ('Synthetic kolo', 'roasted barley, chickpeas', '{}', '{peanut}') returning allergens_known, source, may_contain`);
ok('custom food keeps may-contain and defaults to allergens unknown', r.rows && r.rows[0].allergens_known === false && r.rows[0].source === 'user' && r.rows[0].may_contain.join() === 'peanut', r);
r = await as('a', `insert into health.saved_recipes (name, per100g, serving_grams, allergens) values ('Synthetic family shiro', '{"kcal":120}', 250, '{wheat}') returning id`);
ok('A can save a recipe', r.rows && r.rows.length === 1, r);
await as('b', "select health.set_consent('core_storage', true, '2026-12-03')");
await diary('b', 'Shiro');

// ---- cross-account isolation
r = await as('b', 'select * from health.diary_entries');
ok('B sees only B rows', r.rows.length === 1 && r.rows[0].label === 'Shiro', r);
ok('B cannot read A profile', (await as('b', 'select * from health.profiles')).rows.length === 0);
ok('B cannot read A water', (await as('b', 'select * from health.water_logs')).rows.length === 0);
ok('B cannot read A custom foods', (await as('b', 'select * from health.custom_foods')).rows.length === 0);
ok('B cannot read A saved recipes', (await as('b', 'select * from health.saved_recipes')).rows.length === 0);
ok('B cannot read A consents', (await as('b', `select * from health.consents where user_id = '${U.a}'`)).rows.length === 0);
r = await as('b', `update health.diary_entries set label = 'hacked' where id = ${aEntry} returning id`);
ok('B cannot update A row', !r.error && r.rows.length === 0, r);
r = await as('b', `delete from health.diary_entries where id = ${aEntry} returning id`);
ok('B cannot delete A row', !r.error && r.rows.length === 0, r);
r = await as('b', `insert into health.diary_entries (user_id, eaten_on, meal, item_kind, item_ref, label, grams, data_quality) values ('${U.a}', '${today}', 'lunch', 'food', 'x', 'planted', 10, 'user-entered')`);
ok('B cannot insert as A', !!r.error, r);
r = await as('a', `update health.diary_entries set user_id = '${U.b}' where id = ${aEntry}`);
ok('A cannot give a row to B', !!r.error, r);
r = await as('b', `select health.has_consent('core_storage')`);
ok('has_consent only reports own consent', r.rows[0].has_consent === true);

// ---- admins of the directory get nothing here
await as('admin', "select health.set_consent('core_storage', true, '2026-12-03')");
r = await as('admin', 'select count(*)::int n from health.diary_entries');
ok('directory admin sees no other health rows', r.rows[0].n === 0, r);
ok('directory admin sees no profiles', (await as('admin', 'select * from health.profiles')).rows.length === 0);
ok('nobody can call purge from the API', !!(await as('admin', 'select health.purge_inactive(1)')).error);

// ---- validation
ok('grams must be positive', !!(await as('a', `insert into health.diary_entries (eaten_on, meal, item_kind, item_ref, label, grams, data_quality) values ('${today}', 'lunch', 'food', 'x', 'y', -5, 'user-entered')`)).error);
ok('meal must be known', !!(await as('a', `insert into health.diary_entries (eaten_on, meal, item_kind, item_ref, label, grams, data_quality) values ('${today}', 'brunchy', 'food', 'x', 'y', 5, 'user-entered')`)).error);
ok('adults only (birth year)', !!(await as('b', `insert into health.profiles (birth_year) values (${new Date().getFullYear() - 10})`)).error);
ok('boundary birth year needs the 18th-birthday answer', !!(await as('b', `insert into health.profiles (birth_year) values (${new Date().getFullYear() - 18})`)).error);
ok('eating-disorder answer forces calorie and weight features off', !!(await as('b', `insert into health.profiles (considerations) values ('{"eatingDisorder": true}')`)).error);
r = await as('b', `insert into health.profiles (birth_year, had_18, considerations, track_calories, track_weight) values (${new Date().getFullYear() - 18}, true, '{"eatingDisorder": true}', false, false) returning user_id`);
ok('boundary year with the answer, tracking off: accepted', r.rows && r.rows.length === 1, r);
ok('one water total per day', !!(await as('a', `insert into health.water_logs (logged_on, ml) values ($1, 250)`, [today])).error);
ok('activity source manual only', !!(await as('a', `insert into health.activity_logs (logged_on, activity, minutes, source) values ('${today}', 'walk', 30, 'fitbit')`)).error);

// ---- withdrawing consent stops new writes but keeps reads and deletes
await as('a', "select health.set_consent('core_storage', false, '2026-12-03')");
ok('after withdrawal, no new rows', !!(await diary('a')).error);
ok('after withdrawal, can still read own rows', (await as('a', 'select * from health.diary_entries')).rows.length === 1);
ok('after withdrawal, can still update nothing', !!(await as('a', `update health.diary_entries set grams = 100 where id = ${aEntry}`)).error);

// ---- export
r = await as('a', 'select health.export_my_data() d');
const ex = r.rows[0].d;
ok('export includes own diary', ex.diary.length === 1 && ex.diary[0].label === 'Misir wat', ex);
ok('export includes custom foods and saved recipes', ex.custom_foods.length === 1 && ex.saved_recipes.length === 1 && ex.saved_recipes[0].name === 'Synthetic family shiro', ex);
ok('export includes profile without user_id', ex.profile && ex.profile.weight_kg && !('user_id' in ex.profile));
ok('export has no other user data', !JSON.stringify(ex).includes('Shiro') && !JSON.stringify(ex).includes(U.b));
r = await as('a', 'select event from health.audit_events order by id');
ok('audit records events only', r.rows.map(x => x.event).join(',') === 'consent_granted,consent_withdrawn,data_exported', r);
const cols = (await db.query("select column_name from information_schema.columns where table_schema = 'health' and table_name = 'audit_events'")).rows.map(x => x.column_name).sort().join(',');
ok('audit table has no value columns', cols === 'created_at,event,id,user_id', cols);

// ---- deletion
r = await as('a', 'select health.delete_my_data()');
ok('delete runs', !r.error, r);
for (const t of ['profiles', 'diary_entries', 'water_logs', 'custom_foods', 'saved_recipes', 'consents', 'audit_events']) {
  const n = (await db.query(`select count(*)::int n from health.${t} where user_id = '${U.a}'`)).rows[0].n;
  ok('A rows gone from ' + t, n === 0, n);
}
ok("B's data untouched", (await db.query(`select count(*)::int n from health.diary_entries where user_id = '${U.b}'`)).rows[0].n === 1);
ok('anonymous deletion evidence kept', (await db.query("select count(*)::int n from health.audit_events where user_id is null and event = 'data_deleted'")).rows[0].n === 1);

// ---- account removal cascades
await db.query('delete from auth.users where id = $1', [U.b]);
ok('deleting the login deletes health rows', (await db.query(`select count(*)::int n from health.diary_entries where user_id = '${U.b}'`)).rows[0].n === 0);

// ---- RLS is on and forced everywhere
r = await db.query("select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'health' and c.relkind = 'r'");
ok('every health table has forced RLS', r.rows.length === 11 && r.rows.every(x => x.relrowsecurity && x.relforcerowsecurity), r.rows.filter(x => !x.relrowsecurity || !x.relforcerowsecurity));

console.log(`health database: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
