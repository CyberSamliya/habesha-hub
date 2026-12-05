'use strict';
// "Needs recheck": a listing whose "Last checked" date is 12 or more months old carries a "Needs recheck" label next
// to its status. The label is worked out in the visitor's own calendar date when the page is viewed, so the static
// pages never go stale and the build never depends on the day it runs. The data check (tools/validate-data.js) warns
// from 6 months, so there is time to re-check a listing before the label appears.
// Every date in these checks is pinned (a fixed browser clock, --today for the data check), and the expectations come
// from directory-data.js, so they keep working as listings are re-checked.
// Usage: node tools/test-recheck.js   (screenshots go to HH_OUTPUT_DIR when it is set)
const fs = require('fs'), http = require('http'), path = require('path'), cp = require('child_process');
const { chromium } = require('playwright');
const { loadData } = require('./lib');
const root = path.resolve(__dirname, '..'), out = process.env.HH_OUTPUT_DIR;
let R = null; try { R = require('../recheck.js'); } catch (e) { /* reported as a failure below */ }

let passed = 0; const failed = [];
function ok(name, cond, detail) {
  if (cond) { passed++; console.log('PASS ' + name); return; }
  failed.push(name); console.log('FAIL ' + name + (detail === undefined ? '' : ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}

// Independent date arithmetic for the expectations (calendar months, clamped to the end of a shorter month).
const plusMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), t = y * 12 + m - 1 + n, Y = Math.floor(t / 12), M = t % 12 + 1; return Y + '-' + String(M).padStart(2, '0') + '-' + String(Math.min(d, new Date(Date.UTC(Y, M, 0)).getUTCDate())).padStart(2, '0'); };
const dayShift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

const { listings } = loadData();
const live = listings.filter(x => !['closed', 'duplicate'].includes(x.status));
const labeled = x => ['verified', 'community', 'temporarily-closed'].includes(x.status);   // Needs verification already says so
const placeDate = x => x.detailsChecked || x.verifiedDate;                                 // what a place page shows
const oldestShown = x => [x.verifiedDate, x.detailsChecked].filter(Boolean).sort()[0];      // whichever label comes first
const dated = live.filter(x => oldestShown(x));
const all = dated.map(oldestShown).sort(), oldest = all[0], newest = all[all.length - 1];

// ---------- 1. the date rule ----------
ok('recheck.js loads in Node, for the data check and these tests', !!R);
if (R) {
  for (const [d, n, want] of [['2026-09-28', 12, '2027-09-28'], ['2028-02-29', 12, '2029-02-28'], ['2026-08-31', 6, '2027-02-28'],
    ['2027-08-31', 6, '2028-02-29'], ['2026-12-15', 1, '2027-01-15'], ['2026-10-25', 6, '2027-04-25']]) {
    ok(`addMonths: ${n} month(s) after ${d} is ${want}`, R.addMonths(d, n) === want, R.addMonths(d, n));
  }
  ok('isDue: due on the day the check turns 12 months old', R.isDue('2026-09-28', '2027-09-28') === true);
  ok('isDue: not due the day before', R.isDue('2026-09-28', '2027-09-27') === false);
  ok('isDue: a leap-day check is due on February 28 the next year', R.isDue('2028-02-29', '2029-02-28') === true && R.isDue('2028-02-29', '2029-02-27') === false);
  ok('isDue: the 6-month rule used by the data check', R.isDue('2026-09-28', '2027-03-28', 6) === true && R.isDue('2026-09-28', '2027-03-27', 6) === false);
  ok('isDue: no check date, or a malformed one, never shows the label', [undefined, null, '', '2026-9-28', '2026-13-01', '2026-02-30', 'soon'].every(d => R.isDue(d, '2030-01-01') === false));
  ok("localToday: the visitor's own calendar date, not the UTC one", R.localToday(new Date(2026, 11, 5, 23, 30)) === '2026-12-05' && R.localToday(new Date(2026, 0, 1, 0, 5)) === '2026-01-01');
  ok('the label reuses the wording of the housing board ("Needs recheck")', R.LABEL === 'Needs recheck', R.LABEL);
}

