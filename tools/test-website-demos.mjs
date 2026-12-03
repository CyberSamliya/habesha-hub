// Browser test for the two website concept pages in website-demos/.
// Requires playwright-core and axe-core. Run: CHROME_PATH=/path/to/chrome node tools/test-website-demos.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const base = `http://localhost:${srv.address().port}/website-demos/`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL', m); } };
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH });
async function open(file, vp) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) errs.push(m.text()); });
  await p.goto(base + file); return { p, ctx, errs };
}
async function axe(p, name) {
  await p.addScriptTag({ content: axeSrc });
  const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] }));
  r.violations.forEach(v => console.log('AXE', name, v.id, v.nodes.length, v.nodes[0].target.join(' ')));
  ok(r.violations.length === 0, name + ' axe');
}
for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
  const tag = vp.width > 800 ? 'desk' : 'phone';
  // Restaurant
  { const { p, ctx, errs } = await open('habesha-garden.html', vp);
    ok(await p.locator('.concept').innerText().then(t => /not The Habesha Garden's official website/.test(t)), 'hg concept notice');
    const total = await p.locator('.dish').count(); ok(total > 40, 'hg dishes ' + total);
    await p.click('button[data-f="v"]');
    const shown = await p.locator('.dish:not([hidden])').count();
    ok(shown > 5 && shown < total, 'hg vegan filter ' + shown);
    ok(await p.locator('.dish:not([hidden])').evaluateAll(d => d.every(x => x.dataset.tags.includes('v'))), 'hg vegan only');
    ok(/Showing \d+ of/.test(await p.locator('#status').innerText()), 'hg status text');
    await p.fill('#q', 'lentil');
    await p.waitForFunction(() => document.querySelectorAll('.dish:not([hidden])').length <= 3);
    ok(await p.locator('.dish:not([hidden]) .en').allInnerTexts().then(t => t.includes('Misir wot')), 'hg search lentil finds misir wot');
    await p.fill('#q', 'zzzz'); await p.waitForFunction(() => !document.getElementById('empty').hidden);
    ok(await p.locator('#empty').isVisible(), 'hg empty state');
    await p.click('#clear'); await p.waitForTimeout(50);
    ok(await p.locator('.dish:not([hidden])').count() === total, 'hg clear restores');
    ok(await p.locator('a[href="tel:+16149295579"]').count() >= 3, 'hg call links');
    ok(await p.locator('.bar').isVisible() === (tag === 'phone'), 'hg phone bar only on phone');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'hg no sideways scroll');
    await axe(p, 'hg-' + tag);
    ok(errs.length === 0, 'hg errors ' + errs.join('|'));
    await ctx.close(); }
  // Grocery
  { const { p, ctx, errs } = await open('lalibela-grocery.html', vp);
    ok(await p.locator('.concept').innerText().then(t => /not Lalibela Grocery's official website/.test(t)), 'lg concept notice');
    const items = p.locator('.item button'); ok(await items.count() >= 20, 'lg items');
    await items.nth(0).click(); await items.nth(3).click();
    ok(await items.nth(0).getAttribute('aria-pressed') === 'true', 'lg pressed');
    ok(await p.locator('#items li').count() === 2, 'lg list has 2');
    ok((await p.locator('#live').innerText()).includes('added'), 'lg live announcement');
    if (tag === 'phone') {
      ok(await p.locator('#barCount').innerText() === 'My list (2)', 'lg bar count');
      ok(!(await p.locator('#list').isVisible()) || !(await p.locator('#list').evaluate(e => e.classList.contains('open'))), 'lg sheet closed');
      await p.click('#openList'); await p.waitForTimeout(350);
      ok(await p.locator('#closeList').isVisible(), 'lg sheet opens');
      await axe(p, 'lg-phone-sheet');
      await p.keyboard.press('Escape'); await p.waitForTimeout(350);
      ok(await p.locator('#shade').isHidden(), 'lg escape closes');
    }
    await items.nth(0).click();
    ok(await p.locator('#items li').count() === 1, 'lg toggle removes');
    await p.reload(); ok(await p.locator('#items li').count() === 1, 'lg list survives reload');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'lg no sideways scroll');
    await axe(p, 'lg-' + tag);
    ok(errs.length === 0, 'lg errors ' + errs.join('|'));
    await ctx.close(); }
}
await b.close(); srv.close();
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
