// End-to-end test of My Health (my-health.html) in Chromium with synthetic data only.
// Covers consent and storage, every section of the page, safety rules, allergy screening, reports,
// backup and restore (including a hostile backup file), routing edge cases, network limits,
// automated WCAG 2.2 AA checks (axe-core) in light and dark themes, and phone layouts.
//   node tools/test-my-health.mjs            (HH_OUTPUT_DIR=dir also saves screenshots and the axe report)
import { chromium, devices } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const OUT = process.env.HH_OUTPUT_DIR || '';
const H = require(ROOT + '/health-engine.js');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };

// ---------------------------------------------------------------- local web server
const server = createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  try { const body = readFileSync(file); res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404).end('Not found'); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra).slice(0, 900) : ''); } };
const axeReport = [];
const FORBIDDEN = /medically reviewed by|clinically (proven|validated)|HIPAA[- ]compliant|FDA[- ]approved|guaranteed (safe|allergen)/i;

// ---------------------------------------------------------------- network: only this site, stubbed fonts and a synthetic Open Food Facts
const unexpected = [], offRequests = [];
let offMode = 'ok';
const OFF_PRODUCT = { status: 1, product: { product_name: 'Synthetic Teff Crackers', brands: 'Test Brand', ingredients_text: 'teff flour, wheat flour, sugar, milk powder, salt. May contain peanuts.',
  allergens_tags: ['en:gluten', 'en:milk'], traces_tags: ['en:peanuts'], nutriments: { 'energy-kcal_100g': 450, proteins_100g: 9, carbohydrates_100g: 70, fiber_100g: 4, sugars_100g: 12, fat_100g: 14, 'saturated-fat_100g': 3, sodium_100g: 0.4 } } };
async function guardNetwork(context) {
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === BASE) return route.continue();
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    if (u.hostname === 'fonts.gstatic.com') return route.fulfill({ status: 404, body: '' });
    unexpected.push(u.href); return route.abort();
  });
  await context.route('https://world.openfoodfacts.org/**', route => {
    const req = route.request(); offRequests.push({ url: req.url(), headers: req.headers() });
    const cors = { 'access-control-allow-origin': '*' };
    if (offMode === 'fail') return route.abort();
    if (offMode === 'missing') return route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: JSON.stringify({ status: 0, status_verbose: 'product not found' }) });
    const body = offMode === 'xss' ? { status: 1, product: Object.assign({}, OFF_PRODUCT.product, { product_name: '<img src=x onerror="window.__xss=1">', brands: '"><script>window.__xss=2</script>', ingredients_text: '<b onmouseover=window.__xss=3>wheat</b>' }) } : OFF_PRODUCT;
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  });
}

const browser = await chromium.launch();
async function newContext(opts = {}) {
  const context = await browser.newContext(Object.assign({ locale: 'en-US', timezoneId: 'America/Chicago', acceptDownloads: true }, opts));
  await context.addInitScript({ path: require.resolve('axe-core/axe.min.js') });
  await context.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await guardNetwork(context);
  return context;
}
function watch(page, label) {
  const errors = [];
  page.on('pageerror', e => { errors.push(label + ': ' + e.message); console.log('PAGE ERROR', label, e.message); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_FAILED|404/.test(m.text())) errors.push(label + ' console: ' + m.text()); });
  return errors;
}
async function axe(page, label) {
  const v = await page.evaluate(async () => (await window.axe.run(document, { preload: false, runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations
    .map(x => ({ id: x.id, impact: x.impact, nodes: x.nodes.slice(0, 5).map(n => n.target.join(' ') + ' ' + (n.failureSummary || '').slice(0, 160)) })));
  axeReport.push({ page: label, violations: v });
  ok('WCAG 2.2 AA automated scan: ' + label, v.length === 0, v);
}
const status = page => page.locator('#mhStatus');
async function waitStatus(page, text) { await page.waitForFunction(t => document.getElementById('mhStatus').textContent.includes(t), text, { timeout: 5000 }).catch(() => {}); return status(page).textContent(); }
async function go(page, hash) { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForFunction(h => { const a = document.querySelector('#mhTabs a[aria-current="page"]'); return a && a.getAttribute('href') === '#' + h.split('/')[0]; }, hash).catch(() => {}); }
const viewText = page => page.locator('#mhView').innerText();
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
// WCAG 2.2, 2.4.11: walk backwards with Shift+Tab from the bottom of a view and count focused controls left
// completely under the sticky site header (the topmost element at their center belongs to the header).
async function focusHiddenUnderHeader(page, presses) {
  await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); const f = [...document.querySelectorAll('#mhView a[href], #mhView button, #mhView input, #mhView select, #mhView textarea')].filter(e => !e.disabled && e.offsetParent); f[f.length - 1].focus(); });
  const hidden = [];
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Shift+Tab');
    const r = await page.evaluate(() => { const e = document.activeElement, h = document.querySelector('header.hh-header'); if (!e || e === document.body || !h || h.contains(e)) return null;
      const hr = h.getBoundingClientRect(), er = e.getBoundingClientRect(); const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, er.left + er.width / 2)), Math.min(innerHeight - 1, Math.max(0, er.top + er.height / 2)));
      return er.top >= hr.top - 0.5 && er.bottom <= hr.bottom + 0.5 && top && h.contains(top) ? (e.name || e.textContent || e.tagName).trim().slice(0, 40) : null; });
    if (r) hidden.push(r);
  }
  return hidden;
}
const stored = page => page.evaluate(() => localStorage.getItem('hh_health_v1'));
const todayOf = page => page.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
const allText = new Set();
async function collect(page) { allText.add(await page.locator('body').innerText()); }

// ================================================================= desktop, light theme
const ctx = await newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
const page = await ctx.newPage();
const errors = watch(page, 'desktop');
await page.goto(BASE + '/my-health.html');
await page.waitForSelector('#mhView h2');

// ---- first visit: nothing stored, clear framing, shared navigation
ok('page title', /My Health/.test(await page.title()));
ok('hero headline', (await page.locator('h1').innerText()).includes('Your Health. Your Culture. Your Journey.'));
ok('tagline', (await page.locator('.mh-hero').innerText()).toUpperCase().includes('EAT WELL. LIVE WELL. STAY HEALTHY.'));
ok('not-medical-care notice with 911', /not medical care[\s\S]*911/i.test(await page.locator('.mh-notice').innerText()));
ok('13 section tabs, with My progress after Today', (await page.locator('#mhTabs a').count()) === 13 && (await page.locator('#mhTabs a').nth(1).getAttribute('href')) === '#progress');
ok('site nav marks My Health as current', (await page.locator('#shellNav a[aria-current="page"]').innerText()) === 'My Health');
ok('noindex robots meta', (await page.locator('meta[name=robots]').getAttribute('content')).includes('noindex'));
ok('nothing stored before consent', (await stored(page)) === null);
ok('welcome callout on first visit', (await viewText(page)).includes('Set up my profile'));
ok('badge says nothing is saved yet', (await page.locator('#mhStageBadge').innerText()).includes('Nothing is saved unless you agree'));
await axe(page, 'today (first visit)');
await collect(page);

// ---- skip link moves focus to the main content. The address after "#" picks the view, so the link must not
// change it: if it did, the page would switch to Today, drop anything typed, and move focus a moment later.
await page.keyboard.press('Tab');
ok('skip link is first in tab order', (await page.evaluate(() => document.activeElement.className)) === 'skip');
await page.keyboard.press('Enter');
ok('skip link keeps the address', (await page.evaluate(() => location.hash)) === '');
ok('skip link lands on main', (await page.evaluate(() => document.activeElement.id)) === 'mh-main');
await go(page, 'diary');
await page.fill('#mhSearch', 'typed but not saved');
await page.focus('a.skip');
await page.keyboard.press('Enter');
ok('skip link keeps the current view and what was typed', await page.evaluate(() => location.hash === '#diary' && document.activeElement.id === 'mh-main' && document.getElementById('mhSearch').value === 'typed but not saved'));
await page.fill('#mhSearch', '');

