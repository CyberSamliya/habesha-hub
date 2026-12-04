// Checks netlify.toml with Netlify's own open-source parsers (@netlify/redirect-parser and @netlify/headers-parser,
// the code Netlify Build uses). The build set in the Netlify dashboard publishes its own _redirects and _headers, so
// this site's rules must live in netlify.toml. Local servers and the other test suites ignore these rules, so a
// mistake here would only show on the live site.
//   node tools/test-netlify-config.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllRedirects } from '@netlify/redirect-parser';
import { parseAllHeaders } from '@netlify/headers-parser';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const netlifyConfigPath = path.join(ROOT, 'netlify.toml');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } };

// A path a rule's "from" matches, for the simple forms used here: an exact path, or a folder ending in "/*".
const matches = (from, p) => (from.endsWith('/*') ? p === from.slice(0, -2) || p.startsWith(from.slice(0, -1)) : p === from);

// ---- the file parses, and leaves the dashboard's build settings alone
const { redirects, errors: redirectErrors } = await parseAllRedirects({ netlifyConfigPath, minimal: false });
ok('redirect rules parse without errors', redirectErrors.length === 0, redirectErrors.map(e => e.message));
const { headers, errors: headerErrors } = await parseAllHeaders({ netlifyConfigPath, minimal: false });
ok('header rules parse without errors', headerErrors.length === 0, headerErrors.map(e => e.message));
ok('no [build] section, so the build settings in the Netlify dashboard still apply', !/^\s*\[build/m.test(readFileSync(netlifyConfigPath, 'utf8')));

// ---- _redirects and _headers in the repository hold no rules: Netlify does not apply them on this site
const fileRules = await parseAllRedirects({ redirectsFiles: [path.join(ROOT, '_redirects')] });
ok('_redirects holds no rules', fileRules.redirects.length === 0 && fileRules.errors.length === 0, fileRules.redirects.map(r => r.from));
const fileHeaders = await parseAllHeaders({ headersFiles: [path.join(ROOT, '_headers')] });
ok('_headers holds no rules', fileHeaders.headers.length === 0 && fileHeaders.errors.length === 0, fileHeaders.headers.map(h => h.for));

// ---- maintainer files and retired addresses return the site's 404 page
const notFound = ['/admin', '/admin/*', '/admin.html', '/admin-login.html', '/soc-lab.html', '/soc-lab/*',
  '/tools/*', '/workflows/*', '/ISSUE_TEMPLATE/*', '/docs/health/*', '/supabase/health-phase1.sql',
  '/2026-09-28-phase5-ca-ny-nj.json', '/2026-09-28-phase6-metros.json', '/2026-09-28-phase7-states.json',
  '/2026-09-28-phase8-audit.json', '/2026-09-28-phase8-links.json'];
for (const from of notFound) {
  const rule = redirects.find(r => r.from === from);
  ok(`${from} returns the 404 page`, rule && rule.to === '/404.html' && rule.status === 404 && rule.force === true, rule);
}
ok('the 404 page exists', existsSync(path.join(ROOT, '404.html')));
// Netlify shows the 404 page at the address that was asked for, such as /docs/health/README.md or
// /places/<unknown>, so a relative address in it would point inside that folder: no styles, no menu script, and
// links to pages that do not exist. Every address must start at the site root.
const relative = [...readFileSync(path.join(ROOT, '404.html'), 'utf8').matchAll(/\s(?:href|src)="([^"]*)"/g)]
  .map(m => m[1]).filter(u => !/^(\/|#|https?:|mailto:|tel:)/.test(u));
ok('every address in the 404 page starts at the site root, so it works at any depth', relative.length === 0, relative);
for (const file of [...readdirSync(path.join(ROOT, 'docs/health')).map(f => 'docs/health/' + f), 'supabase/health-phase1.sql', 'tools/test-netlify-config.mjs']) {
  ok(`/${file} is not served`, redirects.some(r => r.status === 404 && matches(r.from, '/' + file)));
}

// ---- no 404 rule hides a page visitors use, unless it is listed here on purpose (for example a page taken
// down in an emergency, docs/health/DEPLOYMENT-ROLLBACK.md, section 6), such as '/my-health.html'
const hiddenOnPurpose = [];
const sitemap = readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const publicPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname.replace(/^\/habesha-hub(?=\/)/, ''));
publicPaths.push(...readdirSync(ROOT).filter(f => f.endsWith('.html')).map(f => '/' + f));
publicPaths.push(...readdirSync(path.join(ROOT, 'places')).filter(f => f.endsWith('.html')).map(f => '/places/' + f));
ok('enough public pages to check', publicPaths.length > 700, publicPaths.length);
const hidden = publicPaths.filter(p => !hiddenOnPurpose.includes(p) && redirects.some(r => r.status === 404 && matches(r.from, p)));
ok('no public page matches a 404 rule', hidden.length === 0, hidden);

// ---- old client-rendered profile addresses move to the static place pages
for (const from of ['/listing.html', '/listing']) {
  const rule = redirects.find(r => r.from === from);
  ok(`${from}?id= moves to /places/:id`, rule && rule.query && rule.query.id === ':id' && rule.to === '/places/:id' && rule.status === 301 && rule.force === true, rule);
}

// ---- security headers on every page
const site = headers.find(h => h.for === '/*');
const expected = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
for (const [name, value] of Object.entries(expected)) ok(`every page sends ${name}`, site && site.values[name] === value, site && site.values[name]);

// ---- the site uses nothing these headers turn off: the camera, the microphone, location, payments, being shown
// inside a frame, or a popup that talks back through window.opener. Such a feature would work in local tests and
// break on the live site, so a new one needs the headers changed first.
const SKIP = new Set(['node_modules', '.git', 'tools', 'docs', 'test-results', 'playwright-report', '.browsers', 'supabase', 'workflows', 'ISSUE_TEMPLATE']);
const files = [];
const walk = dir => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) { if (!SKIP.has(entry.name)) walk(path.join(dir, entry.name)); }
    else if (/\.(html|js|mjs)$/.test(entry.name)) files.push(path.join(dir, entry.name));
  }
};
walk(ROOT);
ok('enough site files to scan', files.length > 400, files.length);
const turnedOff = {
  'the camera or microphone': /getUserMedia|BarcodeDetector|\bMediaRecorder\b/,
  'location': /navigator\.geolocation/,
  'payments': /\bPaymentRequest\b/,
  'being shown in a frame': /<iframe\b|window\.(top|parent)\b/,
  'window.opener': /window\.open\(|\bwindow\.opener\b|\b(?<!no)opener\./,
};
for (const [what, pattern] of Object.entries(turnedOff)) {
  const users = files.filter(f => pattern.test(readFileSync(f, 'utf8'))).map(f => path.relative(ROOT, f));
  ok(`no page uses ${what}`, users.length === 0, users);
}

console.log(`netlify.toml: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
