// Copies checked offers into data/free-finds/offers.json.  node tools/free-finds/import-offers.js <offers.json|offers.csv>
// Adds new ids, updates known ones, keeps the date each was first added, corrects a label that hides a cost, and
// refuses offers that fail the checks. Then run: node build-pages.js
'use strict';
const fs = require('fs'), path = require('path'), C = require('../../free-finds-core.js');
const src = process.argv[2], out = path.join(__dirname, '../../data/free-finds/offers.json');
if (!src) { console.error('Name the file to import.'); process.exit(1); }
const raw = fs.readFileSync(src, 'utf8'), have = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : [];
let list; if (/\.csv$/i.test(src)) { const r = C.fromCSV(raw); if (r.error) { console.error(r.error); process.exit(1); } list = r.items.map(i => i.offer); } else list = JSON.parse(raw);
const map = new Map(have.map(o => [o.id, o])), today = C.today(new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })));
let added = 0, changed = 0, refused = 0;
for (const x of list) {
  const old = map.get(x.id), o = {}; for (const c of C.COLUMNS) o[c] = x[c] === undefined ? null : x[c];
  o.states = o.states || []; o.addedDate = (old && old.addedDate) || o.addedDate || today;
  const c = C.classify(o); if (c !== o.classification) { console.log(`${o.id}: label changed from ${o.classification} to ${c}, because of its costs or conditions`); o.classification = c; }
  const v = C.validate(o, { today }), dup = C.duplicates(o, [...map.values()]), s = C.screen(o);
  dup.forEach(d => console.log(`${o.id}: possible duplicate of ${d.id} (${d.reason})`)); if (s.level === 'high') console.log(`${o.id}: look again: ${s.flags.map(f => f.reason).join(' ')}`);
  if (!v.ok) { refused++; console.log(`${o.id}: NOT imported: ${v.errors.join(' ')}`); continue; }
  if (!old) added++; else if (JSON.stringify(old) !== JSON.stringify(o)) changed++; map.set(o.id, o);
}
fs.writeFileSync(out, '[\n' + [...map.values()].sort((a, b) => a.id.localeCompare(b.id)).map(o => JSON.stringify(o)).join(',\n') + '\n]\n');
console.log(`${added} added, ${changed} updated, ${refused} refused, ${map.size} in total.`);