// ---- profile: age gate
const year = new Date().getFullYear();
await go(page, 'profile');
await page.fill('input[name=birthYear]', String(year - 17));
await page.click('button:has-text("Save my profile")');
ok('consent dialog opens on first save', await page.locator('#mhConsent').evaluate(d => d.open));
await axe(page, 'consent dialog');
await page.keyboard.press('Escape');
ok('Escape closes consent dialog', !(await page.locator('#mhConsent').evaluate(d => d.open)));
ok('Escape means do not save', (await stored(page)) === null);
const visitMsg = await waitStatus(page, 'This visit only');
ok('session-only message says nothing is stored, and never "saved"', visitMsg.startsWith('Profile updated.') && visitMsg.includes('This visit only: nothing is stored on this device') && !/\bsaved\b/i.test(visitMsg), visitMsg);
let results = await page.locator('#mhResults').innerText();
ok('under 18: no estimates', /18 and older|adults/i.test(results) && !results.includes('Resting energy'), results);
await page.fill('input[name=birthYear]', String(year - 18));
ok('18th-birthday question appears for the boundary year', await page.locator('#mhHad18').isVisible());
await page.click('button:has-text("Save my profile")');
results = await page.locator('#mhResults').innerText();
ok('boundary year without birthday counts as 17', !results.includes('Resting energy'), results);
await page.check('input[name=had18]');
await page.fill('input[name=ft]', '5'); await page.fill('input[name=inch]', '5'); await page.fill('input[name=lb]', '150');
await page.click('button:has-text("Save my profile")');
results = await page.locator('#mhResults').innerText();
ok('after 18th birthday: estimates shown', results.includes('Resting energy'), results);

// ---- profile: a full adult profile (synthetic)
await page.fill('input[name=birthYear]', '1985');
await page.selectOption('select[name=sex]', 'female');
await page.selectOption('select[name=activity]', 'moderate');
await page.click('button:has-text("Save my profile")');
results = await page.locator('#mhResults').innerText();
const age = year - 1985, cm = (5 * 12 + 5) * 2.54, kg = 150 / 2.2046226218;
const bmrExpected = Math.round(10 * kg + 6.25 * cm - 5 * age - 161);
ok('BMR follows Mifflin-St Jeor (female)', results.includes(bmrExpected.toLocaleString('en-US') + ' kcal'), { bmrExpected, results: results.slice(0, 400) });
ok('BMI shown with one decimal and the matching CDC category', /BMI:\s*25\.0 \(Overweight, CDC adult categories\)/.test(results), results.slice(0, 300));
ok('BMI limits explained', results.includes('does not measure body fat'));
ok('reference table lists sodium limit', results.includes('2,300'));
ok('profile has no free-text diagnosis field', (await page.locator('form[data-form=profile] textarea').count()) === 0);

// ---- units: switching keeps the same height and weight
await page.check('input[name=units][value=metric]');
ok('metric height converted', Math.abs(Number(await page.inputValue('input[name=heightCm]')) - 165.1) < 0.2);
ok('metric weight converted', Math.abs(Number(await page.inputValue('input[name=weightKg]')) - 68) < 0.2);
await page.check('input[name=units][value=imperial]');
ok('back to feet', (await page.inputValue('input[name=ft]')) === '5' && Number(await page.inputValue('input[name=inch]')) === 5);

// ---- goal timeline: safe rate only, underweight goals refused
await page.fill('input[name=goal]', '140');
await page.click('button:has-text("How long would it take?")');
ok('5 kg loss takes at least 10 weeks', (await page.locator('#mhGoalOut').innerText()).includes('10 weeks'));
await page.fill('input[name=goal]', '95');
await page.click('button:has-text("How long would it take?")');
ok('underweight goal refused', (await page.locator('#mhGoalOut').innerText()).includes('underweight'));
await axe(page, 'profile with estimates');
await collect(page);

// ---- start saving on this device from My data
await go(page, 'data');
ok('data view says not saved', (await viewText(page)).includes('Not saved'));
await page.click('[data-act=start-saving]');
await page.keyboard.press('Escape');
const declineMsg = await waitStatus(page, 'Nothing will be saved');
ok('declining from My data says nothing is saved (no "Saved on this device")', declineMsg.includes('Nothing will be saved') && !declineMsg.includes('Saved on'), declineMsg);
ok('declining from My data stores nothing', (await stored(page)) === null);
await page.click('[data-act=start-saving]');
await page.click('#mhConsentYes');
ok('agreeing from My data says saved on this device', (await waitStatus(page, 'Saved on this device')).includes('Saved on this device'));
const savedRaw = await stored(page);
ok('consent stored with policy date', !!savedRaw && JSON.parse(savedRaw).consent === 'device' && JSON.parse(savedRaw).policy === '2026-12-03');
await page.reload(); await page.waitForSelector('#mhView h2');
await go(page, 'profile');
ok('profile survives reload after consent', (await page.inputValue('input[name=birthYear]')) === '1985');

// ---- food diary: search in English and Amharic, portions, identical entries, remove
await go(page, 'diary');
await page.fill('#mhSearch', 'misir');
ok('search finds misir wat', (await page.locator('#mhResultsList').innerText()).includes('Misir wat'));
await page.fill('#mhSearch', 'ምስር');
ok('Amharic search finds misir wat', (await page.locator('#mhResultsList').innerText()).includes('Misir wat'));
await page.click('#mhResultsList [data-ref="misir-wat"]');
await page.selectOption('select[name=meal]', 'lunch');
await page.click('button:has-text("Add to diary")');
ok('added message', (await waitStatus(page, 'Added')).includes('Misir wat'));
for (let i = 0; i < 2; i++) {
  await page.fill('#mhSearch', 'banana');
  await page.click('#mhResultsList [data-ref="banana"]');
  await page.selectOption('select[name=meal]', 'snack');
  await page.selectOption('select[name=unit]', { label: '1 medium (7" to 7-7/8" long) (118 g)' });
  await page.click('button:has-text("Add to diary")');
}
let diary = await viewText(page);
ok('two identical banana entries both logged', (diary.match(/Banana · 118 g/g) || []).length === 2, diary);
ok('data quality label on entries', diary.includes('USDA reference data') && diary.includes('Estimate from an illustrative recipe'));
await page.reload(); await page.waitForSelector('#mhView h2');
await go(page, 'diary');
ok('identical entries survive reload (no merging)', ((await viewText(page)).match(/Banana · 118 g/g) || []).length === 2);
await page.locator('[data-act=del-entry]').last().click();
ok('remove one entry', ((await viewText(page)).match(/Banana · 118 g/g) || []).length === 1);

// ---- my own food with unknown values: shown as unknown, never as zero
await page.fill('form[data-form=custom-food] input[name=name]', 'Synthetic family shiro');
await page.fill('form[data-form=custom-food] textarea[name=ingredients]', 'chickpea flour, berbere, oil, wheat flour');
await page.fill('form[data-form=custom-food] input[name=protein]', '12');
await page.click('button:has-text("Save my food")');
await page.fill('#mhSearch', 'synthetic family');
await page.click('#mhResultsList .mh-result');
await page.fill('input[name=qty]', '200');
await page.click('button:has-text("Add to diary")');
diary = await viewText(page);
ok('unknown calories shown as Not reported', /Synthetic family shiro \(my food\) · 200 g · Not reported/.test(diary), diary);
ok('day totals warn that totals may be low', diary.includes('totals may be low') || diary.includes('Not reported'));
const st = JSON.parse(await stored(page));
const shiroFood = st.custom.find(c => c.name === 'Synthetic family shiro');
ok('ingredient words detected wheat and gluten', shiroFood && shiroFood.allergens.includes('wheat') && shiroFood.allergens.includes('gluten'), shiroFood);
ok('missing nutrients stored as null, not 0', shiroFood && shiroFood.per100g.kcal === null && shiroFood.per100g.protein === 12);
await axe(page, 'diary with entries');
await collect(page);

// ---- copy the previous day
const today = await todayOf(page);
const yesterday = await page.evaluate(t => { const d = new Date(t + 'T12:00:00'); d.setDate(d.getDate() - 1); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }, today);
await go(page, 'diary/' + yesterday);
await page.fill('#mhSearch', 'shiro wat');
await page.click('#mhResultsList [data-ref="shiro"]');
await page.click('button:has-text("Add to diary")');
await go(page, 'diary/' + today);
await page.click('[data-act=copy-day]');
ok('copy previous day', (await viewText(page)).includes('Shiro wat'));

