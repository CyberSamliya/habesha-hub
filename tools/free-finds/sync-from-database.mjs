// Copies the published offers from the database into data/free-finds/offers.json, so the static pages match.
//   node tools/free-finds/sync-from-database.mjs && node build-pages.js
// Reads only what any visitor can read, with the publishable key. Works after free-finds-config.js is enabled.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const C = createRequire(import.meta.url)('../../free-finds-core.js'), window = {};
new Function('window', readFileSync(new URL('../../free-finds-config.js', import.meta.url), 'utf8'))(window);
const D = window.HH_FF_DB; if (!D.enabled) { console.error('The database is not switched on in free-finds-config.js.'); process.exit(1); }
const r = await fetch(D.url + '/rest/v1/ff_offers?select=*&status=eq.published&order=id&limit=5000', { headers: { apikey: D.key } }); if (!r.ok) throw new Error('HTTP ' + r.status);
const rows = (await r.json()).map(x => Object.fromEntries(C.COLUMNS.map(k => [k, x[k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())] ?? null])));
const bad = rows.filter(o => !C.validate(o).ok); bad.forEach(o => console.log('Left out: ' + o.id + ' ' + C.validate(o).errors.join(' ')));
const good = rows.filter(o => !bad.includes(o)); if (!good.length) { console.error('No offers came back, so nothing was changed.'); process.exit(1); }
writeFileSync(new URL('../../data/free-finds/offers.json', import.meta.url), '[\n' + good.map(o => JSON.stringify(o)).join(',\n') + '\n]\n'); console.log(good.length + ' offers written.');
