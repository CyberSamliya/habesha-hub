// Looks for new offers in the feeds listed in data/free-finds/feeds.json, and writes candidates for a person to review.
//   node tools/free-finds/discover.mjs [--out candidates.md]
// Only feeds with "approved": true and a link to the terms that allow our use are read. Candidates are never published:
// someone must open the official page, record the real cost and conditions, and add the offer.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { robotsAllows } from './monitor.mjs';
const C = createRequire(import.meta.url)('../../free-finds-core.js'), read = f => JSON.parse(readFileSync(new URL('../../data/free-finds/' + f, import.meta.url), 'utf8'));
const un = s => String(s || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
export function parseFeed(xml) {
  return [...String(xml).slice(0, 3e6).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 200).map(([x]) => { const t = n => un((x.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, 'i')) || [])[1]); return { title: t('title').slice(0, 120), url: t('link') || un((x.match(/<link\b[^>]*href="([^"]+)"/i) || [])[1]), description: (t('description') || t('summary')).slice(0, 400), date: t('pubDate') || t('updated') }; });
}
const FREE = /\bfree\b|no[- ]cost|at no charge|giveaway|complimentary/i, NOT = /free trial|sugar[- ]free|gluten[- ]free|smoke[- ]free|toll[- ]free|free shipping|buy one|risk[- ]free/i;
export function candidates(items, feed, offers) {
  return items.filter(i => i.title && C.safeUrl(i.url).url && FREE.test(i.title + ' ' + i.description) && !NOT.test(i.title)).map(i => { const o = Object.assign({ id: '-', provider: feed.name, summary: i.description }, i); return Object.assign(o, { flags: C.screen(o).flags, duplicate: C.duplicates(o, offers)[0] }); }).filter(o => !o.duplicate && !o.flags.some(f => f.level === 'high'));
}
if (process.argv[1]?.endsWith('discover.mjs')) {
  const feeds = read('feeds.json').filter(f => f.approved === true && f.terms), offers = read('offers.json'), out = ['# Possible new offers to review', '', 'Nothing here has been checked or published. Open the official page before adding any of these.'], agent = { headers: { 'user-agent': 'HabeshaFreeFindsCheck/1.0 (+https://habeshahubusa.com/free-finds)' }, signal: AbortSignal.timeout(60000) };
  if (!feeds.length) out.push('', 'No feed is approved yet. Add one to data/free-finds/feeds.json after reading its terms.');
  for (const f of feeds) {
    try { const u = new URL(f.url), rb = await fetch(u.origin + '/robots.txt', agent).then(r => r.ok ? r.text() : ''); if (!robotsAllows(rb, u.pathname + u.search)) { out.push('', `## ${f.name}`, 'Skipped: robots.txt does not allow it.'); continue; }
      const r = await fetch(f.url, agent); if (!r.ok) throw new Error('HTTP ' + r.status); const c = candidates(parseFeed(await r.text()), f, offers);
      out.push('', `## ${f.name} (${c.length})`, ...c.map(o => `- ${o.title.replace(/[*_`[\]<>@]/g, '')} ${o.url}${o.flags.length ? '. Look again: ' + o.flags.map(x => x.reason).join(' ') : ''}`)); } catch (e) { out.push('', `## ${f.name}`, 'Could not be read: ' + e.message); }
  }
  const i = process.argv.indexOf('--out'); if (i > 0) writeFileSync(process.argv[i + 1], out.join('\n') + '\n'); console.log(out.join('\n'));
}