// ---- barcode lookup (synthetic Open Food Facts fixture): confirm before saving, allergens, units
ok('no Open Food Facts request before a lookup', offRequests.length === 0);
await page.fill('form[data-form=barcode] input[name=code]', '0000000000017');
await page.click('button:has-text("Look up")');
await page.waitForSelector('#mhOffSave');
let bc = await page.locator('#mhBarcode').innerText();
ok('barcode result shown for review', bc.includes('Test Brand Synthetic Teff Crackers'));
ok('sodium converted from grams to mg', bc.includes('400 mg'), bc);
ok('community data warning', bc.includes('Compare it with the package'));
ok('ODbL attribution', bc.includes('Open Food Facts contributors') && bc.includes('ODbL'));
ok('only the barcode is sent', offRequests.length === 1 && /\/api\/v2\/product\/0000000000017\.json\?fields=/.test(offRequests[0].url) && !offRequests[0].headers.cookie, offRequests);
ok('nothing saved until confirmed', !JSON.parse(await stored(page)).custom.some(c => c.source === 'off'));
await page.click('#mhOffSave');
const offSaved = JSON.parse(await stored(page)).custom.find(c => c.source === 'off');
ok('confirmed product saved with allergens and traces', offSaved && offSaved.allergens.includes('milk') && offSaved.allergens.includes('wheat') && offSaved.mayContain.includes('peanut'), offSaved);
offMode = 'missing';
await page.fill('form[data-form=barcode] input[name=code]', '12345678');
await page.click('button:has-text("Look up")');
await page.waitForFunction(() => /Not found/.test(document.getElementById('mhBarcode').textContent));
ok('not found offers manual entry', (await page.locator('#mhBarcode').innerText()).includes('create your own food'));
offMode = 'fail';
await page.fill('form[data-form=barcode] input[name=code]', '12345670');
await page.click('button:has-text("Look up")');
await page.waitForFunction(() => /did not work/.test(document.getElementById('mhBarcode').textContent));
ok('network failure offers manual entry', (await page.locator('#mhBarcode').innerText()).includes('create your own food'));
offMode = 'xss';
await page.fill('form[data-form=barcode] input[name=code]', '12345687');
await page.click('button:has-text("Look up")');
await page.waitForSelector('#mhOffSave');
ok('hostile product text is shown as text', (await page.locator('#mhBarcode').innerText()).includes('<img src=x'));
ok('hostile product text cannot run script', (await page.evaluate(() => window.__xss)) === undefined && (await page.locator('#mhBarcode img').count()) === 0);
offMode = 'ok';
ok('bad barcode rejected locally', await (async () => { const n = offRequests.length; await page.fill('form[data-form=barcode] input[name=code]', '12ab'); await page.click('button:has-text("Look up")'); return offRequests.length === n && (await page.locator('#mhBarcode').innerText()).includes('8 to 14 digits'); })());

// ---- food search and food detail with source, portion and unknown values
await go(page, 'foods');
ok('76 USDA foods listed', (await page.locator('#mhFoodList li').count()) === 76);
await page.fill('[data-act=food-filter]', 'lentil');
ok('filter narrows the list', (await page.locator('#mhFoodList li').count()) < 10);
await page.click('#mhFoodList a[href="#foods/lentils-red-raw"]');
await page.waitForSelector('#mhFoodTable');
let detail = await viewText(page);
ok('food detail cites USDA FDC record', /FDC ID \d+/.test(detail) && (await page.locator('#mhView a[href^="https://fdc.nal.usda.gov/"]').count()) === 1);
ok('food detail explains Not reported', detail.includes('It is not zero'));
await page.selectOption('form[data-form=portion] select[name=p]', { index: 1 });
await page.click('form[data-form=portion] button');
ok('portion updates table', (await page.locator('#mhFoodTable caption').innerText()).includes('192 g'));
await axe(page, 'food detail');
await collect(page);

// ---- traditional foods and dish detail
await go(page, 'traditional');
const trad = await viewText(page);
ok('traditional categories', ['Fasting dishes', 'Breakfast', 'Holiday and meat dishes', 'Bread and grains', 'Snacks', 'Drinks'].every(c => trad.includes(c)));
ok('everyday American dishes not in traditional list', !trad.includes('Salmon with sweet potato'));
ok('Amharic names shown with lang=am', (await page.locator('#mhView [lang=am]').count()) > 20);
ok('honest notes on photos and Tigrinya', trad.includes('clear usage rights') && trad.includes('Tigrinya'));
await axe(page, 'traditional foods');
await page.click('a[href="#traditional/doro-wat"]');
await page.waitForSelector('#mhDish');
detail = await viewText(page);
ok('dish detail: nutrients, ingredients, steps', detail.includes('Estimated nutrients per serving') && detail.includes('Typical ingredients') && detail.includes('How it is made'));
ok('dish allergens listed', detail.includes('Milk') && detail.includes('Eggs'));
ok('serving weight shown once', detail.includes('Serving: 1 drumstick, 1 egg and sauce (about 280 g).') && !/\(about \d+ g\) \(about/.test(detail), detail.match(/Serving:[^.]*\./));
await axe(page, 'dish detail');
await collect(page);

// ---- recipe calculator from a dish
await page.click('[data-act=to-recipe]');
await page.waitForSelector('form[data-form=recipe]');
ok('dish loaded into recipe calculator', (await page.locator('form[data-form=recipe] tbody tr').count()) > 3);
await page.click('[data-act=add-row]');
const rows = await page.locator('form[data-form=recipe] tbody tr').count();
await page.locator('[data-act=rm-row]').last().click();
ok('add and remove recipe rows', (await page.locator('form[data-form=recipe] tbody tr').count()) === rows - 1);
await page.fill('form[data-form=recipe] input[name=name]', 'Synthetic doro wat');
await page.click('button:has-text("Calculate")');
ok('recipe result per serving', (await page.locator('#mhRecipeOut').innerText()).includes('per serving'));
await page.click('#mhSaveRecipe');
await axe(page, 'recipe calculator');
await go(page, 'diary');
await page.fill('#mhSearch', 'synthetic doro');
ok('saved recipe can be logged', (await page.locator('#mhResultsList').innerText()).includes('(my recipe)'));

// ---- allergies, intolerances and screening
await go(page, 'profile');
for (const a of ['peanut', 'milk']) await page.check('input[name=allergens][value=' + a + ']');
await page.check('input[name=intolerances][value=gluten]');
await page.fill('input[name=otherAllergies]', 'synthetic-berry');
await page.click('button:has-text("Save my profile")');
await go(page, 'allergy');
let al = await viewText(page);
ok('emergency guidance first', /Severe reaction\? Call 911/.test(al));
ok('lists other allergies as not screened', al.includes('synthetic-berry') && al.includes('not screened automatically'));
await page.fill('form[data-form=label-check] textarea', 'Ingredients: enriched wheat flour, butter, salt. May contain sesame.');
await page.click('form[data-form=label-check] button');
let out = await page.locator('#mhLabelOut').innerText();
ok('label check finds milk and gluten words', out.includes('Milk') && out.includes('Gluten'), out);
ok('label check flags precautionary statement', out.includes('may contain'));
ok('label check never promises safety', out.includes('cannot promise'));
await page.fill('form[data-form=label-check] textarea', '');
await page.click('form[data-form=label-check] button');
ok('empty label is unknown, not safe', (await page.locator('#mhLabelOut').innerText()).includes('No ingredients entered'));
await page.selectOption('form[data-form=dish-check] select[name=id]', 'oatmeal-banana');
await page.click('form[data-form=dish-check] button');
out = await page.locator('#mhDishOut').innerText();
ok('dish check: peanut warning', out.includes('Allergy warning') && out.includes('Peanuts'), out);
ok('dish check: oats cross-contact note', out.includes('often processed with wheat'));
await page.selectOption('form[data-form=dish-check] select[name=id]', 'misir-wat');
await page.click('form[data-form=dish-check] button');
out = await page.locator('#mhDishOut').innerText();
ok('no-allergen result is not a guarantee', out.includes('No listed allergen found') && out.includes('not a guarantee'), out);
await axe(page, 'allergy center with results');
await collect(page);
await go(page, 'traditional/doro-wat');
ok('dish page warns about milk for this person', (await viewText(page)).includes('Contains Milk'));

// ---- meal planner: allergens, intolerances, patterns, grocery list, printing
await go(page, 'plan');
// Checkboxes sit beside their text, not above it (a layout bug found in screenshots).
const [boxR, textR] = await page.locator('form[data-form=plan] input[name=useEnergy]').evaluate(i => [i.getBoundingClientRect(), i.nextElementSibling.getBoundingClientRect()].map(r => ({ x: r.x, y: r.y, b: r.bottom, h: r.height })));
ok('checkbox sits beside its label text', boxR.x < textR.x && boxR.y < textR.b && boxR.b > textR.y, { boxR, textR });
await page.uncheck('form[data-form=plan] input[name=patterns][value=balanced]').catch(() => {});
await page.check('form[data-form=plan] input[name=patterns][value=fasting]');
await page.selectOption('form[data-form=plan] select[name=days]', '7');
await page.click('button:has-text("Make my plan")');
await page.waitForSelector('#mhPlanOut table.mh-plan');
const planIds = await page.locator('#mhPlanOut table.mh-plan a').evaluateAll(as => as.map(a => a.getAttribute('href').split('/')[1]));
const dishes = await page.evaluate(() => window.HHHealth.buildDishes(window.HH_HEALTH_DISHES, window.HH_HEALTH_FOODS.foods));
const byId = Object.fromEntries(dishes.map(d => [d.id, d]));
ok('7-day plan has 7 rows', (await page.locator('#mhPlanOut tbody tr').count()) === 7);
ok('plan respects allergies (peanut, milk) and gluten intolerance', planIds.length > 0 && planIds.every(id => !byId[id].allergens.some(a => ['peanut', 'milk', 'gluten', 'wheat'].includes(a)) && !byId[id].tags.includes('gluten-uncertain')), planIds);
ok('fasting plan is plant-based', planIds.every(id => byId[id].plant), planIds.filter(id => !byId[id].plant));
const planText = await page.locator('#mhPlanOut').innerText();
ok('grocery list and prep schedule', planText.includes('Grocery list') && planText.includes('Meal prep schedule'));
ok('other-allergy warning in plan', planText.includes('synthetic-berry'));
await axe(page, 'meal plan');
await collect(page);
await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; const b = document.getElementById('mhPrint'); window.__printHtml = b ? b.innerHTML : null; }; });
await page.click('[data-act=print-plan]');
const printed = await page.evaluate(() => ({ n: window.__prints, html: window.__printHtml || '', cls: document.body.classList.contains('mh-print-one') }));
ok('print copies only the plan', printed.n === 1 && printed.html.includes('Grocery list') && !printed.html.includes('<button') && printed.cls, { n: printed.n, cls: printed.cls });
await page.emulateMedia({ media: 'print' });
ok('print view hides the page and shows the copy', await page.evaluate(() => getComputedStyle(document.querySelector('main')).display === 'none' && getComputedStyle(document.getElementById('mhPrint')).display === 'block'));
await page.emulateMedia({ media: 'screen' });
await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
ok('print copy removed afterwards', (await page.locator('#mhPrint').count()) === 0 && !(await page.evaluate(() => document.body.classList.contains('mh-print-one'))));
await page.selectOption('form[data-form=plan] select[name=days]', '30');
await page.click('button:has-text("Make my plan")');
await page.waitForFunction(() => document.querySelectorAll('#mhPlanOut tbody tr').length === 30);
ok('30-day plan', (await page.locator('#mhPlanOut tbody tr').count()) === 30);
await go(page, 'today');
ok('today shows the plan', (await viewText(page)).includes('Today in your meal plan'));

