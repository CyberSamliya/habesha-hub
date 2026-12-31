// Habesha Free Finds: rules shared by the page build, the visitor's browser, the management page, the
// monitoring tools and the tests. Pure functions only: no storage, network or page access.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.HHFreeFinds = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // kind: "offer" (promotions) or "help" (assistance). The two are never mixed in one list.
  const CATEGORIES = {
    'samples': { label: 'Free samples', kind: 'offer' },
    'baby-family': { label: 'Baby & family', kind: 'offer' },
    'food': { label: 'Food & groceries', kind: 'offer' },
    'personal-care': { label: 'Health & personal care', kind: 'offer' },
    'household': { label: 'Household goods', kind: 'offer' },
    'education': { label: 'Classes & training', kind: 'offer' },
    'software': { label: 'Software & technology', kind: 'offer' },
    'books': { label: 'Books & children', kind: 'offer' },
    'events': { label: 'Free community events', kind: 'offer' },
    'giveaways': { label: 'Brand giveaways', kind: 'offer' },
    'local-business': { label: 'Local Habesha business offers', kind: 'offer' },
    'community-assistance': { label: 'Community assistance', kind: 'help' }
  };
  const CLASSES = {
    free: { label: '100% Free', free: true, text: 'No purchase, payment, shipping fee or subscription.' },
    sample: { label: 'Free Sample', free: true, text: 'A promotional sample. Conditions are listed on the offer.' },
    testing: { label: 'Product Testing', free: true, text: 'You may get a product in exchange for honest feedback. Not everyone is chosen.' },
    giveaway: { label: 'Giveaway', free: true, text: 'Decided by chance. Entering does not mean you will receive anything.' },
    assistance: { label: 'Community Assistance', free: true, text: 'Help from a nonprofit, government or community group. You may need to qualify.' },
    shipping: { label: 'Shipping Required', free: false, text: 'The item is free, but you pay shipping or handling.' },
    conditional: { label: 'Conditional Promotion', free: false, text: 'Needs a purchase, membership, subscription or payment card.' }
  };
  const SCOPES = ['nationwide', 'state', 'local'], MODES = ['online', 'mail', 'in-person'], RISKS = ['low', 'medium', 'high'];
  const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
  // First three ZIP digits to state (USPS prefixes), as [from, to, state].
  const ZIP3 = [[5, 5, 'NY'], [10, 27, 'MA'], [28, 29, 'RI'], [30, 38, 'NH'], [39, 49, 'ME'], [50, 54, 'VT'], [55, 55, 'MA'], [56, 59, 'VT'], [60, 62, 'CT'], [63, 63, 'CT'], [64, 69, 'CT'], [70, 89, 'NJ'], [100, 149, 'NY'], [150, 196, 'PA'], [197, 199, 'DE'], [200, 200, 'DC'], [201, 201, 'VA'], [202, 205, 'DC'], [206, 219, 'MD'], [220, 246, 'VA'], [247, 268, 'WV'], [270, 289, 'NC'], [290, 299, 'SC'], [300, 319, 'GA'], [320, 349, 'FL'], [350, 369, 'AL'], [370, 385, 'TN'], [386, 397, 'MS'], [398, 399, 'GA'], [400, 427, 'KY'], [430, 459, 'OH'], [460, 479, 'IN'], [480, 499, 'MI'], [500, 528, 'IA'], [530, 549, 'WI'], [550, 567, 'MN'], [570, 577, 'SD'], [580, 588, 'ND'], [590, 599, 'MT'], [600, 629, 'IL'], [630, 658, 'MO'], [660, 679, 'KS'], [680, 693, 'NE'], [700, 714, 'LA'], [716, 729, 'AR'], [730, 732, 'OK'], [733, 733, 'TX'], [734, 749, 'OK'], [750, 799, 'TX'], [800, 816, 'CO'], [820, 831, 'WY'], [832, 838, 'ID'], [840, 847, 'UT'], [850, 865, 'AZ'], [870, 884, 'NM'], [885, 885, 'TX'], [889, 898, 'NV'], [900, 961, 'CA'], [967, 968, 'HI'], [970, 979, 'OR'], [980, 994, 'WA'], [995, 999, 'AK']];
  // Metro areas we can match by ZIP. Other places are matched by state.
  const METRO_ZIP = { Columbus: [[430, 432]], Cleveland: [[440, 441]], Cincinnati: [[450, 452]], 'Washington, DC': [[200, 209], [220, 223]], Minneapolis: [[550, 551], [553, 555]], Atlanta: [[300, 303], [311, 311]], Seattle: [[980, 981]], Dallas: [[750, 753]], Houston: [[770, 775]], 'Los Angeles': [[900, 918]] };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  const dayNum = s => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
  const today = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const fmtDate = s => isDate(s) ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const words = s => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // ---------------------------------------------------------------- links
  const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'shorturl.at', 'rb.gy', 't.ly', 'lnkd.in', 'tiny.cc', 's.id']);
  // Returns {url} for a link we are willing to publish, or {error}. Never follows the link.
  function safeUrl(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { error: 'Add the official web address.' };
    if (s.length > 500) return { error: 'The web address is too long.' };
    if (/[\s<>"'`\\\u0000-\u001f]/.test(s)) return { error: 'The web address contains characters that are not allowed.' };
    let u; try { u = new URL(s); } catch (e) { return { error: 'This is not a complete web address. It should start with https://' }; }
    if (u.protocol !== 'https:') return { error: 'The web address must start with https://' };
    if (u.username || u.password) return { error: 'The web address must not contain a user name or password.' };
    if (u.port) return { error: 'The web address must not name a port.' };
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!/\./.test(h) || /^[\d.]+$/.test(h) || h.startsWith('[') || /\.(local|internal|test|example|invalid|localhost)$/.test(h)) return { error: 'The web address must be a public website.' };
    if (/(^|\.)xn--/.test(h)) return { error: 'This web address uses look-alike letters. Use the plain address.' };
    if (SHORTENERS.has(h.replace(/^www\./, ''))) return { error: 'Shortened links hide where they go. Use the full address.' };
    return { url: u.href, host: h.replace(/^www\./, '') };
  }
  const hostOf = u => { const r = safeUrl(u); return r.host || ''; };
  const TRACKING = /^(utm_|fbclid$|gclid$|mc_|ref$|igshid$)/i;
  function canonicalUrl(raw) {
    const r = safeUrl(raw); if (r.error) return '';
    const u = new URL(r.url);
    [...u.searchParams.keys()].forEach(k => { if (TRACKING.test(k)) u.searchParams.delete(k); });
    u.searchParams.sort();
    return r.host + u.pathname.replace(/\/+$/, '').toLowerCase() + (u.search || '');
  }

  // ---------------------------------------------------------------- classification
  // The strictest class the facts allow. Costs always win over what the submitter chose.
  function classify(o) {
    if (o.purchaseRequired === true || o.subscriptionRequired === true || o.cardRequired === true) return 'conditional';
    if (o.classification === 'conditional') return 'conditional';
    if (Number(o.shippingFee) > 0 || o.classification === 'shipping') return 'shipping';
    return CLASSES[o.classification] ? o.classification : 'sample';
  }
  const isFree = o => CLASSES[classify(o)].free;
  const kindOf = o => classify(o) === 'assistance' || (CATEGORIES[o.category] || {}).kind === 'help' ? 'help' : 'offer';
  function costLine(o) {
    const c = classify(o), n = Number(o.shippingFee);
    if (c === 'conditional') return o.purchaseRequired ? 'Purchase needed' : o.subscriptionRequired ? 'Subscription needed' : o.cardRequired ? 'Payment card needed' : 'Conditions apply';
    if (c === 'shipping') return n > 0 ? '$' + n.toFixed(2) + ' shipping' : 'Shipping fee';
    return '$0';
  }

  // ---------------------------------------------------------------- dates
  const RECHECK_DAYS = { help: 90, offer: 30 };
  function lifecycle(o, now) {
    const t = now || today();
    const left = isDate(o.endDate) ? dayNum(o.endDate) - dayNum(t) : null;
    const age = isDate(o.verifiedDate) ? dayNum(t) - dayNum(o.verifiedDate) : null;
    return { expired: left !== null && left < 0, endingSoon: left !== null && left >= 0 && left <= 14, daysLeft: left,
      recheckDue: age === null || age > RECHECK_DAYS[kindOf(o)], verifiedAge: age,
      isNew: isDate(o.addedDate || o.verifiedDate) && dayNum(t) - dayNum(o.addedDate || o.verifiedDate) <= 14 };
  }

  // ---------------------------------------------------------------- checks before an offer can be published
  const TEXT = { title: [4, 120], provider: [2, 100], summary: [20, 400], eligibility: [0, 300], costNote: [0, 200], dataCollected: [0, 200], evidence: [0, 400], city: [0, 80], metro: [0, 80] };
  const BOOLS = ['purchaseRequired', 'subscriptionRequired', 'cardRequired', 'registrationRequired', 'family', 'recurring', 'sponsored', 'affiliate', 'featured'];
  function validate(o, opt = {}) {
    const errors = [], warnings = [], t = opt.today || today();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.id || '') || String(o.id).length > 80) errors.push('id: use lowercase letters, numbers and hyphens (80 at most).');
    for (const [k, [min, max]] of Object.entries(TEXT)) {
      const v = o[k] == null ? '' : o[k];
      if (typeof v !== 'string') { errors.push(k + ': must be text.'); continue; }
      if (v.trim().length < min) errors.push(k + ': needs at least ' + min + ' characters.');
      if (v.length > max) errors.push(k + ': ' + max + ' characters at most.');
      if (/<[a-z!/]/i.test(v)) errors.push(k + ': HTML is not allowed.');
    }
    if (!CATEGORIES[o.category]) errors.push('category: unknown value "' + o.category + '".');
    if (!CLASSES[o.classification]) errors.push('classification: unknown value "' + o.classification + '".');
    else if (classify(o) !== o.classification) errors.push('classification: the costs and conditions make this "' + CLASSES[classify(o)].label + '", not "' + CLASSES[o.classification].label + '".');
    if (!SCOPES.includes(o.scope)) errors.push('scope: use nationwide, state or local.');
    if (o.mode && !MODES.includes(o.mode)) errors.push('mode: use online, mail or in-person.');
    if (!Array.isArray(o.states || []) || (o.states || []).some(s => !STATES[s])) errors.push('states: use two-letter codes such as OH.');
    if (o.scope !== 'nationwide' && !(o.states || []).length) errors.push('states: name the state for a state or local offer.');
    const u = safeUrl(o.url); if (u.error) errors.push('url: ' + u.error);
    if (o.termsUrl) { const x = safeUrl(o.termsUrl); if (x.error) errors.push('termsUrl: ' + x.error); }
    for (const k of BOOLS) if (o[k] != null && typeof o[k] !== 'boolean') errors.push(k + ': use true, false or leave it empty.');
    if (o.shippingFee != null && !(typeof o.shippingFee === 'number' && o.shippingFee >= 0 && o.shippingFee < 1000)) errors.push('shippingFee: use a number such as 4.99.');
    for (const k of ['endDate', 'verifiedDate', 'addedDate']) if (o[k] && !isDate(o[k])) errors.push(k + ': use the form 2026-12-31.');
    if (!isDate(o.verifiedDate)) errors.push('verifiedDate: an offer needs the date someone checked the official page.');
    else if (dayNum(o.verifiedDate) - dayNum(t) > 1) errors.push('verifiedDate: the date is in the future.');
    if (o.risk && !RISKS.includes(o.risk)) errors.push('risk: use low, medium or high.');
    if (kindOf(o) === 'help' && (o.sponsored || o.affiliate)) errors.push('sponsored: assistance can never be sponsored or an affiliate link.');
    if (o.risk === 'high') errors.push('risk: high-risk offers cannot be published.');
    if (Object.keys(o).some(k => /notes?$/i.test(k) && k !== 'costNote')) errors.push('internal notes must not be in public data.');
    for (const k of ['purchaseRequired', 'cardRequired', 'registrationRequired']) if (o[k] == null) warnings.push(k + ' is unknown; the page says so.');
    if (lifecycle(o, t).expired) warnings.push('This offer has ended.');
    if (lifecycle(o, t).recheckDue) warnings.push('Due to be checked again.');
    return { ok: !errors.length, errors, warnings };
  }

  // Signals for a person to look at. A flag never publishes or rejects anything by itself.
  function screen(o) {
    const flags = [], text = [o.title, o.summary, o.eligibility, o.costNote, o.description, o.conditions].join(' ').toLowerCase();
    const add = (level, reason) => flags.push({ level, reason });
    const u = safeUrl(o.url); if (u.error) add('high', u.error);
    if (/social security|\bssn\b|bank account|routing number|credit card number|passport number|immigration status|medicaid number/.test(text)) add('high', 'Asks for sensitive identity, money or medical information.');
    if (/gift ?card|bitcoin|crypto|wire transfer|western union|zelle|cash ?app/.test(text)) add('high', 'Mentions a payment method scams often use.');
    if (/act now|only \d+ left|last chance|guaranteed winner|you(?:'ve| have) won|100% guaranteed/.test(text)) add('medium', 'Uses pressure or guaranteed-winner wording.');
    if (/free trial|trial period|cancel any ?time/.test(text) && o.classification !== 'conditional') add('medium', 'Looks like a trial. Check whether it needs a payment card.');
    if (/whatsapp|telegram/.test(text) && /contact|message|text/.test(text)) add('medium', 'Asks people to apply through a private chat.');
    if (!u.error && /\.(top|xyz|click|loan|work|gq|tk|ml|cf|buzz|rest|icu)$/.test(u.host)) add('medium', 'The web address ending is common in scams.');
    if (!u.error && o.provider) {
      const p = words(o.provider).split(' ').filter(w => w.length > 3), h = u.host.replace(/[^a-z0-9]/g, '');
      if (p.length && !p.some(w => h.includes(w)) && !/\.(gov|edu|org)$/.test(u.host)) add('low', 'The web address does not contain the provider\'s name. Confirm it is official.');
    }
    return { level: ['high', 'medium', 'low'].find(l => flags.some(f => f.level === l)) || 'none', flags };
  }

  function duplicates(o, list) {
    const cu = canonicalUrl(o.url), wt = new Set(words(o.title).split(' ')), p = words(o.provider);
    return list.filter(x => x !== o && x.id !== o.id).map(x => {
      const xt = new Set(words(x.title).split(' ')), both = [...wt].filter(w => xt.has(w)).length, sim = both / (wt.size + xt.size - both || 1);
      const sameUrl = cu && cu === canonicalUrl(x.url), sameP = p && p === words(x.provider);
      if (sameUrl && (sim >= 0.3 || sameP)) return { id: x.id, title: x.title, reason: 'Same official page' };
      if (sameP && sim >= 0.6) return { id: x.id, title: x.title, reason: 'Same provider and a very similar title' };
      return null;
    }).filter(Boolean);
  }

  // ---------------------------------------------------------------- search and filters
  function zipInfo(zip) {
    if (!/^\d{5}$/.test(zip || '')) return null;
    const n = Number(zip.slice(0, 3)), s = ZIP3.find(([a, b]) => n >= a && n <= b);
    if (!s) return null;
    const metro = Object.keys(METRO_ZIP).find(m => METRO_ZIP[m].some(([a, b]) => n >= a && n <= b)) || '';
    return { state: s[2], metro };
  }
  const inPlace = (o, state, metro) => o.scope === 'nationwide' || ((o.states || []).includes(state) && (o.scope === 'state' || !metro || !(o.metro || o.city) || words(o.metro || o.city) === words(metro)));
  const areaText = o => o.scope === 'nationwide' ? 'Nationwide' : [o.city || o.metro, (o.states || []).length > 3 ? o.states.length + ' states' : (o.states || []).filter(s => !(s === 'DC' && / DC$/.test(o.city || o.metro || ''))).map(s => o.city || o.metro ? s : STATES[s]).join(', ')].filter(Boolean).join(', ');
  // f: q, zip, city, state, nationwide, category, mode, cost ("free" by default, or "all"), noRegistration, noPurchase,
  //    testing, family, endsWithin, newOnly, recent
  function filter(list, f = {}, now) {
    const q = words(f.q).split(' ').filter(Boolean), z = zipInfo(f.zip), city = words(f.city);
    return list.filter(o => {
      const c = classify(o), l = lifecycle(o, now);
      if (l.expired) return false;
      if (f.cost !== 'all' && !CLASSES[c].free) return false;
      if (f.category && o.category !== f.category) return false;
      if (f.mode && (f.mode === 'online' ? !['online', 'mail'].includes(o.mode) : o.mode !== f.mode)) return false;
      if (f.nationwide && o.scope !== 'nationwide') return false;
      if (f.state && !inPlace(o, f.state)) return false;
      if (z && !inPlace(o, z.state, z.metro)) return false;
      if (city && o.scope === 'local' && !words([o.city, o.metro].join(' ')).includes(city)) return false;
      if (f.noRegistration && o.registrationRequired !== false) return false;
      if (f.noPurchase && o.purchaseRequired !== false) return false;
      if (f.testing && c !== 'testing') return false;
      if (f.family && !(o.family || o.category === 'baby-family')) return false;
      if (f.endsWithin && !(l.daysLeft !== null && l.daysLeft <= Number(f.endsWithin))) return false;
      if (f.newOnly && !l.isNew) return false;
      if (f.recent && !(l.verifiedAge !== null && l.verifiedAge <= 7)) return false;
      if (q.length) {
        const hay = words([o.title, o.provider, o.summary, o.eligibility, o.city, o.metro, (CATEGORIES[o.category] || {}).label, CLASSES[c].label, (o.states || []).map(s => s + ' ' + STATES[s]).join(' ')].join(' '));
        if (!q.every(w => hay.includes(w))) return false;
      }
      return true;
    });
  }
  function sort(list, by, now) {
    const near = o => o.scope === 'local' ? 0 : o.scope === 'state' ? 1 : 2, d = (a, b) => String(b.verifiedDate || '').localeCompare(String(a.verifiedDate || '')) || a.title.localeCompare(b.title);
    const cmp = { ending: (a, b) => (lifecycle(a, now).daysLeft ?? 1e6) - (lifecycle(b, now).daysLeft ?? 1e6) || d(a, b), newest: (a, b) => String(b.addedDate || b.verifiedDate || '').localeCompare(String(a.addedDate || a.verifiedDate || '')) || d(a, b), near: (a, b) => near(a) - near(b) || d(a, b) }[by] || d;
    return list.slice().sort(cmp);
  }

  // ---------------------------------------------------------------- CSV
  const COLUMNS = ['id', 'title', 'provider', 'url', 'termsUrl', 'category', 'classification', 'summary', 'costNote', 'shippingFee', 'purchaseRequired', 'subscriptionRequired', 'cardRequired', 'registrationRequired', 'eligibility', 'family', 'scope', 'states', 'city', 'metro', 'mode', 'endDate', 'recurring', 'dataCollected', 'sponsored', 'affiliate', 'risk', 'verifiedDate', 'addedDate', 'evidence'];
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false; const s = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  function fromCSV(text, opt) {
    const rows = parseCSV(text); if (!rows.length) return { error: 'The file is empty.', items: [] };
    const head = rows[0].map(h => h.trim()), unknown = head.filter(h => !COLUMNS.includes(h)), missing = ['id', 'title', 'provider', 'url', 'category', 'classification', 'scope'].filter(h => !head.includes(h));
    if (unknown.length || missing.length) return { error: (missing.length ? 'Missing columns: ' + missing.join(', ') + '. ' : '') + (unknown.length ? 'Unknown columns: ' + unknown.join(', ') + '.' : ''), items: [] };
    if (rows.length > 501) return { error: 'Import 500 rows at most at a time.', items: [] };
    const seen = [];
    const items = rows.slice(1).map((r, i) => {
      const o = {}, bad = [];
      if (r.length > head.length) bad.push('This row has more cells than the header. Check for a missing quotation mark.');
      head.forEach((h, j) => {
        let v = (r[j] || '').trim(); if (/^'[=+\-@]/.test(v)) v = v.slice(1);
        if (v === '') { o[h] = null; return; }
        if (BOOLS.includes(h)) { if (/^(true|yes)$/i.test(v)) o[h] = true; else if (/^(false|no)$/i.test(v)) o[h] = false; else { o[h] = null; bad.push(h + ': use true, false or leave it empty.'); } }
        else if (h === 'shippingFee') o[h] = Number(v.replace(/^\$/, ''));
        else if (h === 'states') o[h] = v.split(/[;|,\s]+/).filter(Boolean).map(x => x.toUpperCase());
        else o[h] = v;
      });
      if (!o.states) o.states = [];
      const v = validate(o, opt), dup = duplicates(o, seen);
      if (seen.some(x => x.id === o.id)) bad.push('id: used twice in this file.');
      seen.push(o);
      return { row: i + 2, offer: o, errors: bad.concat(v.errors), warnings: v.warnings.concat(dup.map(d => 'Possible duplicate of ' + d.id + '.')) };
    });
    return { items };
  }
  // Cells that a spreadsheet would run as a formula get a leading apostrophe.
  const csvCell = v => { let s = v == null ? '' : Array.isArray(v) ? v.join(' ') : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const toCSV = (list, cols = COLUMNS) => cols.join(',') + '\r\n' + list.map(o => cols.map(c => csvCell(o[c])).join(',')).join('\r\n') + '\r\n';

  // ---------------------------------------------------------------- card markup (used by the build and the browser)
  const yesNo = (v, yes, no) => v === true ? yes : v === false ? no : 'Not stated by the provider';
  const T = s => '<span>' + esc(s) + '</span>';
  const fact = (k, v) => '<div><dt>' + esc(k) + '</dt><dd>' + v + '</dd></div>';
  function facts(o, now) {
    const l = lifecycle(o, now);
    return '<dl class="ff-facts">' + fact('Who can get it', '<span lang="en">' + esc(o.eligibility || 'Not stated by the provider') + '</span>') +
      fact('Where', T(areaText(o))) + (o.mode ? fact('How', T({ online: 'Online', mail: 'By mail', 'in-person': 'In person' }[o.mode])) : '') +
      fact('Sign-up', T(yesNo(o.registrationRequired, 'Sign-up needed', 'No sign-up'))) +
      fact('Ends', o.endDate ? '<time datetime="' + o.endDate + '">' + esc(fmtDate(o.endDate)) + '</time>' + (l.endingSoon ? ' <strong class="ff-soon">Ending soon</strong>' : '') : T('No end date given')) +
      fact('Last checked', '<time datetime="' + esc(o.verifiedDate) + '">' + esc(fmtDate(o.verifiedDate)) + '</time>' + (l.recheckDue ? ' <strong class="ff-soon">Due for a new check</strong>' : '')) + '</dl>';
  }
  // opt: up (path to the site root), page (true when free-finds/<id>.html exists), saved, now, h (heading level)
  function card(o, opt = {}) {
    const c = classify(o), up = opt.up || '', h = opt.h || 3, host = hostOf(o.url);
    const title = opt.page ? '<a href="' + up + 'free-finds/' + esc(o.id) + '.html">' + esc(o.title) + '</a>' : esc(o.title);
    return '<article class="ff-card ff-c-' + c + '" data-offer="' + esc(o.id) + '">' +
      '<div class="ff-price"><span class="ff-cost">' + esc(costLine(o)) + '</span><span class="ff-class">' + esc(CLASSES[c].label) + '</span></div>' +
      '<div class="ff-body"><p class="ff-cat">' + icon(o.category) + T((CATEGORIES[o.category] || {}).label || '') + '</p>' +
      '<h' + h + ' lang="en">' + title + '</h' + h + '><p class="ff-by"><span>From</span> <span lang="en">' + esc(o.provider) + '</span></p>' +
      (o.sponsored || o.affiliate ? '<p class="ff-ad">' + T(o.sponsored ? 'Sponsored' : 'Paid link') + '</p>' : '') +
      '<p class="ff-sum" lang="en">' + esc(o.summary) + '</p>' + (o.costNote && !/^(no charge|free|\$0)\.?$/i.test(o.costNote.trim()) ? '<p class="ff-costnote" lang="en">' + esc(o.costNote) + '</p>' : '') + facts(o, opt.now) + '</div>' +
      '<div class="ff-acts"><a class="btn primary" data-out href="' + esc(safeUrl(o.url).url || '#') + '" target="_blank" rel="noopener noreferrer nofollow' + (o.sponsored || o.affiliate ? ' sponsored' : '') + '"><span>Go to</span> <span lang="en">' + esc(host) + '</span><span class="sr-only"> (opens a new tab)</span></a>' +
      '<div class="ff-small"><button type="button" data-save aria-pressed="' + !!opt.saved + '">' + (opt.saved ? 'Saved' : 'Save') + '</button><button type="button" data-share>Share</button><button type="button" data-report>Report an issue</button></div></div></article>';
  }
  const ICONS = {
    samples: 'M7 3h10M8 3v5l-3 5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6l-3-5V3M5 14h14', 'baby-family': 'M9 3h6v3H9zM8 6h8l1 4v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9zM7 13h4M7 16h4',
    food: 'M3 11h18a9 9 0 0 1-18 0ZM8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4', 'personal-care': 'M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11Z',
    household: 'M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6', education: 'M2 9l10-5 10 5-10 5ZM6 11v5c3 3 9 3 12 0v-5M22 9v6', software: 'M3 5h18v11H3zM8 20h8M12 16v4',
    books: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14', events: 'M4 6h16v15H4zM4 11h16M8 3v5M16 3v5', giveaways: 'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C8 9 7 3 10 4c2 1 2 5 2 5s0-4 2-5c3-1 2 5-2 5Z',
    'local-business': 'M4 10v11h16V10M2 10l3-6h14l3 6ZM9 21v-6h6v6', 'community-assistance': 'M3 13l5-2 4 3h4a1.5 1.5 0 0 1 0 3h-4M3 20l5-1 5 2 8-5-1-2-4 2M12 10V4M9 7h6'
  };
  const icon = c => '<svg class="ff-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + (ICONS[c] || ICONS.samples) + '"/></svg>';

  return { CATEGORIES, CLASSES, STATES, COLUMNS, RECHECK_DAYS, esc, isDate, today, fmtDate, safeUrl, hostOf, canonicalUrl, classify, isFree, kindOf, costLine, lifecycle, validate, screen, duplicates, zipInfo, areaText, filter, sort, parseCSV, fromCSV, toCSV, card, facts, icon };
});