// ---------- 2. the data check ----------
function validate(...args) { const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'validate-data.js'), ...args], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; }
const summary = text => text.match(/^WARN\s+recheck due: (\d+) listing\(s\).*$/m) || [];
const dueOn = (day, months) => dated.filter(x => plusMonths(oldestShown(x), months) <= day);
const firstWarn = plusMonths(oldest, 6), everything = plusMonths(newest, 12);
let v = validate('--today=' + dayShift(firstWarn, -1));
ok('data check: no recheck warning the day before the oldest listing turns 6 months', v.code === 0 && !/recheck/i.test(v.out), v.out.slice(-300));
v = validate('--today=' + firstWarn);
let m = summary(v.out);
ok('data check: one summary warning from the day the oldest listing turns 6 months, counting every listing due', v.code === 0 && m.length > 0 && +m[1] === dueOn(firstWarn, 6).length, m[0] || v.out.slice(-300));
const named = [...((m[0] || '').match(/Oldest: (.*)$/) || ['', ''])[1].matchAll(/([a-z0-9-]+) \((\d{4}-\d{2}-\d{2})\)/g)];
const byIdAll = Object.fromEntries(dated.map(x => [x.id, x]));
ok('data check: the summary names the oldest listings, with their dates', named.length > 0 && named.every(([, id, d]) => d === oldest && byIdAll[id] && oldestShown(byIdAll[id]) === d), m[0]);
v = validate('--today=' + everything);
m = summary(v.out);
ok('data check: every dated listing is due 12 months after its newest date, and the summary says how many are 12 or more months old',
  m.length > 0 && +m[1] === dated.length && m[0].includes('including ' + dueOn(everything, 12).length + ' checked 12 or more months ago'), m[0] || v.out.slice(-300));
ok('data check: the per-listing "last checked N days ago" warnings are replaced by the one summary line', !/last checked \d+ days ago/.test(v.out));
ok('data check: a recheck warning never fails a CI run', v.code === 0, v.code);
v = validate('--today=' + everything, '--recheck');
const rows = v.out.split('\n').filter(l => /^RECHECK /.test(l)), rowDates = rows.map(l => l.split(/\s+/)[1]);
ok('data check --recheck: lists every listing due, oldest first', rows.length === dated.length && rowDates[0] === oldest && rowDates.every((d, i) => !i || rowDates[i - 1] <= d), rows.slice(0, 3));
v = validate('--today=2027-13-01');
ok('data check: a malformed --today is refused with a message', v.code !== 0 && /--today/.test(v.out), v.out.slice(-200));

// ---------- 3. the static pages carry the date, never a baked-in label ----------
const ohio = live.filter(x => x.state === 'Ohio');
const ohShown = ohio.filter(x => labeled(x) && x.verifiedDate).sort((a, b) => a.verifiedDate.localeCompare(b.verifiedDate) || a.id.localeCompare(b.id));
const old = ohShown[0], fresh = ohShown[ohShown.length - 1], review = ohio.find(x => x.status === 'needs-review');
ok('test data: Ohio has labeled listings checked on different days and a Needs verification listing', !!(old && fresh && review && fresh.verifiedDate > old.verifiedDate), [old && old.id, fresh && fresh.id, review && review.id]);
const read = f => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { return ''; } };
const oldPage = read('places/' + old.id + '.html'), ohioPage = read('ohio.html');
const bakedIn = /class="[^"]*\b(s-recheck|recheck-note)\b/;
ok('place page HTML carries the date it shows, for the browser, and no label baked in', oldPage.includes('data-checked="' + placeDate(old) + '"') && oldPage.includes('data-recheck-note') && !bakedIn.test(oldPage));
ok('state page HTML carries each card date and no label baked in', ohioPage.includes('data-checked="' + old.verifiedDate + '"') && !bakedIn.test(ohioPage));
ok('place and state pages load recheck.js', /<script src="\.\.\/recheck\.js\?v=[^"]+" defer><\/script>/.test(oldPage) && /<script src="recheck\.js\?v=[^"]+" defer><\/script>/.test(ohioPage));
ok('a Needs verification listing carries no date for the label', !read('places/' + review.id + '.html').includes('data-checked'));