// ---- move, water and sleep
await go(page, 'move');
await page.selectOption('form[data-form=activity] select[name=type]', 'walkingBrisk');
await page.fill('form[data-form=activity] input[name=minutes]', '30');
await page.click('button:has-text("Log activity")');
await page.selectOption('form[data-form=activity] select[name=type]', 'running');
await page.fill('form[data-form=activity] input[name=minutes]', '20');
await page.click('button:has-text("Log activity")');
await page.selectOption('form[data-form=activity] select[name=type]', 'strength');
await page.fill('form[data-form=activity] input[name=minutes]', '20');
await page.click('button:has-text("Log activity")');
let mv = await viewText(page);
ok('vigorous minutes count double, strength counted separately', /Last 7 days: 70 moderate-equivalent minutes/.test(mv) && /1 strength day/.test(mv), mv.slice(0, 300));
ok('activity calories labeled as rough estimate', mv.includes('a rough estimate'));
ok('device integrations described honestly', mv.includes('cannot share data with a website directly'));
await page.click('[data-act=water][data-ml="240"]');
ok('water logged in fluid ounces', (await viewText(page)).includes('Today: 8.1 fl oz') || (await viewText(page)).includes('Today: 8 fl oz'));
await page.fill('form[data-form=sleep] input[name=bed]', '22:30');
await page.fill('form[data-form=sleep] input[name=wake]', '06:30');
await page.click('button:has-text("Log sleep")');
ok('sleep hours across midnight', (await waitStatus(page, 'Sleep logged')).includes('8 hours'));
await page.fill('form[data-form=weight] input[name=w]', '149');
await page.click('button:has-text("Log weight")');
ok('weight logged', (await viewText(page)).includes('149 lb'));
await axe(page, 'move, water and sleep');
await collect(page);

// ---- mind and mood: crisis resources, no diagnosis, mood stays out of reports
await go(page, 'mind');
let mind = await viewText(page);
ok('988 and SAMHSA listed', mind.includes('988') && mind.includes('1-800-662-4357'));
await page.check('input[name=score][value="1"]');
await page.fill('form[data-form=mood] textarea[name=note]', 'synthetic-private-mood-note');
await page.click('form[data-form=mood] button');
mind = await viewText(page);
ok('very low mood brings crisis resources forward', mind.includes('You do not have to handle this alone'));
ok('mood journal does not diagnose', mind.includes('does not diagnose'));
await page.fill('form[data-form=gratitude] textarea', 'synthetic gratitude');
await page.click('form[data-form=gratitude] button');
await page.click('[data-act=breathe]');
ok('breathing exercise starts', (await page.locator('#mhBreatheCue').innerText()).includes('Breathe in'));
await page.click('[data-act=breathe-stop]');
await axe(page, 'mind and mood');
await collect(page);

// ---- learn
await go(page, 'learn');
ok('10 topics', (await page.locator('#mhLearnList li').count()) === 10);
await page.fill('[data-act=learn-filter]', 'sodium');
ok('topic search', (await page.locator('#mhLearnList li').count()) >= 1);
await page.click('#mhLearnList a');
await page.waitForSelector('#mhArticle');
const art = await viewText(page);
ok('article shows sources, limits and honest review status', art.includes('Sources') && art.includes('Limits of this information') && art.includes('Not yet reviewed'));
await axe(page, 'learn article');
await collect(page);
await go(page, 'learn');
ok('directory link uses Healthcare category and disclaims endorsement', (await page.locator('a[href="index.html?category=Healthcare#directory"]').count()) === 1 && (await viewText(page)).includes('does not check licenses or endorse'));

