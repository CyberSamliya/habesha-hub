// Daily and weekly check of published offers. Reads only; it never publishes, edits or removes an offer.
//   node tools/free-finds/monitor.mjs [--weekly] [--offline] [--out report.md]
// Looks at: end dates, offers due for a new check, broken links, links that now lead to another website, and wording
// such as "offer has ended". Pages are requested once each, one at a time per website, only when that website's
// robots.txt allows it. A website that refuses automated visits is listed for a person to check, never worked around.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const C = createRequire(import.meta.url)('../../free-finds-core.js');
const AGENT = 'HabeshaFreeFindsCheck/1.0 (+https://habeshahubusa.com/free-finds)', wait = ms => new Promise(r => setTimeout(r, ms));

// The rules for our name if the file has them, otherwise the rules for everyone (*).
export function robotsAllows(txt, path) {
  const groups = []; let cur = null, last = '';
  for (const line of String(txt).split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i); if (!m) continue; const k = m[1].toLowerCase(), v = m[2];
    if (k === 'user-agent') { if (last !== 'user-agent') groups.push(cur = { agents: [], rules: [] }); cur.agents.push(v.toLowerCase()); } else if (cur && (k === 'allow' || k === 'disallow') && v) cur.rules.push([k, v]);
    last = k;
  }
  const mine = groups.filter(g => g.agents.some(a => a !== '*' && 'habeshafreefindscheck'.includes(a))), use = mine.length ? mine : groups.filter(g => g.agents.includes('*'));
  let best = ['allow', '']; for (const [k, v] of use.flatMap(g => g.rules)) { const re = new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$')); if (re.test(path) && (v.length > best[1].length || (v.length === best[1].length && k === 'allow'))) best = [k, v]; }
  return best[0] === 'allow';
}
const ENDED = /(this |the )?(offer|promotion|program|giveaway|sweepstakes|event) (has |is )?(now )?(ended|expired|closed|over)\b|no longer (available|accepting)|sold out|out of samples|registration is closed/i;
const strip = h => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
// The first 300 KB is enough for the signs we look for.
async function head(r, max = 3e5) { let t = ''; const d = new TextDecoder(); for await (const c of r.body) { t += d.decode(c, { stream: true }); if (t.length > max) break; } return t; }

export async function checkLink(o, robots, get = fetch) {
  const u = new URL(o.url), opt = { headers: { 'user-agent': AGENT, accept: 'text/html,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(20000) };
  try {
    if (!robots.has(u.origin)) { const r = await get(u.origin + '/robots.txt', opt).catch(() => null); robots.set(u.origin, r && r.ok ? (await r.text()).slice(0, 5e5) : r && r.status >= 500 ? 'User-agent: *\nDisallow: /' : ''); }
    if (!robotsAllows(robots.get(u.origin), u.pathname + u.search)) return { kind: 'manual', note: 'The website asks automated visitors to stay away.' };
    const r = await get(o.url, opt);
    if ([401, 403, 405, 406, 429, 451, 503].includes(r.status)) return { kind: 'manual', note: `The website refused the automated check (HTTP ${r.status}).` };
    if (r.status >= 400) return { kind: 'broken', note: `HTTP ${r.status}` };
    const base = h => h.replace(/^www\./, '').split('.').slice(-2).join('.'); if (r.url && base(new URL(r.url).hostname) !== base(u.hostname)) return { kind: 'moved', note: 'Now leads to ' + new URL(r.url).hostname };
    const m = strip(await head(r)).match(ENDED); return m ? { kind: 'wording', note: `The page says "${m[0].trim()}".` } : { kind: 'ok' };
  } catch (e) { return { kind: e.name === 'TimeoutError' ? 'manual' : 'broken', note: e.name === 'TimeoutError' ? 'No answer within 20 seconds.' : 'Could not connect.' }; }
}
export async function run(list, { today, offline, weekly, get, gap = 2000 } = {}) {
  const live = list.filter(o => !C.lifecycle(o, today).expired), ended = list.filter(o => C.lifecycle(o, today).expired), res = [];
  if (!offline) { const robots = new Map(), by = new Map(); live.forEach(o => { const h = new URL(o.url).hostname; by.set(h, [...(by.get(h) || []), o]); });
    const q = [...by.values()]; await Promise.all(Array.from({ length: 6 }, async () => { for (let g; (g = q.shift());) for (const [i, o] of g.entries()) { if (i) await wait(gap); res.push([o, await checkLink(o, robots, get)]); } })); }
  const of = k => res.filter(([, r]) => r.kind === k), line = (o, n) => `- **${o.title.replace(/[*_`[\]<>]/g, '')}** (\`${o.id}\`) ${o.url}${n ? '. ' + n : ''}`;
  const urgent = [['Broken links', of('broken')], ['Links that now lead to another website', of('moved')], ['Pages that may say the offer has ended', of('wording')]];
  const soon = live.filter(o => C.lifecycle(o, today).endingSoon), due = live.filter(o => C.lifecycle(o, today).recheckDue);
  const out = [`# Free Finds ${weekly ? 'weekly report' : 'daily check'}, ${today}`, '', `${list.length} offers: ${live.length} live, ${ended.length} past their end date and already hidden. ${offline ? 'Links were not checked.' : `${of('ok').length} links worked.`}`];
  const sec = (h, rows) => { if (rows.length) out.push('', `## ${h} (${rows.length})`, ...rows); };
  urgent.forEach(([h, r]) => sec(h, r.map(([o, x]) => line(o, x.note)))); sec('Ended since the last cleanup', ended.map(o => line(o, 'Ended ' + o.endDate)));
  if (weekly) { sec('Due for a new check by a person', due.map(o => line(o, 'Last checked ' + (o.verifiedDate || 'never')))); sec('Ending in the next 14 days', soon.map(o => line(o, 'Ends ' + o.endDate))); sec('Could not be checked automatically', of('manual').map(([o, x]) => line(o, x.note)));
    const n = {}; live.forEach(o => { n[o.category] = (n[o.category] || 0) + 1; }); sec('Live offers by category', Object.entries(C.CATEGORIES).map(([k, c]) => `- ${c.label}: ${n[k] || 0}`)); const d = live.flatMap(o => C.duplicates(o, live).map(x => [o, x])).filter(([o, x]) => o.id < x.id); sec('Possible duplicates', d.map(([o, x]) => line(o, `${x.reason} as \`${x.id}\`.`))); }
  return { text: out.join('\n') + '\n', urgent: urgent.reduce((s, [, r]) => s + r.length, 0) };
}
if (process.argv[1]?.endsWith('monitor.mjs')) {
  const a = process.argv, today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const r = await run(JSON.parse(readFileSync(new URL('../../data/free-finds/offers.json', import.meta.url), 'utf8')), { today, offline: a.includes('--offline'), weekly: a.includes('--weekly') });
  const f = a.indexOf('--out'); if (f > 0) writeFileSync(a[f + 1], r.text); console.log(r.text); if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, 'urgent=' + r.urgent + '\n', { flag: 'a' });
}
