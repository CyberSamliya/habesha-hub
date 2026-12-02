// End-to-end test of the Family Hub page against a local copy of the database.
// Requires: npm i -D @electric-sql/pglite (and playwright-core + axe-core for the browser test).
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
// A mock of Supabase Auth and PostgREST runs inside Playwright's request routing and
// executes every call against PGlite with the real access rules (family-hub-phase1.sql).
import { PGlite } from '@electric-sql/pglite';
import { chromium } from 'playwright-core';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const REPO = REPO_ROOT, SUPA = 'https://yfzydixypuronzoeargv.supabase.co';
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role;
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
create table public.lesson_uploads (id bigint generated always as identity primary key, part smallint, title text, kind text, file_path text, url text, created_at timestamptz default now());
grant select on public.lesson_uploads to anon, authenticated;
`);
await db.exec(readFileSync(REPO + '/supabase/family-hub-phase1.sql', 'utf8'));
await db.exec('grant usage on schema public to service_role');
await db.exec(readFileSync(REPO + '/supabase/family-hub-live-sessions.sql', 'utf8'));

// ---------------------------------------------------------------- mock Supabase
const users = new Map(), tokens = new Map(), mails = [], brevo = { configured: true };
let lock = Promise.resolve();
const serial = fn => { const p = lock.then(fn, fn); lock = p.catch(() => {}); return p; };
async function addUser(email, password, meta, confirmed, admin) {
  const id = randomUUID();
  await db.query('insert into auth.users values ($1,$2)', [id, email]);
  await db.query('insert into public.profiles (id, full_name, role, status) values ($1,$2,$3,$4)', [id, meta.full_name || '', admin ? 'admin' : 'member', admin ? 'active' : 'pending']);
  const u = { id, email, password, confirmed, meta }; users.set(email, u); return u;
}
function sessionFor(u) {
  const t = 'tok-' + randomUUID(); tokens.set(t, u);
  return { access_token: t, refresh_token: 'r' + t, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: u.email, user_metadata: u.meta } };
}
async function asUser(u, q, params) {
  return serial(async () => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [u ? u.id : '']);
    await db.exec('set role ' + (u ? 'authenticated' : 'anon'));
    try { return await db.query(q, params); } finally { await db.exec('reset role'); }
  });
}
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
const ident = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad identifier ' + s); return s; };
async function supabase(route) {
  const req = route.request(), url = new URL(req.url()), p = url.pathname, method = req.method();
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  const auth = (req.headers().authorization || '').replace('Bearer ', ''), u = tokens.get(auth) || null;
  try {
    if (p === '/auth/v1/signup') {
      if (users.has(body.email)) return json(route, 200, { id: randomUUID(), identities: [] });
      const nu = await addUser(body.email, body.password, body.data || {}, false);
      const s = sessionFor(nu);
      mails.push({ to: body.email, type: 'signup', link: url.searchParams.get('redirect_to') + '#access_token=' + s.access_token + '&refresh_token=' + s.refresh_token + '&expires_at=' + s.expires_at + '&type=signup' });
      return json(route, 200, { id: nu.id, email: nu.email, identities: [{ id: 'x' }] });
    }
    if (p === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password') {
        const x = users.get(body.email);
        if (!x || x.password !== body.password) return json(route, 400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        if (!x.confirmed) return json(route, 400, { error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
        return json(route, 200, sessionFor(x));
      }
      const x = tokens.get(String(body.refresh_token).slice(1)); if (!x) return json(route, 400, { msg: 'Invalid Refresh Token' });
      return json(route, 200, sessionFor(x));
    }
    if (p === '/auth/v1/user') {
      if (!u) return json(route, 401, { msg: 'invalid JWT' });
      u.confirmed = true;
      if (method === 'PUT') u.password = body.password;
      return json(route, 200, { id: u.id, email: u.email, user_metadata: u.meta });
    }
    if (p === '/auth/v1/recover') {
      const x = users.get(body.email);
      if (x) { const s = sessionFor(x); mails.push({ to: body.email, type: 'recovery', link: url.searchParams.get('redirect_to') + '#access_token=' + s.access_token + '&refresh_token=' + s.refresh_token + '&expires_at=' + s.expires_at + '&type=recovery' }); }
      return json(route, 200, {});
    }
    // Email code sign-in (signInWithOtp with create_user: false, then verify).
    if (p === '/auth/v1/otp') {
      const x = users.get(body.email);
      if (!x || body.create_user !== false) return json(route, 422, { error_code: 'otp_disabled', msg: 'Signups not allowed for otp' });
      const code = String(Math.floor(100000 + Math.random() * 900000)); x.otp = code;
      mails.push({ to: body.email, type: 'otp', code });
      return json(route, 200, {});
    }
    if (p === '/auth/v1/verify') {
      const x = users.get(body.email);
      if (!x || body.type !== 'email' || !x.otp || x.otp !== body.token) return json(route, 403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      x.otp = null; x.confirmed = true;
      return json(route, 200, sessionFor(x));
    }
    if (p === '/auth/v1/logout' || p === '/auth/v1/resend') return json(route, 204);
    if (p === '/functions/v1/fh-invite-session') {
      // Same checks and replies as supabase/functions/fh-invite-session; "sends" into mails.
      if (!u) return json(route, 401, { message: 'Please sign in as an admin.' });
      const m = (await asUser(u, 'select public.fh_me() m')).rows[0].m;
      if (!m.is_admin) return json(route, 403, { message: 'Only Family Hub admins can invite all families.' });
      if (!brevo.configured) return json(route, 503, { code: 'not_configured', message: 'Email invitations are not switched on yet.' });
      const asService = q => serial(async () => { await db.exec('reset role'); await db.exec('set role service_role'); try { return (await db.query(q)).rows; } finally { await db.exec('reset role'); } });
      const [sess] = (await db.query('select * from public.live_sessions where id = $1', [body.session_id])).rows;
      if (!sess) return json(route, 404, { message: 'Session not found.' });
      if (sess.invited_at && Date.now() - new Date(sess.invited_at).getTime() < 600000 && !body.force) return json(route, 409, { code: 'recently_invited', message: 'Everyone was invited a few minutes ago.' });
      const to = await asService('select * from public.fh_session_recipients()');
      to.forEach(r => mails.push({ to: r.email, type: 'live', session: sess.id }));
      await asService('select public.fh_mark_session_invited(' + Number(sess.id) + ', ' + to.length + ')');
      return json(route, 200, { sent: to.length, failed: 0 });
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = ident(p.slice(13)), keys = Object.keys(body);
      const meta = (await db.query('select proretset from pg_proc where proname = $1', [fn])).rows[0];
      const r = await asUser(u, `select * from public.${fn}(${keys.map((k, i) => ident(k) + ' => $' + (i + 1)).join(', ')})`, keys.map(k => body[k]));
      return json(route, 200, meta.proretset ? r.rows : r.rows[0][fn]);
    }
    if (p.startsWith('/rest/v1/') && method === 'GET') {
      const table = ident(p.slice(9)), cols = (url.searchParams.get('select') || '*').split(',').map(c => c === '*' ? c : ident(c));
      const where = [], vals = [];
      for (const [k, v] of url.searchParams) {
        if (k === 'select' || k === 'order') continue;
        const [op, ...rest] = v.split('.'); if (op !== 'eq') throw new Error('op ' + op);
        vals.push(rest.join('.')); where.push(ident(k) + '::text = $' + vals.length);
      }
      const order = (url.searchParams.get('order') || '').split(',').filter(Boolean).map(o => { const [c, d] = o.split('.'); return ident(c) + (d === 'desc' ? ' desc' : ' asc'); });
      const r = await asUser(u, `select ${cols.join(',')} from public.${table}${where.length ? ' where ' + where.join(' and ') : ''}${order.length ? ' order by ' + order.join(',') : ''}`, vals);
      return json(route, 200, r.rows);
    }
    return json(route, 404, { message: 'not mocked: ' + method + ' ' + p });
  } catch (e) { return json(route, 400, { message: e.message }); }
}

// ---------------------------------------------------------------- static site
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((req, res) => {
  const f = path.join(REPO, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(REPO) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(8137);
const SITE = 'http://localhost:8137/family-hub.html';

// ---------------------------------------------------------------- tests
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const errors = [];
async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.route(SUPA + '/**', supabase);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(name + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_FAILED|status of 40|status of 422|status of 503/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const visible = (page, sel) => page.isVisible(sel);
const text = (page, sel) => page.textContent(sel);
async function axe(page, label) {
  const v = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(x => x.id + ':' + x.nodes.map(n => n.target).join('|')));
  ok(!v.length, 'accessibility scan: ' + label + (v.length ? ' ' + v.join(', ') : ''));
  for (const w of [320, 1100]) { await page.setViewportSize({ width: w, height: 900 }); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits ' + w + 'px: ' + label); }
}
const lastMail = (to, type) => mails.filter(m => m.to === to && m.type === type).pop();
// The signed-in hub shows one section at a time; this moves to one the way the navigation does.
async function view(page, v) {
  await page.evaluate(h => { location.hash = h; }, v);
  await page.waitForFunction(x => { const a = document.querySelector('#tabs [aria-current="page"]'); return a && a.dataset.view === x; }, v);
}
async function pickPlace(page, p, cc, st, city) {
  await page.selectOption('#' + p + 'Country', cc);
  await page.waitForFunction(id => !document.getElementById(id).disabled, p + 'State');
  await page.selectOption('#' + p + 'State', st);
  await page.selectOption('#' + p + 'City', city);
}

await addUser('admin@example.com', 'adminpass1', { full_name: 'Hub Admin' }, true, true);

// 1. Head of family starts a family
const head = await person('head');
await head.goto(SITE);
await head.waitForSelector('#door:not([hidden])');
ok(await visible(head, '#door') && !(await visible(head, '#hub')), 'signed-out visitor sees the front door only');
await axe(head, 'front door');
await head.click('[data-go="start"]');
await axe(head, 'responsibilities step');
ok((await text(head, '#flowH')).includes('Head of your Family') && (await text(head, '#flowSteps')) === 'Step 1 of 3', 'responsibilities shown first, step 1 of 3');
await head.click('#roleNext');
ok((await text(head, '#roleErr')).includes('tick'), 'cannot continue without accepting');
await head.check('#rAccept'); await head.click('#roleNext');
await head.fill('#acName', 'Samra Ayele'); await head.fill('#acEmail', 'samra@example.com'); await head.fill('#acPass', 'short');
await head.click('#stepAccount button[type=submit]');
ok((await text(head, '#accErr')).includes('8 characters'), 'password length checked');
await head.fill('#acPass', 'goodpassword1'); await head.click('#stepAccount button[type=submit]');
await head.waitForSelector('#stepEmail:not([hidden])');
ok((await text(head, '#sentTo')) === 'samra@example.com', 'asked to confirm email');
// Confirms on another device: the saved choice comes from the account, not this browser.
const head2 = await person('head-phone');
await head2.goto(lastMail('samra@example.com', 'signup').link);
await head2.waitForSelector('#stepFamily:not([hidden])');
ok(true, 'confirmation link on another device continues to the family step');
await axe(head2, 'family step');
await head2.fill('#fName', 'The Ayele Family');
ok((await text(head2, '#fNameShow')) === 'Ayele', 'family name preview cleans "The ... Family"');
await head2.click('#stepFamily button[type=submit]');
ok((await text(head2, '#famErr')).includes('country'), 'location required');
await pickPlace(head2, 'f', 'US', 'Ohio', 'Columbus');
await head2.fill('#fParish', 'Debre Selam');
await head2.click('#stepFamily button[type=submit]');
await head2.waitForSelector('#hub:not([hidden])');
ok(await visible(head2, '#pendingBox') && (await text(head2, '#pendingText')).includes('reviews every new family'), 'family waits for approval');
ok(await visible(head2, '#home') && !(await visible(head2, '#myfamily')), 'signed in: Home is shown first, one section at a time');
ok((await text(head2, '#todo')).includes('Write a short introduction'), 'Home lists the next thing to do');
ok(!(await visible(head2, '#tabs a[data-view="learn"]')) && !(await visible(head2, '#tabs a[data-view="admin"]')), 'navigation hides sections a pending family cannot use yet');
await head2.click('#tileFamily'); await head2.waitForFunction(() => document.querySelector('#tabs [aria-current="page"]').dataset.view === 'family');
ok(true, 'Home tile opens My family');
ok(await visible(head2, '#dashboard') && await visible(head2, '#inviteLocked'), 'dashboard shown, invites locked until approved');
ok(!(await visible(head2, '#teaching')) && !(await visible(head2, '#adminArea')), 'teaching hidden until approved; no admin area');
ok((await text(head2, '#myfH')) === 'The Ayele family', 'my family heading');
await head2.fill('#iText', 'We are the Ayele family from Columbus.'); await head2.click('#introForm button');
await head2.waitForFunction(() => document.getElementById('introMsg').textContent === 'Saved.');
ok(true, 'intro saved while pending');

// 2. Duplicate family is flagged
const dup = await person('dup');
await addUser('dup@example.com', 'duppass12', { full_name: 'Other Ayele' }, true);
await dup.goto(SITE); await dup.click('[data-go="signin"]');
await dup.fill('#siEmail', 'dup@example.com'); await dup.fill('#siPass', 'duppass12'); await dup.click('#stepSignin button[type=submit]');
await dup.waitForSelector('#stepNoFamily:not([hidden])');
ok(true, 'signed-in person with no family sees the two choices');
await dup.click('#stepNoFamily [data-go="start"]'); await dup.check('#rAccept'); await dup.click('#roleNext');
await dup.fill('#fName', 'ayele'); await pickPlace(dup, 'f', 'US', 'Ohio', 'Columbus'); await dup.click('#stepFamily button[type=submit]');
await dup.waitForSelector('#dupWarn:not([hidden])');
ok(true, 'duplicate family in the same city is flagged');

// 3. Admin approves
const adm = await person('admin');
await adm.goto(SITE); await adm.click('[data-go="signin"]');
await adm.fill('#siEmail', 'admin@example.com'); await adm.fill('#siPass', 'adminpass1'); await adm.click('#stepSignin button[type=submit]');
await adm.waitForSelector('#hub:not([hidden])');
await adm.waitForFunction(() => document.getElementById('adminBadge').textContent === '1');
ok(await visible(adm, '#adminBadge') && (await text(adm, '#todo')).includes('1 new family is waiting for your approval'), 'admin Home and the Admin tab show families waiting');
await adm.click('#todo a'); await adm.waitForSelector('#adminArea:not(.fh-off)');
await adm.waitForSelector('#afList li');
ok((await text(adm, '#afList')).includes('Ayele family') && (await text(adm, '#afList')).includes('samra@example.com'), 'admin sees pending family with head email');
await axe(adm, 'admin area');
await adm.click('#afList button:has-text("Approve")');
await adm.waitForFunction(() => /approved/.test(document.getElementById('adminStatus').textContent));
await adm.waitForFunction(() => /1 approved/.test(document.getElementById('famStats').textContent)); ok(true, 'family approved; stats updated');

// 4. Head shares an invite
await head2.reload(); await head2.waitForSelector('#inviteBox:not([hidden])');
const link = await text(head2, '#invLink');
ok(/\?invite=AYELE-[A-Z2-9]{6}$/.test(link), 'invite link created: ' + link);
ok((await head2.getAttribute('#shWa', 'href')).startsWith('https://wa.me/?text=') && (await head2.getAttribute('#shTg', 'href')).startsWith('https://t.me/share/url'), 'WhatsApp and Telegram share links');
await axe(head2, 'head hub with dashboard');
await view(head2, 'home');
ok(!(await visible(head2, '#pendingBox')) && (await text(head2, '#todo')).includes('Invite your relatives'), 'approved: Home suggests inviting relatives');
ok((await text(head2, '#tlTitle')).startsWith('Start Part 1'), 'Home shows where to start learning');
await head2.click('#tileLearn'); await head2.waitForSelector('#teaching:not(.fh-off)');
ok(await visible(head2, '#teaching') && !(await visible(head2, '#home')), 'teaching unlocked after approval');
await head2.goBack(); await head2.waitForFunction(() => document.querySelector('#tabs [aria-current="page"]').dataset.view === 'home');
ok(true, 'the back button returns to the previous section');
await head2.click('#todo a:has-text("Invite your relatives")'); await head2.waitForSelector('#myfamily:not(.fh-off)');
ok(await head2.evaluate(() => { const r = document.getElementById('inviteCard').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), 'the Invite task opens the invite card');

// 5. Relative joins with the link
const rel = await person('relative');
await rel.goto(link);
await rel.waitForSelector('#invNext:not([hidden])');
ok((await text(rel, '#invInfo')).includes('Samra invited you to join the Ayele family'), 'invite preview names the inviter and family');
await axe(rel, 'invite preview');
await rel.click('#invNext');
await rel.fill('#acName', 'Biruk Ayele'); await rel.fill('#acEmail', 'biruk@example.com'); await rel.fill('#acPass', 'birukpass1');
await rel.click('#stepAccount button[type=submit]'); await rel.waitForSelector('#stepEmail:not([hidden])');
await rel.goto(lastMail('biruk@example.com', 'signup').link);
await rel.waitForSelector('#invNext:not([hidden])'); await rel.click('#invNext');
await rel.waitForSelector('#stepAbout:not([hidden])');
ok((await rel.inputValue('#abName')) === 'Biruk Ayele', 'name carried over');
await rel.selectOption('#abRel', 'brother'); await pickPlace(rel, 'ab', 'US', 'Maryland', 'Greenbelt');
await rel.click('#stepAbout button[type=submit]');
await rel.waitForSelector('#hub:not([hidden])');
await rel.waitForFunction(() => /Brother/.test(document.getElementById('people').textContent));
ok((await text(rel, '#people')).includes('Samra Ayele') && (await text(rel, '#people')).includes('Head of family') && (await text(rel, '#people')).includes('Brother'), 'relative joined straight away and sees the family');
await view(rel, 'family');
ok(!(await visible(rel, '#dashboard')) && await visible(rel, '#leaveBtn') && !(await visible(rel, '#manageBtn')), 'relative has no dashboard, can leave');
ok((await text(rel, '#introList')).includes('We are the Ayele family'), 'Our families shows the introduction');

// 6. Head: child, co-head
await head2.fill('#childName', 'Liya Ayele'); await head2.click('#childForm button');
await head2.waitForFunction(() => document.getElementById('childMsg').textContent === 'Added Liya.');
ok((await text(head2, "#people")).includes("Liya") && (await text(head2, "#people")).includes("Child"), "child added by first name only");
ok(!(await visible(head2, '#people .fh-del')) && await visible(head2, '#manageBtn'), 'Remove buttons stay hidden until "Manage members"');
await head2.click('#manageBtn');
ok(await visible(head2, '#people .fh-del') && (await head2.getAttribute('#manageBtn', 'aria-pressed')) === 'true', 'Manage members shows the Remove buttons');
await head2.click('#manageBtn');
await head2.reload(); await head2.waitForSelector('#headTools:not([hidden])');
await head2.selectOption('#coSel', { label: 'Biruk Ayele' }); await head2.click('#coSave');
await head2.waitForFunction(() => document.getElementById('setMsg').textContent === 'Co-head saved.');
await rel.reload(); await rel.waitForSelector('#hub:not([hidden])');
ok(await visible(rel, '#dashboard') && (await text(rel, '#people')).includes('Co-head'), 'co-head gets the dashboard');

// 7. Make admin, sign out, password reset
await adm.fill('#mkEmail', 'biruk@example.com'); await adm.click('#mkAdmin button');
await adm.waitForFunction(() => /now an admin/.test(document.getElementById('mkMsg').textContent));
await rel.reload(); await rel.waitForSelector('#hub:not([hidden])'); await view(rel, 'admin'); await rel.waitForSelector('#adminArea:not(.fh-off)');
ok(true, 'Biruk made admin and sees the Admin area');
await view(rel, 'family'); await rel.click('#signOut'); await rel.waitForSelector('#door:not([hidden])');
ok(true, 'sign out returns to the front door');
await rel.click('[data-go="signin"]'); await rel.fill('#siEmail', 'biruk@example.com'); await rel.click('#forgotBtn');
await rel.waitForFunction(() => /on its way/.test(document.getElementById('siErr').textContent));
await rel.goto(lastMail('biruk@example.com', 'recovery').link);
await rel.waitForSelector('#stepReset:not([hidden])');
await rel.fill('#rPass', 'newpassword1'); await rel.fill('#rPass2', 'newpassword1'); await rel.click('#stepReset button');
await rel.waitForSelector('#hub:not([hidden])');
ok((await text(rel, '#fhWelcome')).includes('new password is saved'), 'password reset works');

// 7b. Sign in with a code from an email
const coder = await person('code');
await coder.goto(SITE); await coder.click('[data-go="signin"]');
await coder.click('#codeBtn');
ok((await text(coder, '#siErr')).includes('type your email'), 'code sign-in asks for the email first');
await coder.fill('#siEmail', 'nobody@example.com'); await coder.click('#codeBtn');
await coder.waitForFunction(() => /No account uses this email/.test(document.getElementById('siErr').textContent));
ok(true, 'code sign-in explains when there is no account');
await coder.fill('#siEmail', 'dup@example.com'); await coder.click('#codeBtn');
await coder.waitForSelector('#stepCode:not([hidden])');
ok((await text(coder, '#codeTo')) === 'dup@example.com' && (await coder.evaluate(() => document.activeElement.id)) === 'codeIn', 'code step shows the email and is ready to type');
await axe(coder, 'sign in with a code');
await coder.fill('#codeIn', '000000'); await coder.click('#stepCode button[type=submit]');
await coder.waitForFunction(() => /did not work/.test(document.getElementById('codeErr').textContent));
ok(true, 'a wrong code is explained');
await coder.click('#codeResend'); await coder.waitForFunction(() => /on its way/.test(document.getElementById('codeErr').textContent));
const otp = mails.filter(m => m.to === 'dup@example.com' && m.type === 'otp').pop().code;
await coder.fill('#codeIn', otp.slice(0, 3) + ' ' + otp.slice(3)); await coder.click('#stepCode button[type=submit]');
await coder.waitForSelector('#stepNoFamily:not([hidden])');
ok(true, 'the newest code signs in (spaces in the code are fine)');

// 7c. Larger text and Amharic
await coder.click('#textSize');
ok(await coder.evaluate(() => document.documentElement.classList.contains('fh-big')) && (await coder.getAttribute('#textSize', 'aria-pressed')) === 'true', 'Larger text makes the text bigger');
await coder.reload(); await coder.waitForSelector('#stepNoFamily:not([hidden]), #door:not([hidden])');
ok(await coder.evaluate(() => document.documentElement.classList.contains('fh-big')) && (await text(coder, '#textSize')).includes('Normal text'), 'Larger text is remembered on the device');
await axe(coder, 'larger text');
await coder.click('#textSize');
ok(!(await coder.evaluate(() => document.documentElement.classList.contains('fh-big'))), 'Normal text switches back');
await head2.setViewportSize({ width: 390, height: 844 });
await head2.click('#textSize'); await view(head2, 'home');
ok(await head2.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent).every(a => { const l = a.querySelector('.fh-nav-t'); return l.scrollWidth <= l.clientWidth + 1; })), 'larger text still fits a phone, navigation included');
await head2.click('#textSize'); await head2.setViewportSize({ width: 1100, height: 900 });
await adm.setViewportSize({ width: 360, height: 800 });
ok(await adm.evaluate(() => [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent).length === 6 && [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent).every(a => { const l = a.querySelector('.fh-nav-t'); return l.scrollWidth <= l.clientWidth + 1; })), 'admin phone navigation: all six labels fit');
await adm.setViewportSize({ width: 1100, height: 900 });
await head2.click('[data-language-toggle]');
await head2.waitForFunction(() => document.querySelector('#tabs a[data-view="home"] .fh-nav-t').textContent === 'ዋና ገጽ');
ok((await text(head2, '#fhWelcome')).startsWith('ሰላም፣ Samra!') && (await text(head2, '#tfTitle')) === 'Ayele ቤተሰብ' && (await text(head2, '#tlTitle')).startsWith('ክፍል 1ን ይጀምሩ'), 'Amharic: navigation, welcome and Home');
await head2.click('[data-language-toggle]');
await head2.waitForFunction(() => document.querySelector('#tabs a[data-view="home"] .fh-nav-t').textContent === 'Home');
await head2.waitForFunction(() => document.getElementById('tfTitle').textContent === 'The Ayele family'); ok(true, 'switching back to English restores the Home text');
await coder.click('[data-language-toggle]'); await coder.click('#signOut').catch(() => {});
await coder.evaluate(() => localStorage.removeItem('hh-fh-session')); await coder.reload(); await coder.waitForSelector('#door:not([hidden])');
await coder.click('[data-go="signin"]');
ok((await text(coder, '#codeBtn')) === 'የመግቢያ ኮድ በኢሜይል ላኩልኝ' && (await text(coder, '#flowH')) === 'ይግቡ', 'Amharic: sign-in screen');
await coder.click('[data-language-toggle]');

// 8. Bad invite
const bad = await person('bad');
await bad.goto(SITE + '?invite=AYELE-ZZZZZZ');
await bad.waitForFunction(() => /expired or is not valid/.test(document.getElementById('invErr').textContent));
ok(true, 'invalid invite explained');

// 9. Mobile layout: no sideways scrolling on the front door and dashboard
await head2.setViewportSize({ width: 375, height: 800 });
ok(await head2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'dashboard fits a phone screen');
ok(await head2.evaluate(() => { const n = document.getElementById('tabs'), r = n.getBoundingClientRect(); return getComputedStyle(n).position === 'fixed' && Math.abs(r.bottom - innerHeight) < 2; }), 'on phones the navigation is a bar at the bottom of the screen');
ok(await head2.evaluate(() => [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent).every(a => a.getBoundingClientRect().height >= 48 && a.getBoundingClientRect().width >= 48)), 'navigation buttons are large enough to tap');

// 10. Live lessons
await head2.setViewportSize({ width: 1100, height: 900 });
await adm.reload(); await adm.waitForSelector('#liveAdmin');
await adm.waitForFunction(() => /2 people in 1 approved family/.test(document.getElementById('laReach').textContent));
ok(true, 'admin sees how many people an invitation reaches');
await adm.click('#lSave');
ok((await text(adm, '#lErr')).includes('title'), 'session needs a title');
const localIn = ms => adm.evaluate(t => { const d = new Date(Date.now() + t), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); }, ms);
await adm.fill('#lTitle', 'Advent class'); await adm.fill('#lTeacher', 'Biruk Ayele'); await adm.fill('#lStart', await localIn(2 * 86400000));
await adm.selectOption('#lPart', '6'); await adm.fill('#lUrl', 'https://meet.google.com/abc-defg-hij'); await adm.fill('#lDesc', 'Bring your questions about fasting.');
await adm.click('#lSave');
await adm.waitForFunction(() => /Scheduled "Advent class"/.test(document.getElementById('laMsg').textContent));
ok((await text(adm, '#laList')).includes('Advent class') && (await text(adm, '#laList')).includes('Not emailed yet'), 'admin schedules an interactive class');
await adm.fill('#lTitle', 'Talk by Abba Gebre Mariam'); await adm.check('input[name="lKind"][value="broadcast"]'); await adm.fill('#lTeacher', 'Abba Gebre Mariam');
await adm.fill('#lStart', await localIn(10 * 60000)); await adm.selectOption('#lLen', '120'); await adm.fill('#lUrl', 'https://www.youtube.com/live/abc123');
await adm.click('#lSave');
await adm.waitForFunction(() => /Scheduled "Talk by Abba/.test(document.getElementById('laMsg').textContent));
ok(true, 'admin schedules a live talk by a priest');
const wa = await adm.getAttribute('a[aria-label="Share on WhatsApp: Advent class"]', 'href');
ok(wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes('Advent class, with Biruk Ayele') && decodeURIComponent(wa).includes('family-hub.html#live') && !decodeURIComponent(wa).includes('meet.google.com'), 'WhatsApp invitation names the session, links to the hub, keeps the join link private');
await adm.click('button[aria-label="Email all families: Advent class"]');
await adm.waitForFunction(() => /Sent the invitation to 2 people/.test(document.getElementById('laMsg').textContent));
const liveMails = mails.filter(x => x.type === 'live').map(x => x.to).sort().join();
ok(liveMails === 'biruk@example.com,samra@example.com', 'email invitation goes to every member of every approved family: ' + liveMails);
ok((await text(adm, '#laList')).includes('Emailed to 2 people'), 'admin sees that it was emailed');
await adm.click('button[aria-label="Email all families: Advent class"]');
await adm.waitForFunction(() => /Sent the invitation to 2 people/.test(document.getElementById('laMsg').textContent) && /Emailed to 4 people/.test(document.getElementById('laList').textContent));
ok(true, 'sending again soon asks first, then sends');
brevo.configured = false;
await adm.click('button[aria-label="Email all families: Talk by Abba Gebre Mariam"]');
await adm.waitForFunction(() => /not switched on yet/.test(document.getElementById('laMsg').textContent));
ok(true, 'explains when email invitations are not switched on');
brevo.configured = true;
await axe(adm, 'admin live lessons');

await view(head2, 'home'); await head2.reload(); await head2.waitForSelector('#liveBanner:not([hidden])');
ok((await text(head2, '#tvMeta')).includes('2 sessions coming up'), 'Home tile counts the coming sessions');
ok((await text(head2, '#lbTitle')) === 'Talk by Abba Gebre Mariam' && (await text(head2, '#lbWhen')).startsWith('Starting soon'), 'banner shows the next session on every member\'s hub');
const live = await text(head2, '#liveList');
ok(live.includes('Advent class') && live.includes('Interactive class · Google Meet') && live.includes('Live talk · YouTube Live') && live.includes('with Abba Gebre Mariam'), 'members see both sessions');
ok((await head2.getAttribute('#liveList a:has-text("Watch live")', 'href')) === 'https://www.youtube.com/live/abc123', 'join button shown for the session starting soon');
ok((await head2.locator('#liveList a:has-text("Join the class")').count()) === 0 && live.includes('join button appears here 30 minutes before'), 'join link hidden until 30 minutes before');
ok((await head2.getAttribute('#liveList a:has-text("Add to Google Calendar") >> nth=0', 'href')).startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE') && (await head2.getAttribute('#liveList a:has-text("Add to another calendar") >> nth=0', 'download')) === 'family-hub-live-session.ics', 'calendar buttons');
ok(live.includes('Church teaching Part 6'), 'session links to its teaching part');
await view(head2, 'live'); await axe(head2, 'member live lessons');

await adm.click('button[aria-label="Edit: Advent class"]'); await adm.fill('#lTitle', 'Advent class: fasting'); await adm.click('#lSave');
await adm.waitForFunction(() => /Saved changes to "Advent class: fasting"/.test(document.getElementById('laMsg').textContent));
await adm.click('button[aria-label="Cancel session: Talk by Abba Gebre Mariam"]');
await adm.waitForFunction(() => /Cancelled/.test(document.getElementById('laMsg').textContent));
await head2.reload(); await head2.waitForSelector('#liveList .fh-session');
ok((await text(head2, '#liveList')).includes('Advent class: fasting') && (await text(head2, '#liveList')).includes('This session is cancelled.'), 'members see edits and cancellations');
ok((await text(head2, '#lbTitle')) === 'Advent class: fasting', 'banner moves to the next session that is not cancelled');

await db.query("insert into public.live_sessions (title, kind, teacher, starts_at, duration_min, part, join_url) values ('Lent class', 'class', 'Biruk Ayele', now() - interval '3 days', 60, 6, 'https://meet.google.com/old-old-old')");
await adm.reload(); await adm.waitForSelector('#laList input[type=url]');
await adm.fill('#laList input[type=url]', 'https://youtu.be/rec1'); await adm.click('#laList button:has-text("Add recording")');
await adm.waitForFunction(() => /Recording added to "Lent class" and to teaching Part 6/.test(document.getElementById('laMsg').textContent));
await head2.reload(); await head2.waitForSelector('#liveList .fh-session'); await head2.click('.fh-past summary'); await head2.waitForSelector('#livePast .fh-session');
ok((await head2.getAttribute('#livePast a:has-text("Watch the recording")', 'href')) === 'https://youtu.be/rec1', 'recording shown with past sessions');
await view(head2, 'learn'); await head2.click('[aria-label^="Part 6:"]');
ok((await text(head2, '#lesson')).includes('Recording: Lent class'), 'recording also appears in its teaching part');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