// ---- reports, CSV, backup, restore, delete
await go(page, 'data');
await page.check('form[data-form=report] input[name=sections][value=diary]');
await page.click('button[value=show]');
const rep = await page.locator('#mhReport').innerText();
ok('report has nutrition and diary', rep.includes('Nutrition') && rep.includes('Misir wat'));
ok('report never includes mood notes', !rep.includes('synthetic-private-mood-note') && !rep.includes('synthetic gratitude'));
await axe(page, 'my data with report');
await collect(page);
// A custom food whose name looks like a spreadsheet formula must not run as one.
await go(page, 'diary');
await page.fill('form[data-form=custom-food] input[name=name]', '=HYPERLINK("http://example.test","x")');
await page.click('button:has-text("Save my food")');
await page.fill('#mhSearch', 'hyperlink');
await page.click('#mhResultsList .mh-result');
await page.click('button:has-text("Add to diary")');
await go(page, 'data');
let [dl] = await Promise.all([page.waitForEvent('download'), page.click('button[value=csv]')]);
const csv = readFileSync(await dl.path(), 'utf8');
ok('CSV header', csv.startsWith('date,meal,item,grams,kcal,protein_g'));
ok('CSV formula cells neutralized', csv.includes(`"'=HYPERLINK(""http://example.test"",""x"")`), csv.split('\n').find(l => l.includes('HYPERLINK')));
ok('CSV marks unknown values', csv.includes(',unknown,'));
const useNote = await page.locator('#mhStorageUse').innerText();
const storedKB = Math.max(1, Math.round((await stored(page)).length / 1000));
ok('My data shows how much this browser holds', useNote.includes('about ' + storedKB + ' KB') && useNote.includes('download a backup'), useNote);
[dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
const backup = readFileSync(await dl.path(), 'utf8');
ok('backup file warns it is private and has data', backup.includes('keep it private') && backup.includes('Misir wat'));
await page.click('[data-act=delete-all]');
ok('delete asks for confirmation', await page.locator('#mhConfirm').evaluate(d => d.open));
await page.click('#mhConfirmNo');
ok('keeping data cancels', (await stored(page)) !== null);
await page.click('[data-act=delete-all]');
await page.click('#mhConfirmYes');
ok('delete removes everything from this browser', (await stored(page)) === null && (await waitStatus(page, 'deleted')).includes('deleted'));
await go(page, 'data');
await page.setInputFiles('#mhRestore', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
await page.waitForFunction(() => /Backup restored|Save your entries/.test(document.getElementById('mhStatus').textContent) || document.getElementById('mhConsent').open);
if (await page.locator('#mhConsent').evaluate(d => d.open)) await page.click('#mhConsentYes');
await go(page, 'diary');
ok('restore brings entries back', (await viewText(page)).includes('Misir wat'));

// ---- a hostile backup file: no script, no prototype pollution, values clamped
const hostile = { v: 1, consent: 'device', profile: { birthYear: '<img src=x onerror=window.__xss=4>', sex: '<b>', heightCm: 1e9, allergens: ['peanut', '__proto__', '<x>'], considerations: { eatingDisorder: 'yes' } },
  diary: { '__proto__': [{ label: 'polluted' }], constructor: [], [today]: [{ meal: 'lunch', label: '<img src=x onerror="window.__xss=5">', grams: 1e9, nutrients: { kcal: 'NaN', protein: 5 }, quality: '<i>' }] },
  water: { [today]: 'lots' }, ui: { theme: '<style>body{display:none}</style>', textSize: 'huge' }, reminders: [{ time: '25:99', text: 'x' }, { time: '07:00', text: '<svg onload=window.__xss=6>' }],
  plan: { start: 'bad', days: [] }, favorites: [{ kind: 'food', ref: '__proto__' }], custom: [{ name: '<script>window.__xss=7</script>', per100g: { kcal: -5 }, allergens: ['peanut'], portions: [{ label: 'p', grams: -1 }] }] };
const hostileJson = JSON.stringify(hostile).replace('"__proto__":[{"label":"polluted"}]', '"__proto__":{"polluted":true}');
await go(page, 'data');
await page.setInputFiles('#mhRestore', { name: 'evil.json', mimeType: 'application/json', buffer: Buffer.from(hostileJson) });
await waitStatus(page, 'Backup restored');
for (const h of ['today', 'diary', 'profile', 'data']) { await go(page, h); }
await go(page, 'diary');
const ev = await page.evaluate(() => ({ xss: window.__xss, polluted: ({}).polluted, imgs: document.querySelectorAll('#mhView img, #mhView svg, #mhView script').length, hidden: getComputedStyle(document.body).display }));
ok('hostile backup cannot run script or add elements', ev.xss === undefined && ev.imgs === 0 && ev.hidden !== 'none', ev);
ok('hostile backup cannot pollute prototypes', ev.polluted === undefined);
const after = JSON.parse(await stored(page));
ok('hostile values cleaned', after.profile.birthYear === null && after.profile.heightCm === null && after.profile.sex === 'unspecified' && after.profile.allergens.join() === 'peanut' && after.ui.theme === 'system' && after.reminders.length === 1 && after.plan === null, after.profile);
ok('hostile grams clamped and bad numbers become unknown', after.diary[today][0].grams === 5000 && after.diary[today][0].nutrients.kcal === null && after.diary[today][0].nutrients.protein === 5);
ok('hostile backup cannot switch off consent rules', after.consent === 'device' && !('__proto__' in after.diary && after.diary.__proto__ !== Object.prototype));
await go(page, 'data');
await page.setInputFiles('#mhRestore', { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
ok('broken file rejected', (await waitStatus(page, 'not a My Health backup')).includes('not a My Health backup'));

// ---- routing edge cases never break the page
for (const h of ['__proto__', 'constructor', 'foods/constructor', 'traditional/__proto__', 'learn/%E0%A4%A', 'diary/2026-13-45', 'toString', 'hasOwnProperty']) {
  await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(30);
  ok('route #' + h + ' renders safely', (await page.locator('#mhView h2').count()) === 1);
}

// ---- display: dark theme and large text
await go(page, 'data');
await page.selectOption('form[data-form=display] select[name=theme]', 'dark');
await page.selectOption('form[data-form=display] select[name=textSize]', 'large');
await page.click('form[data-form=display] button');
ok('dark theme applied', await page.evaluate(() => document.body.classList.contains('mh-dark') && getComputedStyle(document.body).backgroundColor === 'rgb(15, 23, 34)'));
ok('large text applied', await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) > 18));
for (const h of ['today', 'progress', 'profile', 'diary', 'traditional/misir-wat', 'plan', 'allergy', 'mind', 'data']) { await go(page, h); await axe(page, 'dark + large text: ' + h); }
await go(page, 'profile');
const deskHidden = await focusHiddenUnderHeader(page, 60);
ok('desktop, large text: keyboard focus never hidden under the sticky header (profile)', deskHidden.length === 0, deskHidden);
await go(page, 'data');
if (OUT) { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: OUT + '/my-health-dark.png', fullPage: false }); }
await page.selectOption('form[data-form=display] select[name=theme]', 'system');
await page.selectOption('form[data-form=display] select[name=textSize]', 'normal');
await page.click('form[data-form=display] button');

// ---- stop saving removes the stored copy
await page.click('[data-act=stop-saving]');
ok('stop saving removes stored data', (await stored(page)) === null);
await go(page, 'diary');
ok('entries stay for this visit after stop saving', (await viewText(page)).includes('<img src=x'));
await page.fill('#mhSearch', 'banana'); await page.click('#mhResultsList [data-ref="banana"]'); await page.click('button:has-text("Add to diary")');
ok('nothing written after stop saving', (await stored(page)) === null);

// ---- eating disorder answer turns calorie and weight features off everywhere
await go(page, 'profile');
await page.fill('input[name=birthYear]', '1990');
await page.fill('input[name=ft]', '5'); await page.fill('input[name=inch]', '6'); await page.fill('input[name=lb]', '140');
await page.check('input[name=considerations][value=eatingDisorder]');
await page.click('button:has-text("Save my profile")');
ok('eating disorder: calorie and weight toggles off', !(await page.isChecked('input[name=trackCalories]')) && !(await page.isChecked('input[name=trackWeight]')));
results = await page.locator('#mhResults').innerText();
ok('eating disorder: no calorie targets or BMI', !results.includes('Suggested daily target') && !results.includes('BMI:'), results.slice(0, 300));
await go(page, 'today');
ok('eating disorder: no calorie card', !(await viewText(page)).includes('Calories'));
await go(page, 'diary');
ok('eating disorder: diary shows no kcal', !/\d kcal/.test(await viewText(page)));
await go(page, 'plan');
ok('eating disorder: planner shows support message and no portion sizing', (await viewText(page)).includes('eating disorder') && await page.isDisabled('input[name=useEnergy]'));
await go(page, 'move');
ok('eating disorder: no weight log', !(await viewText(page)).includes('Log weight'));
await go(page, 'profile');
await page.uncheck('input[name=considerations][value=eatingDisorder]');
await page.check('input[name=considerations][value=fluidRestriction]');
await page.check('input[name=trackCalories]'); await page.check('input[name=trackWeight]');
await page.click('button:has-text("Save my profile")');
await go(page, 'move');
ok('fluid restriction: no general water target', !(await viewText(page)).includes('Reference for drinks'));

// ---- disabled modules stay disabled
await go(page, 'data');
const notYet = await viewText(page);
ok('health records and AI listed as not available', notYet.includes('Personal health records') && notYet.includes('AI wellness assistant'));
ok('no blood pressure, glucose or lab inputs anywhere', (await page.locator('input[name*=pressure], input[name*=glucose], input[name*=lab]').count()) === 0);

