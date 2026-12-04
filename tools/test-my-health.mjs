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
ok('12 section tabs', (await page.locator('#mhTabs a').count()) === 12);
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
for (const h of ['today', 'profile', 'diary', 'traditional/misir-wat', 'plan', 'allergy', 'mind', 'data']) { await go(page, h); await axe(page, 'dark + large text: ' + h); }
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

// ================================================================= phones: layout, targets, accessibility
for (const [label, opts] of [['Pixel 7', devices['Pixel 7']], ['320px phone', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const c = await newContext(Object.assign({}, opts, { colorScheme: label === '320px phone' ? 'dark' : 'light' }));
  const p = await c.newPage(); const e3 = watch(p, label);
  await p.goto(BASE + '/my-health.html'); await p.waitForSelector('#mhView h2');
  for (const h of ['today', 'profile', 'diary', 'foods', 'traditional', 'traditional/doro-wat', 'recipe', 'plan', 'allergy', 'move', 'mind', 'learn', 'learn/sodium', 'data']) {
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
