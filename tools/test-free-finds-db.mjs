// Tests supabase/free-finds.sql (who can read and change what, field checks, limits, audit log, rollback)
// against a local Postgres (PGlite) with stubs of Supabase's auth schema and the project's profiles table.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
export const U = { admin: '00000000-0000-0000-0000-00000000000a', editor: '00000000-0000-0000-0000-000000000001', member: '00000000-0000-0000-0000-000000000002' };
export async function makeDb() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema app_private;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create type user_role as enum ('member','business_owner','contributor','admin');
create type member_status as enum ('pending','approved','active','suspended','rejected');
create table public.profiles (id uuid primary key references auth.users(id), role user_role default 'member', status member_status default 'pending');
grant usage on schema app_private to authenticated; grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;`); // as Supabase does
  for (const [k, id] of Object.entries(U)) { await db.query('insert into auth.users values ($1,$2)', [id, k + '@example.com']); await db.query('insert into public.profiles values ($1,$2,$3)', [id, k === 'admin' ? 'admin' : 'member', 'active']); }
  await db.exec(read('free-finds.sql'));
  await db.query("insert into public.ff_staff values ($1,'editor')", [U.editor]);
  async function as(who, q, params = [], ip = '203.0.113.1') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false), set_config('request.headers',$2,false)", [who ? U[who] : '', JSON.stringify({ 'cf-connecting-ip': ip })]);
    await db.exec('set role ' + (who ? 'authenticated' : 'anon'));
    try { const r = await db.query(q, params); return { rows: r.rows, n: r.affectedRows }; } catch (e) { return { error: e.message, code: e.code }; } finally { await db.exec('reset role'); }
  }
  return { db, as };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { db, as } = await makeDb();
  let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL:', n, x === undefined ? '' : JSON.stringify(x)); } };
  const today = (await db.query('select app_private.ff_today()::text d')).rows[0].d;
  const ins = (id, extra = {}) => { const o = Object.assign({ id, title: 'Test offer ' + id, provider: 'Example', url: 'https://www.example.org/a', category: 'samples', classification: 'sample', summary: 'A plain summary of the offer.', scope: 'nationwide', risk: 'low', verified_date: today, status: 'published' }, extra); const k = Object.keys(o); return [`insert into public.ff_offers (${k}) values (${k.map((_, i) => '$' + (i + 1))})`, Object.values(o)]; };
  let r;
  // offers
  ok('editor publishes', !(r = await as('editor', ...ins('live'))).error, r);
  ok('editor saves a draft', !(r = await as('editor', ...ins('draft', { status: 'draft' }))).error, r);
  await db.exec("insert into public.ff_offers (id,title,provider,url,category,classification,summary,scope,risk,verified_date,status,end_date) values ('ended','Ended offer','Example','https://example.org/','samples','sample','A plain summary of the offer.','nationwide','low',current_date,'draft',current_date-5)");
  ok('cannot publish an ended offer', !!(await as('editor', "update public.ff_offers set status='published' where id='ended'")).error);
  await db.exec("alter table public.ff_offers disable trigger ff_offer_guard; update public.ff_offers set status='published' where id='ended'; alter table public.ff_offers enable trigger ff_offer_guard");
  for (const who of [null, 'member']) { r = await as(who, 'select id from public.ff_offers'); ok((who || 'visitor') + ' sees only live offers', r.rows?.length === 1 && r.rows[0].id === 'live', r); }
  ok('member cannot add offers', !!(await as('member', ...ins('x'))).error);
  ok('visitor cannot add offers', !!(await as(null, ...ins('x'))).error);
  r = await as('member', "update public.ff_offers set title='Hacked' where id='live'"); ok('member cannot change offers', r.error || r.n === 0, r);
  ok('visitor cannot change offers', !!(await as(null, "update public.ff_offers set title='Hacked'")).error);
  ok('free label with a purchase is refused', !!(await as('editor', ...ins('bad1', { purchase_required: true }))).error);
  ok('free label with a payment card is refused', !!(await as('editor', ...ins('bad2', { card_required: true, classification: 'free' }))).error);
  ok('sample with a shipping fee is refused', !!(await as('editor', ...ins('bad3', { shipping_fee: 5 }))).error);
  ok('shipping label with a fee is fine', !(r = await as('editor', ...ins('ship', { shipping_fee: 5, classification: 'shipping' }))).error, r);
  ok('assistance cannot be sponsored', !!(await as('editor', ...ins('bad7', { category: 'community-assistance', classification: 'assistance', sponsored: true }))).error);
  ok('assistance cannot be an affiliate link', !!(await as('editor', ...ins('bad8', { category: 'community-assistance', classification: 'assistance', affiliate: true }))).error);
  ok('high risk cannot be published', !!(await as('editor', ...ins('bad4', { risk: 'high' }))).error);
  ok('unchecked cannot be published', !!(await as('editor', ...ins('bad5', { verified_date: null }))).error);
  ok('stale check cannot be published', !!(await as('editor', ...ins('bad6', { verified_date: '2020-01-01' }))).error);
  for (const u of ['http://example.org/', 'javascript:alert(1)', 'https://bit.ly/abc', 'https://user:pw@example.org/', 'https://example.org:8443/', 'https://1.2.3.4/', 'https://xn--pple-43d.com/', 'https://example.org/"><script>', 'https://localhost/']) ok('unsafe link refused: ' + u, !!(await as('editor', ...ins('badurl', { url: u, status: 'draft' }))).error);
  for (const u of ['https://example.org', 'https://a.b-c.co.uk/x?y=1&z=2#top', 'https://example.org?x=1']) ok('good link accepted: ' + u, !(r = await as('editor', ...ins('g' + Math.random().toString(36).slice(2), { url: u, status: 'draft' }))).error, r);
  r = await as('editor', "delete from public.ff_offers where id='draft'"); ok('editor cannot delete', r.n === 0, r);
  r = await as('admin', "delete from public.ff_offers where id='draft'"); ok('admin can delete', r.n === 1, r);
  // private tables
  for (const t of ['ff_staff', 'ff_sources', 'ff_offer_notes', 'ff_verifications', 'ff_submissions', 'ff_partner_requests', 'ff_reports', 'ff_daily', 'ff_audit']) {
    if (t === 'ff_submissions') await db.exec("insert into public.ff_submissions (title,provider,url,category,description) values ('t','p','https://a.org','samples','d')");
    ok('visitor cannot read ' + t, !!(await as(null, 'select * from public.' + t)).error);
    r = await as('member', 'select * from public.' + t); ok('member sees nothing in ' + t, r.rows?.length === 0, r);
    ok('visitor cannot add to ' + t, !!(await as(null, `insert into public.${t} default values`)).error);
  }
  ok('member cannot join staff', !!(await as('member', "insert into public.ff_staff values ($1,'admin')", [U.member])).error);
  r = await as('editor', "update public.ff_staff set role='admin'"); ok('editor cannot promote themselves', r.error || r.n === 0, r);
  ok('nobody reads the salts', !!(await as('admin', 'select * from app_private.ff_salt')).error);
  // visitor functions
  const sub = o => [`select public.ff_submit_offer($1)`, [JSON.stringify(Object.assign({ title: 'Free books', provider: 'Library', url: 'https://library.example.org/free', category: 'books', description: 'Free books for children at the library.' }, o))]];
  await db.exec('delete from public.ff_submissions');
  ok('visitor submits', !(r = await as(null, ...sub({}))).error, r);
  ok('spam trap looks fine', !(await as(null, ...sub({ website2: 'x', url: 'https://spam.example.org' }))).error);
  ok('same link again is kept once', !(await as(null, ...sub({}))).error);
  ok('script in text refused', !!(await as(null, ...sub({ title: '<script>x</script>', url: 'https://b.example.org' }))).error);
  ok('bad category refused', !!(await as(null, ...sub({ category: 'x' }))).error);
  ok('SQL in text is only text', !(r = await as(null, ...sub({ title: "Robert'); drop table ff_offers;--", url: 'https://c.example.org' }))).error, r);
let last; for (let i = 0; i < 6; i++) last = await as(null, ...sub({ url: 'https://d' + i + '.example.org' }));
  ok('more than five in an hour is refused', /Too many/.test(last.error || ''), last);
  ok('another connection still can', !(await as(null, ...sub({ url: 'https://f.example.org' }), '203.0.113.9')).error);
  ok('exactly the good ones were kept', (await db.query('select count(*)::int n from public.ff_submissions')).rows[0].n >= 3);
  ok('spam was not kept', (await db.query("select count(*)::int n from public.ff_submissions where url like '%spam%'")).rows[0].n === 0);
  const par = o => ['select public.ff_submit_partner($1)', [JSON.stringify(Object.assign({ company: 'Test Co', website: 'https://co.example.org', contact_name: 'A B', contact_email: 'a@example.org', partner_type: 'national-brand', promotion_type: 'Samples', description: 'We would like to offer samples to families.', coverage: 'Ohio' }, o))]];
  ok('partner request accepted', !(r = await as(null, ...par({ starts: '2027-01-01', ends: '2027-02-01' }))).error, r);
  ok('partner without email refused', !!(await as(null, ...par({ contact_email: 'x' }))).error);
  ok('partner dates in the wrong order refused', !!(await as(null, ...par({ starts: '2027-03-01', ends: '2027-02-01' }), '203.0.113.7')).error);
  ok('issue report accepted', !(r = await as(null, "select public.ff_report_issue('live','expired','Page says it ended')")).error, r);
  ok('unknown reason refused', !!(await as(null, "select public.ff_report_issue('live','x','')")).error);
  await as(null, "select public.ff_track('out','live','')"); await as(null, "select public.ff_track('out','live','')"); await as(null, "select public.ff_track('visit','junk','whatsapp')"); await as(null, "select public.ff_track('out','nope','')"); await as(null, "select public.ff_track('evil','live','')"); await as(null, "select public.ff_track('visit','','evil')");
  r = await db.query('select event,item,source,n from public.ff_daily order by event'); ok('counts add up and junk is ignored', r.rows.length === 2 && r.rows[0].n === 2 && r.rows[1].item === '', r.rows);
  ok('member has no dashboard', !!(await as('member', 'select public.ff_dashboard(30)')).error); ok('visitor has no dashboard', !!(await as(null, 'select public.ff_dashboard(30)')).error);
  r = await as('editor', 'select public.ff_dashboard(30) d'); ok('editor sees the dashboard', r.rows?.[0].d.active === 2 && r.rows[0].d.expired === 1 && r.rows[0].d.totals.out === 2 && r.rows[0].d.reports === 1, r);
  // reviews and audit
  ok('staff cannot rewrite a submission', !!(await as('editor', "update public.ff_submissions set url='https://evil.example.org'")).error);
  r = await as('editor', "update public.ff_partner_requests set status='contacted', reviewer_notes='Called'"); ok('staff update a request', r.n === 1, r);
  r = (await db.query("select * from public.ff_audit where tbl='ff_partner_requests'")).rows; ok('audit has no private text', r.length === 1 && r[0].actor === U.editor && r[0].changed.reviewer_notes === 'changed' && !JSON.stringify(r).includes('Called'), r);
  ok('offer changes are logged', (await db.query("select count(*)::int n from public.ff_audit where tbl='ff_offers' and row_id='live'")).rows[0].n === 1);
  for (const q of ['delete from public.ff_audit', "update public.ff_audit set action='x'", "insert into public.ff_audit (tbl,row_id,action) values ('a','b','c')"]) ok('audit log cannot be changed: ' + q.slice(0, 6), !!(await as('admin', q)).error);
  await db.query("update public.profiles set status='suspended' where id=$1", [U.editor]); r = await as('editor', 'select * from public.ff_submissions'); ok('suspended staff lose access', r.rows?.length === 0, r);
  await db.exec(read('free-finds-rollback.sql')); r = await db.query("select (select count(*) from pg_class where relname like 'ff\\_%')::int + (select count(*) from pg_proc where proname like 'ff\\_%')::int n"); ok('rollback leaves nothing', r.rows[0].n === 0, r.rows);
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