// ---------- 4. in the browser ----------
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
(async () => {
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(req.url.split('?')[0])); if (req.url.split('?')[0].endsWith('/')) f = path.join(f, 'index.html');
    if (!f.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(f, (e, b) => { res.writeHead(e ? 404 : 200, { 'Content-Type': mime[path.extname(f)] || 'text/plain' }); res.end(e ? 'Not found' : b); });
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r));
  const url = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  try {
    // Honolulu is UTC-10 all year, so late in the evening the visitor's date is a day behind the UTC date.
    const ctx = await browser.newContext({ timezoneId: 'Pacific/Honolulu', viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const at = (iso, hhmm = '12:00') => new Date(iso + 'T' + hhmm + ':00-10:00');
    const badge = id => p.locator('#l-' + id + ' .badge.s-recheck');
    async function home(time, query, waitFor) { await p.clock.setFixedTime(time); await p.goto(url + '/' + query); if (waitFor) await p.waitForSelector(waitFor, { timeout: 5000 }).catch(() => {}); }
    async function place(x, time) { await p.clock.setFixedTime(time); await p.goto(url + '/places/' + x.id + '.html'); await p.waitForLoadState('load'); }
    const placeBadge = () => p.locator('.profile-head .badge.s-recheck'), note = () => p.locator('.recheck-note');
    async function scan(label) {
      const r = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).catch(e => [{ id: 'axe failed', nodes: [String(e)] }]);
      ok('WCAG automated scan: ' + label, !r.length, r);
    }
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const due = plusMonths(old.verifiedDate, 12);

    // Homepage cards (app.js)
    await home(at(dayShift(due, -1), '23:30'), '?state=Ohio', '#l-' + old.id);
    ok("homepage: no label at 11:30 pm the day before 12 months in the visitor's time (already the next day in UTC)", await p.locator('#l-' + old.id).count() === 1 && await badge(old.id).count() === 0);
    await home(at(due, '00:30'), '?state=Ohio', '#l-' + old.id);
    ok('homepage: "Needs recheck" from 12:30 am on the day the listing turns 12 months', await badge(old.id).count() === 1 && (await badge(old.id).innerText()) === 'Needs recheck');
    ok('homepage: the label sits with the status badge', await p.locator('#l-' + old.id + ' div:has(> .badge.s-' + old.status + ') > .badge.s-recheck').count() === 1);
    ok('homepage: a listing checked more recently has no label', await badge(fresh.id).count() === 0);
    await scan('homepage results with a Needs recheck label');
    await p.setViewportSize({ width: 320, height: 800 }); ok('homepage: a card with the label fits a 320px screen', await fits()); await p.setViewportSize({ width: 1280, height: 900 });
    if (out) { fs.mkdirSync(out, { recursive: true }); await p.locator('#l-' + old.id).screenshot({ path: path.join(out, 'recheck-card.png') }).catch(() => {}); }
    await home(at(plusMonths(newest, 24)), '?state=Ohio', '#l-' + old.id);
    ok('homepage: a Needs verification listing never gets the label, however old', await badge(review.id).count() === 0 && await badge(old.id).count() === 1);

    // Homepage hero, "Recently verified": never a listing that carries the label
    const heroIds = () => p.locator('#heroPicks a.hero-pick').evaluateAll(as => as.map(a => decodeURIComponent(a.getAttribute('href').replace(/^places\//, '').replace(/\.html$/, ''))));
    const byId = Object.fromEntries(live.map(x => [x.id, x]));
    const pool = day => live.filter(x => x.status === 'verified' && x.privacy !== 'limited' && x.verifiedDate && plusMonths(x.verifiedDate, 12) > day);
    const verifiedDates = live.filter(x => x.status === 'verified' && x.privacy !== 'limited' && x.verifiedDate).map(x => x.verifiedDate).sort();
    const newestVerified = verifiedDates[verifiedDates.length - 1];
    // The day before any verified listing needs a recheck, then the day before the newest ones do (only they remain).
    for (const day of [dayShift(plusMonths(verifiedDates[0], 12), -1), dayShift(plusMonths(newestVerified, 12), -1)]) {
      await home(at(day), '', '#heroPicks a.hero-pick');
      const ids = await heroIds(), cats = new Set(pool(day).map(x => x.category));
      ok('hero on ' + day + ': only listings checked in the last 12 months, one per category', ids.length === Math.min(3, cats.size) && ids.every(id => byId[id] && plusMonths(byId[id].verifiedDate, 12) > day) && new Set(ids.map(id => byId[id].category)).size === ids.length, ids);
    }
    await home(at(plusMonths(newestVerified, 12)), '', null);
    ok('hero: hidden, not empty or misleading, once every verified listing needs a recheck', await p.locator('#heroPicks a.hero-pick').count() === 0 && !(await p.locator('.hero-visual').isVisible()));
    if (out) await p.screenshot({ path: path.join(out, 'recheck-hero-hidden.png') }).catch(() => {});

    // Static state page (build-pages.js)
    await p.clock.setFixedTime(at(dayShift(due, -1), '23:30')); await p.goto(url + '/ohio.html'); await p.waitForLoadState('load');
    ok('state page: no label the evening before', await p.locator('#l-' + old.id).count() === 1 && await badge(old.id).count() === 0);
    await p.clock.setFixedTime(at(due, '00:30')); await p.goto(url + '/ohio.html'); await p.waitForLoadState('load');
    ok('state page: the same listing is labeled from the same moment', await badge(old.id).count() === 1 && (await badge(old.id).innerText()) === 'Needs recheck');
    ok('state page: no label on the listing checked more recently, or on Needs verification', await badge(fresh.id).count() === 0 && await badge(review.id).count() === 0);
    await scan('Ohio page with a Needs recheck label');

    // Static place pages (tools/build-shell.js)
    const placeDue = x => plusMonths(placeDate(x), 12);
    await place(old, at(dayShift(placeDue(old), -1), '23:30'));
    ok('place page: no label or note the evening before', await p.locator('.profile-head').count() === 1 && await placeBadge().count() === 0 && await note().count() === 0);
    await place(old, at(placeDue(old), '00:30'));
    ok('place page: "Needs recheck" next to the status', await placeBadge().count() === 1 && (await placeBadge().innerText()) === 'Needs recheck' && await p.locator('.profile-head .badge.s-' + old.status + ' + .badge.s-recheck').count() === 1);
    ok('place page: a note by the "Last checked" date says what it means and what to do', await note().count() === 1 && /last checked 12 or more months ago/.test(await note().innerText()) && /before you go/.test(await note().innerText()) && await p.locator('section:has(> h2:text-is("Sources & verification")) .recheck-note').count() === 1);
    await scan('place page with a Needs recheck label and note');
    await p.setViewportSize({ width: 320, height: 800 }); ok('place page: the label and note fit a 320px screen', await fits()); await p.setViewportSize({ width: 1280, height: 900 });
    if (out) await p.locator('.profile-head').screenshot({ path: path.join(out, 'recheck-place.png') }).catch(() => {});
    if (placeDue(fresh) > placeDue(old)) { await place(fresh, at(placeDue(old), '00:30')); ok('place page: no label on a listing checked more recently', await placeBadge().count() === 0 && await note().count() === 0); }
    await place(review, at(plusMonths(newest, 24)));
    ok('place page: never on a Needs verification listing', await placeBadge().count() === 0 && await note().count() === 0);
    const split = live.find(x => labeled(x) && x.detailsChecked && x.verifiedDate && x.detailsChecked < x.verifiedDate);
    if (split) {
      await place(split, at(placeDue(split)));
      ok('place page: judged by the date the page shows (detailsChecked), so the label agrees with it', await placeBadge().count() === 1);
      await home(at(placeDue(split)), '?state=' + encodeURIComponent(split.state), '#l-' + split.id);
      ok('homepage: the same listing shows its newer verifiedDate on its card, so no label there yet', await p.locator('#l-' + split.id).count() === 1 && await badge(split.id).count() === 0);
    } else console.log('SKIP no labeled listing has its profile details checked before the listing itself');

    // Amharic
    await p.evaluate(() => localStorage.setItem('hh_lang', 'am'));
    await home(at(due), '?state=Ohio', '#l-' + old.id);
    ok("homepage in Amharic: the label uses the housing board's existing Amharic wording", (await badge(old.id).innerText().catch(() => '')) === 'እንደገና መረጋገጥ ያስፈልገዋል');
    await place(old, at(placeDue(old)));
    await p.waitForFunction(() => document.documentElement.lang === 'am', null, { timeout: 3000 }).catch(() => {});
    ok('place page in Amharic: the label is translated and the English-only note is marked lang="en"', (await placeBadge().innerText().catch(() => '')) === 'እንደገና መረጋገጥ ያስፈልገዋል' && await p.locator('.recheck-note[lang="en"]').count() === 1);
    await p.evaluate(() => localStorage.setItem('hh_lang', 'en'));

    ok('no JavaScript errors', errors.length === 0, errors);
  } finally { await browser.close(); server.close(); }
  console.log(passed + ' passed, ' + failed.length + ' failed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