// ---- page-wide checks
await collect(page);
const joined = [...allText].join('\n');
ok('no unsupported medical, legal or safety claims', !FORBIDDEN.test(joined), (joined.match(FORBIDDEN) || [])[0]);
ok('no em dashes in page text', !/[—]/.test(joined), (joined.match(/.{30}—.{30}/) || [])[0]);
ok('no Content-Security-Policy violations', (await page.evaluate(() => window.__csp)).length === 0, await page.evaluate(() => window.__csp));
ok('no page errors (desktop)', errors.length === 0, errors);
if (OUT) await page.screenshot({ path: OUT + '/my-health-desktop.png' });
await ctx.close();

// ================================================================= in-page reminders with a controlled clock
{
  const c = await newContext({ viewport: { width: 1024, height: 800 } });
  await c.clock.install({ time: new Date('2026-12-03T10:00:05') });
  const p = await c.newPage(); const e2 = watch(p, 'reminders');
  await p.goto(BASE + '/my-health.html'); await p.waitForSelector('#mhView h2');
  // The page's own local time (the context runs in America/Chicago), so the reminder is due this minute.
  const hm = await p.evaluate(() => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); });
  await p.fill('form[data-form=reminder] input[name=time]', hm);
  await p.fill('form[data-form=reminder] input[name=text]', 'Synthetic reminder');
  await p.click('form[data-form=reminder] button');
  await p.click('#mhConsentNo');
  await p.clock.runFor(22000);
  ok('reminder appears at its time', (await p.locator('#mhStatus').innerText()).includes('Reminder: Synthetic reminder'));
  ok('no page errors (reminders)', e2.length === 0, e2);
  await c.close();
}

// ================================================================= my progress: seeded synthetic data and a fixed date
// Twelve weeks of made-up entries ending on Friday, December 4, 2026. Every expected number below was worked out
// by hand from these entries (see the comments), not by the page's own code.
{
  const shift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const meal = (kcal, fiber, sodium) => [{ meal: 'lunch', kind: 'custom', ref: 'synthetic', label: 'Synthetic lunch', grams: 400, nutrients: { kcal, fiber, sodium }, quality: 'user-entered' }];
  function seed(over = {}) {
    const activity = [], add = (date, type, minutes) => activity.push({ date, type, minutes, steps: null });
    // Week Nov 28 to Dec 4: brisk walks 3 x 30 + running 20 (vigorous, counts 40) = 130 minutes; strength on Dec 1.
    ['2026-11-28', '2026-11-30', '2026-12-02'].forEach(d => add(d, 'walkingBrisk', 30)); add('2026-12-03', 'running', 20); add('2026-12-01', 'strength', 20);
    // Week Nov 21 to Nov 27: 3 x 60 = 180. Week Nov 14 to Nov 20: nothing. Six weeks before that: 3 x 50 = 150 each.
    ['2026-11-21', '2026-11-24', '2026-11-26'].forEach(d => add(d, 'walkingBrisk', 60));
    for (const end of ['2026-11-13', '2026-11-06', '2026-10-30', '2026-10-23', '2026-10-16', '2026-10-09']) [1, 3, 5].forEach(k => add(shift(end, -k), 'walkingBrisk', 50));
    // Sleep: 3 nights of 8 h and 3 of 7 h in the last week (7.5 h); 2 nights of 6 h early in November.
    const sleep = {};
    ['2026-11-28', '2026-11-29', '2026-11-30'].forEach(d => { sleep[d] = { bed: '22:30', wake: '06:30', quality: null }; });
    ['2026-12-01', '2026-12-02', '2026-12-03'].forEach(d => { sleep[d] = { bed: '23:30', wake: '06:30', quality: null }; });
    ['2026-11-01', '2026-11-02'].forEach(d => { sleep[d] = { bed: '00:30', wake: '06:30', quality: 3 }; });
    // Food: 10 days in the last 30 (1,800 kcal, 20 g fiber, 2,000 mg sodium), 4 days in the 30 before (2,000, 14, 2,600).
    const diary = {};
    for (let i = 0; i < 10; i++) diary[shift('2026-12-04', -i)] = meal(1800, 20, 2000);
    ['2026-10-10', '2026-10-20', '2026-10-25', '2026-11-01'].forEach(d => { diary[d] = meal(2000, 14, 2600); });
    return Object.assign({ v: 1, consent: 'device', consentAt: '2026-11-01T15:00:00.000Z', policy: '2026-12-03',
      profile: { units: 'imperial', birthYear: 1985, had18: true, sex: 'female', heightCm: 165, weightKg: 68.5, activity: 'light', goals: [], patterns: ['balanced'], allergens: [], otherAllergies: [], intolerances: [], considerations: {}, trackCalories: true, trackWeight: true },
      diary, activity, sleep, water: { '2026-12-01': 1500, '2026-12-02': 2500, '2026-11-25': 1000 }, mood: { '2026-12-03': { score: 2, note: 'private note' } }, gratitude: {},
      weights: [['2026-09-18', 70], ['2026-10-02', 69.8], ['2026-10-16', 69.5], ['2026-10-30', 69.3], ['2026-11-13', 69], ['2026-11-27', 68.7], ['2026-12-03', 68.5]].map(([date, kg]) => ({ date, kg })),
      custom: [], customDishes: [], favorites: [], recent: [], reminders: [], plan: null, ui: { period: 'day', textSize: 'normal', theme: 'system' } }, over);
  }
  const c = await newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  await c.clock.setFixedTime(new Date('2026-12-04T12:00:00-06:00'));
  const p = await c.newPage(); const e4 = watch(p, 'progress');
  async function load(state, hash = 'progress') {
    await p.goto(BASE + '/my-health.html#' + hash); await p.waitForSelector('#mhView h2');
    await p.evaluate(s => localStorage.setItem('hh_health_v1', JSON.stringify(s)), state);
    await p.reload(); await p.waitForSelector('#mhView h2');
  }
  const plot = name => p.locator('.mh-plot[data-chart="' + name + '"]');
  const section = name => p.locator('section:has(.mh-plot[data-chart="' + name + '"])');
  const sectionText = async name => (await section(name).innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
  await load(seed());
  ok('progress: the view opens from its tab', (await p.locator('#mhView h2').innerText()) === 'My progress' && (await p.locator('#mhTabs a[aria-current="page"]').innerText()) === 'My progress');
  let pv = await viewText(p);
  ok('progress: says averages leave out days with nothing logged', /never counted as zero/.test(pv));

  // 30-day comparison: Nov 5 to Dec 4 against Oct 6 to Nov 4.
  ok('progress: the two 30-day periods are named', pv.includes('Nov 5 to Dec 4') && pv.includes('Oct 6 to Nov 4'));
  const cardText = async title => (await p.locator('.mh-card:has(h3:text-is("' + title + '"))').innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
  ok('progress: days with food logged, 10 against 4', /10 of 30 days.*The 30 days before: 4 of 30 days\. 6 more days\./.test(await cardText('Days with food logged')), await cardText('Days with food logged'));
  ok('progress: calories per logged day, 1,800 against 2,000', /1,800 kcal.*The 30 days before: 2,000 kcal\. Down 200 kcal\./.test(await cardText('Calories')), await cardText('Calories'));
  ok('progress: fiber per logged day, 20 g against 14 g', /20 g.*The 30 days before: 14 g\. Up 6 g\./.test(await cardText('Fiber')), await cardText('Fiber'));
  ok('progress: sodium per logged day, 2,000 mg against 2,600 mg', /2,000 mg.*The 30 days before: 2,600 mg\. Down 600 mg\./.test(await cardText('Sodium')), await cardText('Sodium'));
  // Activity: 130 + 180 + 150 (Nov 8 to 12) + 50 (Nov 5) = 510 min in 30 days, 119 a week; before: 650 min, 152 a week.
  ok('progress: activity per week over 30 days, 119 against 152', /119 min a week.*The 30 days before: 152 min a week\. Down 33 min a week\./.test(await cardText('Activity')), await cardText('Activity'));
  ok('progress: sleep, 7.5 h over 6 nights against 6 h over 2', /7\.5 h.*6 nights.*The 30 days before: 6 h, 2 nights\. Up 1\.5 h\./.test(await cardText('Sleep')), await cardText('Sleep'));
  // Water: (1,000 + 1,500 + 2,500) / 3 days = 1,667 ml = 56 fl oz; nothing in the 30 days before.
  ok('progress: water per logged day, nothing logged before', /56 fl oz.*The 30 days before: nothing logged\./.test(await cardText('Water')), await cardText('Water'));
  // Weight: (69 + 68.7 + 68.5) / 3 = 68.73 kg = 151.5 lb; before (69.5 + 69.3) / 2 = 69.4 kg = 153 lb.
  ok('progress: average weigh-in, 151.5 lb against 153 lb', /151\.5 lb.*The 30 days before: 153 lb, 2 weigh-ins\. Down 1\.5 lb\./.test(await cardText('Weight')), await cardText('Weight'));
  ok('progress: mood is not shown', !/mood|private note/i.test(pv));

  // Weekly activity: 8 columns (weeks with minutes), none for the 4 weeks with nothing logged.
  ok('progress: an activity column for each week with minutes, none for the 4 empty weeks', (await plot('activity').locator('.mh-bar').count()) === 8 && (await plot('activity').locator('.mh-hit').count()) === 12);
  const actText = await sectionText('activity');
  ok('progress: activity summary', actText.includes('Last 7 days: 130 minutes. 150 minutes or more in 7 of the 12 weeks.'), actText.slice(0, 400));
  ok('progress: activity reference line at 150 minutes', (await plot('activity').locator('.mh-ref').count()) === 1);
  await section('activity').locator('summary').click({ timeout: 3000 }).catch(() => {});
  const actRows = await section('activity').locator('tbody tr').allInnerTexts();
  ok('progress: activity table, newest first, an empty week says so', actRows.length === 12 && /Nov 28 to Dec 4\s+130\s+1/.test(actRows[0]) && /Nov 14 to Nov 20\s+Nothing logged/.test(actRows[2]), actRows.slice(0, 3));

  // Hover and keyboard reading.
  await plot('activity').locator('.mh-hit[data-i="11"]').hover({ timeout: 3000 }).catch(() => {});
  const tip = section('activity').locator('.mh-tip');
  const tipText = () => tip.innerText({ timeout: 1000 }).catch(() => '');
  ok('progress: hovering a week shows its numbers', await tip.isVisible() && /130 min[\s\S]*Nov 28 to Dec 4[\s\S]*1 strength day/.test(await tipText()), await tipText());
  ok('progress: the hovered column is highlighted', (await plot('activity').locator('.mh-bar.is-on').getAttribute('data-mark', { timeout: 1000 }).catch(() => null)) === '11');
  await p.mouse.move(5, 5);
  ok('progress: the tooltip goes away when the pointer leaves', !(await tip.isVisible()));
  // WCAG 1.4.13: a tooltip opened by hovering can be closed with Escape without moving the pointer or the focus.
  await plot('activity').locator('.mh-hit[data-i="11"]').hover({ timeout: 3000 }).catch(() => {});
  const focusBefore = await p.evaluate(() => document.activeElement && document.activeElement.className);
  await p.keyboard.press('Escape');
  ok('progress: Escape closes a tooltip opened by hovering, with the pointer still there', !(await tip.isVisible()) && (await p.evaluate(() => document.activeElement && document.activeElement.className)) === focusBefore && !/mh-plot/.test(focusBefore || ''), focusBefore);
  await p.mouse.move(5, 5);
  await plot('activity').focus({ timeout: 3000 }).catch(() => {});
  ok('progress: focusing a chart reads the newest week', await tip.isVisible() && (await tipText()).includes('130 min') && (await p.locator('#mhChartLive').innerText({ timeout: 1000 }).catch(() => '')).includes('130 min'));
  const valVis = () => plot('activity').locator('.mh-val').evaluate(t => getComputedStyle(t).visibility, null, { timeout: 1000 }).catch(() => null);
  ok('progress: the printed newest value steps aside while a tooltip is open', (await valVis()) === 'hidden');
  await p.keyboard.press('ArrowLeft');
  ok('progress: the left arrow key reads the week before', (await tipText()).includes('180 min') && (await p.locator('#mhChartLive').innerText({ timeout: 1000 }).catch(() => '')).includes('180 min'));
  await p.keyboard.press('ArrowLeft');
  ok('progress: a week with nothing logged reads as nothing logged, not 0', (await tipText()).includes('Nothing logged') && !(await tipText()).includes('0 min'));
  ok('progress: the week being read is marked on the chart, even with nothing logged', await plot('activity').evaluate(el => { const b = el.querySelector('.mh-band'), h = el.querySelector('.mh-hit[data-i="9"]'); return !!b && !!h && b.getAttribute('visibility') === 'visible' && b.getAttribute('x') === h.getAttribute('x') && b.getAttribute('width') === h.getAttribute('width'); }, null, { timeout: 1000 }).catch(() => false));
  await p.keyboard.press('Home');
  ok('progress: Home goes to the oldest week', (await tipText()).includes('Sep 12 to Sep 18'));
  await p.keyboard.press('Escape');
  ok('progress: Escape hides the tooltip', !(await tip.isVisible()));
  ok('progress: the printed newest value comes back when the tooltip closes', (await valVis()) === 'visible');
  await p.keyboard.press('Tab');
  ok('progress: a chart is a single tab stop', (await p.evaluate(() => document.activeElement.closest('.mh-plot') === null)));

  // Sleep and water.
  const slText = await sectionText('sleep');
  ok('progress: sleep summary, 7.5 hours over 6 nights', slText.includes('Last 7 days: 7.5 hours a night on average (6 nights logged).'), slText.slice(0, 300));
  ok('progress: sleep columns only for weeks with nights logged (2 weeks)', (await plot('sleep').locator('.mh-bar').count()) === 2);
  const waText = await sectionText('water');
  ok('progress: water summary, 2,000 ml = 68 fl oz a day over 2 days', waText.includes('Last 7 days: 68 fl oz a day on average (2 days logged).'), waText.slice(0, 300));
  ok('progress: water reference shown as general guidance (74 fl oz)', waText.includes('about 74 fl oz a day') && (await plot('water').locator('.mh-ref').count()) === 1, waText.slice(0, 300));

  // Weight: 7 weigh-ins, down 1.5 kg = 3.3 lb since Sep 18, no fast-loss notice.
  ok('progress: a dot for each of the 7 weigh-ins', (await plot('weight').locator('.mh-dot').count()) === 7 && (await plot('weight').locator('.mh-line').count()) === 1);
  const wtText = await sectionText('weight');
  ok('progress: latest weigh-in and change since the first one', wtText.includes('Latest: 151 lb on Thu, Dec 3. Since Fri, Sep 18: down 3.3 lb.'), wtText.slice(0, 300));
  ok('progress: no fast-loss notice for slow, steady change', !wtText.includes('faster than'));

  // The page's Content Security Policy: no inline styles in the drawn charts, no violations.
  ok('progress: no style attributes in the view', (await p.locator('#mhView [style]').count()) === 0);
  await axe(p, 'my progress (seeded data)');
  if (OUT) await p.screenshot({ path: OUT + '/my-health-progress.png', fullPage: true });

  // Charts follow the width they get: a narrow window redraws them, with nothing sticking out.
  await p.setViewportSize({ width: 320, height: 700 }); await p.waitForTimeout(150);
  ok('progress at 320px: charts redrawn to fit', await p.evaluate(() => [...document.querySelectorAll('.mh-plot svg')].every(s => +s.getAttribute('width') <= innerWidth - 24 && s.getBoundingClientRect().right <= innerWidth)), await p.evaluate(() => [...document.querySelectorAll('.mh-plot svg')].map(s => s.getAttribute('width'))));
  ok('progress at 320px: no sideways scrolling', await noOverflow(p));
  await plot('activity').focus({ timeout: 3000 }).catch(() => {}); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  const tipLines = await section('activity').locator('.mh-tip').evaluate(t => [...t.children].map(el => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length; }), null, { timeout: 1000 }).catch(() => []);
  ok('progress at 320px: each tooltip line stays on one line', tipLines.length === 2 && tipLines.every(n => n === 1), tipLines);
  await p.keyboard.press('Escape');
  await p.emulateMedia({ colorScheme: 'dark' });
  await axe(p, 'my progress, 320px, dark');
  if (OUT) await p.screenshot({ path: OUT + '/my-health-progress-phone-dark.png', fullPage: true });
  await p.emulateMedia({ colorScheme: 'light' }); await p.setViewportSize({ width: 1280, height: 900 });

  // Metric units.
  const metricState = seed(); metricState.profile.units = 'metric';
  await load(metricState);
  const wtMetric = await sectionText('weight'), waMetric = await sectionText('water');
  ok('progress: metric units for weight and water', wtMetric.includes('Latest: 68.5 kg') && wtMetric.includes('down 1.5 kg') && waMetric.includes('2,000 ml a day'), [wtMetric.slice(0, 200), waMetric.slice(0, 200)]);

  // Loss faster than about 2 lb a week over 4 weeks: 1.4 kg (3.1 lb) a week.
  const fast = seed({ weights: [['2026-11-06', 72], ['2026-11-13', 70.6], ['2026-11-20', 69.2], ['2026-11-27', 67.8], ['2026-12-04', 66.4]].map(([date, kg]) => ({ date, kg })) });
  await load(fast);
  const fastText = await sectionText('weight');
  ok('progress: fast loss gets a calm notice that points to a doctor', /loss of about 3\.1 lb a week/.test(fastText) && fastText.includes('faster than the 1 to 2 lb a week') && /talk with a doctor/.test(fastText), fastText.slice(0, 500));

  // Eating disorder: no weight chart, no weight card, no calories anywhere on the view.
  const ed = seed(); ed.profile.considerations = { eatingDisorder: true };
  await load(ed);
  pv = await viewText(p);
  ok('progress, eating disorder: no weight or calories', (await plot('weight').count()) === 0 && !/weight|weigh-in|kcal|calorie/i.test(pv), (pv.match(/.{40}(weight|weigh-in|kcal|calorie).{40}/i) || [])[0]);
  ok('progress, eating disorder: activity, sleep and water still shown', (await plot('activity').count()) === 1 && (await plot('sleep').count()) === 1 && (await plot('water').count()) === 1);

  // Weight tracking switched off without an eating disorder: no weight either.
  const off = seed(); off.profile.trackWeight = false; off.profile.trackCalories = false;
  await load(off);
  pv = await viewText(p);
  ok('progress, tracking off: no weight chart or card and no calories', (await plot('weight').count()) === 0 && !/weigh-in|kcal|calorie/i.test(pv) && !(await p.locator('.mh-card h3').allInnerTexts()).includes('Weight'));

  // Fluid restriction: no general water reference, the clinician's limit comes first.
  const fluid = seed(); fluid.profile.considerations = { fluidRestriction: true };
  await load(fluid);
  const waFluid = await sectionText('water');
  ok('progress, fluid restriction: no general water reference', (await plot('water').locator('.mh-ref').count()) === 0 && !/reference/i.test(waFluid) && waFluid.includes("follow your clinician's limit"), waFluid.slice(0, 300));

  // Today's week view agrees with My progress: water is averaged over the days with water logged (Dec 1 and 2:
  // 1,500 and 2,500 ml, so 2,000 ml = 68 fl oz), not spread over all 7 days as if the other 5 were 0.
  await load(seed(), 'today');
  await p.click('[data-act=period][data-period=week]', { timeout: 3000 }).catch(() => {});
  ok('today, week: water is averaged over the days logged, not counted as 0 on the others', /68 fl oz.*2 days/.test(await cardText('Water')), await cardText('Water'));

  // Move and reports: a day with no water logged says so, never "0 fl oz" (Tue, Dec 1 and Wed, Dec 2 have 1,500
  // and 2,500 ml, about 51 and 85 fl oz; the other 5 of the last 7 days have nothing).
  await load(seed(), 'move');
  const moveWater = await p.locator('#mhView section:has(> h3:text-is("Water")) p', { hasText: 'Last 7 days' }).innerText({ timeout: 2000 }).catch(() => '');
  ok('move: the last 7 days of water say "not logged" for days with nothing logged, not 0', /Tue 51 fl oz/.test(moveWater) && /Wed 85 fl oz/.test(moveWater) && (moveWater.match(/not logged/g) || []).length === 5 && !/\b0 fl oz/.test(moveWater), moveWater);
  await load(seed(), 'data');
  const reportWater = async period => {
    await p.selectOption('form[data-form=report] select[name=period]', period, { timeout: 2000 }).catch(() => {});
    await p.check('form[data-form=report] input[name=sections][value=water]', { timeout: 2000 }).catch(() => {});
    await p.click('form[data-form=report] button[value=show]', { timeout: 2000 }).catch(() => {});
    return p.locator('#mhReport h4:text-is("Water") + p').innerText({ timeout: 2000 }).catch(() => '');
  };
  const repWeek = await reportWater('week');
  ok('report: water lists only the days with water logged, never 0', /Tue, Dec 1: 51 fl oz/.test(repWeek) && /Wed, Dec 2: 85 fl oz/.test(repWeek) && !/\b0 fl oz|Nov 28|Dec 4/.test(repWeek), repWeek);
  const repDay = await reportWater('day');
  ok('report: a period with no water logged says there are no entries', repDay === 'No entries.', repDay);

  // Nothing logged at all: a short explanation and where to start.
  const blankState = seed({ diary: {}, activity: [], sleep: {}, water: {}, weights: [] });
  await load(blankState);
  pv = await viewText(p);
  ok('progress, nothing logged: explains and links to where to start', pv.includes('Nothing to show yet') && (await p.locator('#mhView a[href="#move"]').count()) > 0 && (await p.locator('#mhView a[href="#diary"]').count()) > 0 && (await p.locator('.mh-plot').count()) === 0);
  await axe(p, 'my progress (nothing logged)');

  ok('progress: no Content-Security-Policy violations', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
  ok('progress: no em or en dashes in the view', !/[\u2014\u2013]/.test(await viewText(p)));
  ok('no page errors (progress)', e4.length === 0, e4);
  await c.close();
}

// ================================================================= phones: layout, targets, accessibility
for (const [label, opts] of [['Pixel 7', devices['Pixel 7']], ['320px phone', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const c = await newContext(Object.assign({}, opts, { colorScheme: label === '320px phone' ? 'dark' : 'light' }));
  const p = await c.newPage(); const e3 = watch(p, label);
  await p.goto(BASE + '/my-health.html'); await p.waitForSelector('#mhView h2');
  for (const h of ['today', 'progress', 'profile', 'diary', 'foods', 'traditional', 'traditional/doro-wat', 'recipe', 'plan', 'allergy', 'move', 'mind', 'learn', 'learn/sodium', 'data']) {
    await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(40);
    if (h === 'plan') { await p.click('button:has-text("Make my plan")'); await p.waitForSelector('#mhPlanOut table'); }
    ok(label + ': no sideways scrolling on #' + h, await noOverflow(p), await p.evaluate(() => [...document.querySelectorAll('#mhView *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.mh-scroll')).slice(0, 4).map(e => e.tagName + '.' + e.className)));
    const small = await p.evaluate(() => [...document.querySelectorAll('#mhView .mh-btn, #mhView .mh-chip, #mhTabs a, #mhView input:not([type=hidden]):not([type=file]), #mhView select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 24 || r.width < 24); }).map(e => e.outerHTML.slice(0, 80)));
    ok(label + ': touch targets at least 24px on #' + h, small.length === 0, small);
  }
  for (const h of ['today', 'diary', 'plan', 'allergy']) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(40); await axe(p, label + ': ' + h); }
  await p.evaluate(() => { location.hash = 'profile'; }); await p.waitForTimeout(60);
  const phoneHidden = await focusHiddenUnderHeader(p, 60);
  ok(label + ': keyboard focus never hidden under the sticky header (profile)', phoneHidden.length === 0, phoneHidden);
  if (OUT) await p.screenshot({ path: OUT + '/my-health-' + label.replace(/\W+/g, '-').toLowerCase() + '.png', fullPage: true });
  ok('no page errors (' + label + ')', e3.length === 0, e3);
  await c.close();
}

// ================================================================= network and storage summary
ok('no requests to any other site (only this site, stubbed fonts and the mocked barcode lookup)', unexpected.length === 0, unexpected);
await browser.close(); server.close();
if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(OUT + '/my-health-axe.json', JSON.stringify(axeReport, null, 1)); }
console.log(`my health: ${pass} passed, ${fail} failed, ${axeReport.length} accessibility scans`);
process.exit(fail ? 1 : 0);
