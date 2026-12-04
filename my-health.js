/* Habesha Health & Wellness Center (My Health): page logic. Runs in the browser only.
 * Storage: this preview keeps entries in this browser (localStorage), and only after the person agrees.
 *   Everything read from storage or from a backup file passes through sanitize() before it is used.
 * There is no sign-in or account sync. Only the database design for it exists (supabase/health-phase1.sql,
 * tested against a local database but not applied); the page code for it will be written after the owner
 * approves it following privacy, security and legal review.
 * Network: the only outside request is the optional Open Food Facts lookup, which sends a barcode number.
 * Text from people, storage, backups or Open Food Facts is escaped with esc() before it reaches innerHTML.
 */
(function () {
  'use strict';
  const H = window.HHHealth, FOODS = window.HH_HEALTH_FOODS.foods, C = window.HH_HEALTH_CONTENT, R = H.round;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // A dish's serving label, with its weight added unless the label already gives one ("1 cup (about 260 g)").
  const servingText = d => /\d\s*g\b/.test(d.servingLabel) ? d.servingLabel : d.servingLabel + ' (about ' + Math.round(d.servingGrams) + ' g)';
  const mapBy = (arr, key) => { const m = Object.create(null); arr.forEach(x => { m[x[key]] = x; }); return m; };
  const DISHES = H.buildDishes(window.HH_HEALTH_DISHES, FOODS);
  const foodByKey = mapBy(FOODS, 'key'), dishById = mapBy(DISHES, 'id'), srcDish = mapBy(window.HH_HEALTH_DISHES, 'id');
  const view = document.getElementById('mhView'), statusEl = document.getElementById('mhStatus');
  const KEY = 'hh_health_v1', POLICY = '2026-12-03';

  // ---------------------------------------------------------------- options and labels
  const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'beverage'], SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
  const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', beverage: 'Drinks' };
  const GOALS = [['healthy', 'Keep a healthy lifestyle'], ['maintain', 'Maintain my weight'], ['gradualLoss', 'Gradual weight management (slow, safe loss)'], ['quality', 'Improve nutritional quality'], ['active', 'Be more physically active'], ['sleep', 'Sleep better'], ['fiber', 'Eat more fiber'], ['lessSugar', 'Eat less added sugar'], ['lessSodium', 'Eat less sodium (salt)'], ['hydration', 'Drink enough water'], ['vegetarian', 'Balanced vegetarian eating'], ['fasting', 'Follow a traditional Ethiopian fasting diet']];
  const PATTERN_OPTS = [['balanced', 'Balanced'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['fasting', 'Ethiopian fasting (no animal products)'], ['mediterranean', 'Mediterranean-style (no red meat, little butter)'], ['highFiber', 'High-fiber (5 g or more per serving)'], ['lowerSodium', 'Lower-sodium (600 mg or less per serving)'], ['lactoseFree', 'Lactose-free'], ['glutenFree', 'Gluten-free'], ['budget', 'Budget-friendly']];
  const CONSIDERATIONS = [['pregnant', 'I am pregnant'], ['breastfeeding', 'I am breastfeeding'], ['eatingDisorder', 'I have or had an eating disorder'], ['kidney', 'I have kidney disease'], ['diabetesMeds', 'I take insulin or other diabetes medicines'], ['fluidRestriction', 'A clinician limited how much I drink']];
  const INTOLERANCES = [['milk', 'Lactose (dairy)'], ['gluten', 'Gluten'], ['wheat', 'Wheat']];
  const ACTIVITIES = [['walkingModerate', 'Walking'], ['walkingBrisk', 'Brisk walking'], ['running', 'Running'], ['cyclingLeisure', 'Cycling'], ['strength', 'Strength training'], ['stretching', 'Stretching'], ['dancing', 'Dancing'], ['soccer', 'Soccer'], ['basketball', 'Basketball'], ['housework', 'Active housework'], ['gardening', 'Gardening']];
  const ACT_LABEL = Object.fromEntries(ACTIVITIES);
  const ALLERGEN_OPTS = H.MAJOR_ALLERGENS.concat(['gluten']);
  const UNITS = { kcal: 'kcal', protein: 'g', carbs: 'g', fiber: 'g', sugars: 'g', addedSugars: 'g', fat: 'g', satFat: 'g', transFat: 'g', monoFat: 'g', polyFat: 'g', cholesterol: 'mg', sodium: 'mg', potassium: 'mg', calcium: 'mg', iron: 'mg', magnesium: 'mg', zinc: 'mg', phosphorus: 'mg', vitA: 'mcg RAE', vitC: 'mg', vitD: 'mcg', vitE: 'mg', vitK: 'mcg', thiamin: 'mg', riboflavin: 'mg', niacin: 'mg', vitB6: 'mg', folate: 'mcg DFE', vitB12: 'mcg', water: 'g', caffeine: 'mg' };
  const LABEL = { kcal: 'Calories', protein: 'Protein', carbs: 'Total carbohydrate', fiber: 'Dietary fiber', sugars: 'Total sugars', addedSugars: 'Added sugars', fat: 'Total fat', satFat: 'Saturated fat', transFat: 'Trans fat', monoFat: 'Monounsaturated fat', polyFat: 'Polyunsaturated fat', cholesterol: 'Cholesterol', sodium: 'Sodium', potassium: 'Potassium', calcium: 'Calcium', iron: 'Iron', magnesium: 'Magnesium', zinc: 'Zinc', phosphorus: 'Phosphorus', vitA: 'Vitamin A', vitC: 'Vitamin C', vitD: 'Vitamin D', vitE: 'Vitamin E', vitK: 'Vitamin K', thiamin: 'Thiamin (B1)', riboflavin: 'Riboflavin (B2)', niacin: 'Niacin (B3)', vitB6: 'Vitamin B6', folate: 'Folate', vitB12: 'Vitamin B12', water: 'Water', caffeine: 'Caffeine' };
  const QUALITY = { reference: 'USDA reference data', 'survey-recipe': 'USDA survey recipe estimate', proxy: 'USDA stand-in for a traditional ingredient', 'estimate-medium': 'Estimate from an illustrative recipe (medium confidence)', 'estimate-low': 'Estimate from an illustrative recipe (low confidence)', 'user-entered': 'Entered by you', label: 'Open Food Facts community data (check the package)' };

  // ---------------------------------------------------------------- state, cleaned on every load
  const blank = () => ({ v: 1, consent: null, profile: { units: 'imperial', birthYear: null, had18: false, sex: 'unspecified', heightCm: null, weightKg: null, activity: 'sedentary', goals: [], patterns: ['balanced'], allergens: [], otherAllergies: [], intolerances: [], considerations: {}, trackCalories: true, trackWeight: true },
    diary: {}, water: {}, activity: [], sleep: {}, mood: {}, gratitude: {}, weights: [], custom: [], customDishes: [], favorites: [], recent: [], reminders: [], plan: null, ui: { period: 'day', textSize: 'normal', theme: 'system' } });
  const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
  const fin = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const oneOf = (v, list, d) => list.includes(v) ? v : d;
  const keysOf = pairs => pairs.map(x => x[0]);
  // Clean each item of an array with fn, drop rejects, and cap the length. Repeated strings (such as a goal
  // listed twice) are dropped; repeated objects are kept, because two identical log entries are both real.
  const list = (v, fn, max) => { if (!Array.isArray(v)) return []; const out = []; for (const x of v.slice(0, max)) { let c = null; try { c = fn(x); } catch (e) { c = null; } if (c === null || c === undefined || c === false || c === '') continue; if (typeof c !== 'object' && out.includes(c)) continue; out.push(c); } return out; };
  const byDate = (o, fn) => { const out = {}; if (isObj(o)) for (const k of Object.keys(o)) if (DATE.test(k)) { const v = fn(o[k]); if (v !== null && v !== undefined) out[k] = v; } return out; };
  const nutrients = n => Object.fromEntries(H.NUTRIENT_KEYS.map(k => [k, isObj(n) ? fin(n[k]) : null]));
  const allergenList = v => list(v, a => ALLERGEN_OPTS.includes(a) ? a : null, 20);
  const itemRef = r => isObj(r) && ['food', 'dish', 'custom'].includes(r.kind) && typeof r.ref === 'string' ? { kind: r.kind, ref: r.ref.slice(0, 60) } : null;
  const safeId = (v, p) => typeof v === 'string' && /^[a-z0-9]{1,40}$/i.test(v) ? v : p + Math.random().toString(36).slice(2, 10);

  function cleanProfile(p) {
    if (!isObj(p)) return blank().profile;
    const y = new Date().getFullYear(), cons = Object.fromEntries(keysOf(CONSIDERATIONS).filter(k => isObj(p.considerations) && p.considerations[k] === true).map(k => [k, true]));
    const pats = list(p.patterns, x => keysOf(PATTERN_OPTS).includes(x) ? x : null, 20);
    return { units: oneOf(p.units, ['imperial', 'metric'], 'imperial'),
      birthYear: Number.isInteger(p.birthYear) && p.birthYear >= 1900 && p.birthYear <= y ? p.birthYear : null, had18: p.had18 === true,
      sex: oneOf(p.sex, ['female', 'male', 'unspecified'], 'unspecified'),
      heightCm: fin(p.heightCm) !== null && p.heightCm > 0 && p.heightCm < 300 ? p.heightCm : null,
      weightKg: fin(p.weightKg) !== null && p.weightKg > 0 && p.weightKg < 500 ? p.weightKg : null,
      activity: oneOf(p.activity, Object.keys(H.ACTIVITY), 'sedentary'),
      goals: list(p.goals, g => keysOf(GOALS).includes(g) ? g : null, 20), patterns: pats.length ? pats : ['balanced'],
      allergens: allergenList(p.allergens), otherAllergies: list(p.otherAllergies, a => str(a, 60).trim() || null, 10),
      intolerances: list(p.intolerances, a => keysOf(INTOLERANCES).includes(a) ? a : null, 5), considerations: cons,
      // Calorie and weight features stay off for anyone who tells us about an eating disorder.
      trackCalories: p.trackCalories !== false && !cons.eatingDisorder, trackWeight: p.trackWeight !== false && !cons.eatingDisorder };
  }
  const cleanEntry = e => isObj(e) ? { meal: oneOf(e.meal, MEALS, 'snack'), kind: oneOf(e.kind, ['food', 'dish', 'custom'], 'custom'), ref: str(e.ref, 60), label: str(e.label, 120) || 'Food', grams: clamp(fin(e.grams) || 0, 0, 5000), nutrients: nutrients(e.nutrients), quality: oneOf(e.quality, Object.keys(QUALITY), 'user-entered') } : null;
  const cleanCustom = c => isObj(c) && str(c.name, 100).trim() ? { id: safeId(c.id, 'c'), name: str(c.name, 100).trim(), ingredientsText: str(c.ingredientsText, 3000), per100g: nutrients(c.per100g),
    allergens: allergenList(c.allergens), mayContain: allergenList(c.mayContain), allergensKnown: c.allergensKnown === true, source: c.source === 'off' ? 'off' : 'user',
    portions: list(c.portions, x => isObj(x) && fin(x.grams) > 0 && x.grams <= 5000 ? { label: str(x.label, 60) || 'Portion', grams: x.grams } : null, 6) } : null;
  const cleanRecipe = c => isObj(c) && str(c.name, 80).trim() ? { id: safeId(c.id, 'r'), name: str(c.name, 80).trim(), per100g: nutrients(c.per100g), servingGrams: clamp(fin(c.servingGrams) || 100, 1, 5000), allergens: allergenList(c.allergens) } : null;
  function cleanPlan(p) {
    if (!isObj(p) || !DATE.test(p.start) || !Array.isArray(p.days) || !p.days.length) return null;
    const days = p.days.slice(0, 30).map((d, i) => {
      const meals = {}; let kcal = 0;
      for (const s of SLOTS) {
        const m = isObj(d) && isObj(d.meals) ? d.meals[s] : null, dish = isObj(m) && typeof m.id === 'string' ? dishById[m.id] : null;
        if (!dish) { meals[s] = null; continue; }
        const servings = clamp(fin(m.servings) || 1, 0.5, 2), k = dish.kcalPerServing ? R(dish.kcalPerServing * servings) : null; kcal += k || 0;
        meals[s] = { id: dish.id, name: dish.name, servings, kcal: k };
      }
      return { day: i + 1, meals, kcal: R(kcal) };
    });
    return { ok: true, start: p.start, days, warnings: list(p.warnings, w => str(w, 400) || null, 10), excluded: list(p.excluded, x => isObj(x) && typeof x.id === 'string' ? { id: x.id.slice(0, 40), reason: str(x.reason, 80) } : null, 200) };
  }
  function sanitize(s) {
    if (!isObj(s) || s.v !== 1) return null;
    const b = blank(), u = isObj(s.ui) ? s.ui : {};
    b.profile = cleanProfile(s.profile);
    b.diary = byDate(s.diary, l => { const x = list(l, cleanEntry, 200); return x.length ? x : null; });
    b.water = byDate(s.water, v => fin(v) === null ? null : clamp(v, 0, 20000));
    b.activity = list(s.activity, a => isObj(a) && DATE.test(a.date) && has(H.MET, a.type) ? { date: a.date, type: a.type, label: ACT_LABEL[a.type], minutes: fin(a.minutes) !== null ? clamp(a.minutes, 0, 1440) : null, steps: fin(a.steps) !== null ? clamp(Math.round(a.steps), 0, 200000) : null } : null, 5000);
    b.sleep = byDate(s.sleep, v => isObj(v) && TIME.test(v.bed) && TIME.test(v.wake) ? { bed: v.bed, wake: v.wake, quality: [1, 2, 3, 4, 5].includes(v.quality) ? v.quality : null } : null);
    b.mood = byDate(s.mood, v => isObj(v) && [1, 2, 3, 4, 5].includes(v.score) ? { score: v.score, note: str(v.note, 500) } : null);
    b.gratitude = byDate(s.gratitude, v => typeof v === 'string' && v.trim() ? v.slice(0, 600) : null);
    b.weights = list(s.weights, w => isObj(w) && DATE.test(w.date) && fin(w.kg) !== null && w.kg >= 30 && w.kg <= 300 ? { date: w.date, kg: w.kg } : null, 2000).sort((x, y) => x.date.localeCompare(y.date));
    b.custom = list(s.custom, cleanCustom, 500); b.customDishes = list(s.customDishes, cleanRecipe, 200);
    b.favorites = list(s.favorites, itemRef, 50); b.recent = list(s.recent, itemRef, 12);
    b.reminders = list(s.reminders, r => isObj(r) && TIME.test(r.time) ? { time: r.time, text: str(r.text, 80) || 'Reminder' } : null, 20);
    b.plan = cleanPlan(s.plan);
    b.ui = { period: oneOf(u.period, ['day', 'week', 'month', 'year'], 'day'), textSize: oneOf(u.textSize, ['normal', 'large'], 'normal'), theme: oneOf(u.theme, ['system', 'light', 'dark'], 'system') };
    if (s.consent === 'device') { b.consent = 'device'; b.consentAt = str(s.consentAt, 40); b.policy = str(s.policy, 10); }
    return b;
  }
  let state = blank();
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = sanitize(JSON.parse(raw)); if (s && s.consent === 'device') state = s; } } catch (e) { /* storage blocked or damaged: start fresh for this visit */ }

  // ---------------------------------------------------------------- consent and saving
  const consentDlg = document.getElementById('mhConsent'), confirmDlg = document.getElementById('mhConfirm');
  const openDlg = d => { if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', ''); };
  const closeDlg = d => { if (typeof d.close === 'function') { if (d.open) d.close(); } else d.removeAttribute('open'); };
  let pendingMsg = null, sayTimer = null, hideTimer = null;
  // Status messages are announced by screen readers (role=status) and shown near the bottom of the
  // screen; they clear themselves so they do not cover the page. Reminders stay up for a minute.
  function say(t, ms) {
    clearTimeout(sayTimer); clearTimeout(hideTimer); statusEl.textContent = '';
    sayTimer = setTimeout(() => { statusEl.textContent = t; hideTimer = setTimeout(() => { statusEl.textContent = ''; }, ms || 8000); }, 40);
  }
  function persist() { if (state.consent !== 'device') return true; try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; } }
  // In "don't save" mode every message says so, so "Profile updated." never reads as stored.
  const VISIT_ONLY = ' (This visit only: nothing is stored on this device.)';
  function save(msg) {
    if (state.consent === null) { pendingMsg = msg || null; openDlg(consentDlg); return; }
    if (!persist()) { say('Could not save in this browser (storage is full or turned off). Your entries stay until you close this page.'); return; }
    if (msg) say(state.consent === 'session' ? msg + VISIT_ONLY : msg);
  }
  function decide(device) {
    state.consent = device ? 'device' : 'session';
    if (device) { state.consentAt = new Date().toISOString(); state.policy = POLICY; } else { try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ } }
    closeDlg(consentDlg); const m = pendingMsg; pendingMsg = null;
    if (m) save(m); else if (device) save('Saved on this device.'); else say('Okay. Nothing will be saved on this device.');
    updateBadge(); if (route().r === 'data') render();
    if (!document.activeElement || document.activeElement === document.body) { const t = document.getElementById('mhSearch') || view.querySelector('h2'); if (t) { if (t.tagName === 'H2') t.setAttribute('tabindex', '-1'); t.focus(); } }
  }
  document.getElementById('mhConsentYes').addEventListener('click', () => decide(true));
  document.getElementById('mhConsentNo').addEventListener('click', () => decide(false));
  consentDlg.addEventListener('cancel', e => { e.preventDefault(); decide(false); });
  function updateBadge() {
    document.getElementById('mhStageBadge').textContent = 'Preview version for testing. ' + (state.consent === 'device' ? 'Your entries are saved in this browser on this device only.' : state.consent === 'session' ? 'Your entries are not being saved; they last until you close this page.' : 'Nothing is saved unless you agree.');
  }

  // ---------------------------------------------------------------- helpers
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const nf = (v, d) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d || 0 });
  const localISO = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const todayISO = () => localISO(new Date());
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d); };
  const niceDate = iso => DATE.test(iso || '') ? new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  const shortDay = iso => DATE.test(iso || '') ? new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }) : '';
  const metric = () => state.profile.units === 'metric';
  const age = () => { const p = state.profile; if (!p.birthYear) return null; const a = new Date().getFullYear() - p.birthYear; return a === 18 && !p.had18 ? 17 : a; };
  const profileForEngine = () => Object.assign({}, state.profile, { age: age() });
  const showKcal = () => state.profile.trackCalories && !state.profile.considerations.eatingDisorder;
  const goalKind = () => state.profile.goals.includes('gradualLoss') ? 'gradualLoss' : 'maintain';
  const NONE = '<span class="mh-unknown">None logged</span>';
  const fmt = (v, k) => (v === null || v === undefined || !Number.isFinite(v)) ? '<span class="mh-unknown">Not reported</span>' : esc(nf(v, Math.abs(v) < 10 ? 1 : 0) + ' ' + UNITS[k]);
  const water = ml => metric() ? nf(ml) + ' ml' : nf(H.units.mlToOz(ml)) + ' fl oz';
  const weight = kg => metric() ? nf(kg, 1) + ' kg' : nf(H.units.kgToLb(kg), 1) + ' lb';
  const allergyList = () => [...new Set(state.profile.allergens.concat(state.profile.intolerances))];
  const allergenText = l => l.length ? l.map(a => H.ALLERGEN_LABEL[a] || a).join(', ') : 'None of the major allergens in our ingredient data';
  // Screen a dish through its ingredients, so ingredient notes ("check the label") are shown too.
  const dishItems = d => { const items = [...new Set(d.flatIngredients.map(x => x.key))].map(k => foodByKey[k] || { name: 'An ingredient', allergens: null }); if (d.ingredientsComplete === false) items.push({ name: d.name + ' (some ingredients)', allergens: null }); return items; };
  const SCREEN_TITLE = { contains: 'Allergy warning', unknown: 'Allergen information incomplete', 'may-contain': 'Possible cross-contact', 'not-found': 'No listed allergen found' };
  const screenNotice = (scr, withNotes) => '<div class="mh-allergy mh-' + esc(scr.status) + '" role="status"><p><strong>' + esc(SCREEN_TITLE[scr.status]) + ':</strong> ' + esc(scr.message) + '</p>' + (withNotes && scr.notes.length ? '<ul>' + scr.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') + '</div>';
  function nutrientTable(n, keys, caption) {
    const ks = (keys || H.NUTRIENT_KEYS.filter(k => k !== 'water')).filter(k => k !== 'kcal' || showKcal());
    return '<div class="mh-scroll"><table class="mh-table"><caption>' + esc(caption) + '</caption><thead><tr><th scope="col">Nutrient</th><th scope="col">Amount</th></tr></thead><tbody>' +
      ks.map(k => '<tr><th scope="row">' + esc(LABEL[k]) + '</th><td>' + fmt(n[k], k) + '</td></tr>').join('') + '</tbody></table></div>';
  }
  const chk = (name, val, label, on) => '<label class="mh-check"><input type="checkbox" name="' + esc(name) + '" value="' + esc(val) + '"' + (on ? ' checked' : '') + '> <span>' + esc(label) + '</span></label>';
  const readAloud = id => 'speechSynthesis' in window ? '<button type="button" class="mh-btn small" data-act="speak" data-target="' + esc(id) + '">Read aloud</button>' : '';
  // The temporary link is removed right after the click; the file URL is released a moment later.
  function download(name, text, type) { const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = url; a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  // Print one section: copy it into #mhPrint (a direct child of <body>) and hide everything else while printing.
  function printOnly(id) {
    const el = document.getElementById(id); if (!el) return;
    const old = document.getElementById('mhPrint'); if (old) old.remove();
    const box = el.cloneNode(true); box.id = 'mhPrint'; box.setAttribute('lang', 'en');
    box.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    box.querySelectorAll('button, form, .mh-actions').forEach(x => x.remove());
    document.body.append(box); document.body.classList.add('mh-print-one');
    let timer = null;
    const done = () => { clearTimeout(timer); box.remove(); document.body.classList.remove('mh-print-one'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); timer = setTimeout(done, 60000); window.print();
  }

  // ---------------------------------------------------------------- foods, dishes and my foods as diary items
  function allItems() {
    return FOODS.map(f => ({ kind: 'food', ref: f.key, name: f.name, am: f.am, per100g: f.per100g, quality: f.confidence, portions: f.portions, note: f.note || (f.proxyFor ? 'Stand-in: ' + f.proxyFor : ''), screenItems: [f] }))
      .concat(DISHES.map(d => ({ kind: 'dish', ref: d.id, name: d.name, am: d.am || '', per100g: d.per100g, quality: d.confidence, portions: [{ label: '1 serving, ' + servingText(d), grams: R(d.servingGrams) }], screenItems: dishItems(d) })))
      .concat(state.custom.map(c => ({ kind: 'custom', ref: c.id, name: c.name + (c.source === 'off' ? ' (packaged)' : ' (my food)'), per100g: c.per100g, quality: c.source === 'off' ? 'label' : 'user-entered', portions: c.portions, screenItems: [{ name: c.name, allergens: c.allergensKnown ? c.allergens : null, mayContain: c.mayContain }] })))
      .concat(state.customDishes.map(c => ({ kind: 'custom', ref: c.id, name: c.name + ' (my recipe)', per100g: c.per100g, quality: 'user-entered', portions: [{ label: '1 serving', grams: R(c.servingGrams) }], screenItems: [{ name: c.name, allergens: c.allergens }] })));
  }
  const findItem = (kind, ref) => allItems().find(i => i.kind === kind && i.ref === ref);
  function searchItems(q) {
    q = q.trim().toLowerCase(); if (!q) return [];
    return allItems().filter(i => i.name.toLowerCase().includes(q) || (i.am && i.am.includes(q)) || i.ref.toLowerCase().includes(q)).slice(0, 25);
  }
  function dayTotals(date) { const entries = state.diary[date] || []; return Object.assign(H.sum(entries.map(e => e.nutrients)), { count: entries.length }); }
  const periodDays = period => { const t = todayISO(), n = { day: 1, week: 7, month: 30, year: 365 }[period] || 1; return Array.from({ length: n }, (_, i) => addDays(t, -i)); };

  // ---------------------------------------------------------------- views
  const VIEWS = {};

  VIEWS.today = () => {
    const p = state.profile, period = state.ui.period, days = periodDays(period);
    const logged = days.filter(d => (state.diary[d] || []).length), totals = logged.map(dayTotals);
    const avg = k => { const v = totals.map(t => t.total[k]).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const partial = k => totals.some(t => t.coverage[k].partial || t.coverage[k].unknown);
    const eg = H.energyGoal(profileForEngine(), goalKind()), T = H.targets(profileForEngine(), eg.available ? eg.target : null);
    const card = (title, value, sub, extra) => '<article class="mh-card"><h3>' + esc(title) + '</h3><p class="mh-big">' + value + '</p>' + (extra || '') + '<p class="mh-sub">' + sub + '</p></article>';
    const meter = (v, ref, label) => v === null || !ref ? '' : '<meter min="0" max="' + esc(R(ref * 1.5)) + '" value="' + esc(R(Math.min(v, ref * 1.5))) + '" aria-label="' + esc(label) + '">' + esc(R(v)) + '</meter>';
    let html = '<h2>Today</h2>';
    if (!p.birthYear && !Object.keys(state.diary).length) html += '<div class="mh-callout"><p><strong>Welcome.</strong> A short, optional profile lets My Health estimate your energy and nutrient needs. Skip any question you like. Your entries stay in this browser; nothing is sent to Habesha Hub.</p><p class="mh-actions"><a class="mh-btn primary" href="#profile">Set up my profile</a><a class="mh-btn" href="#diary">Just log food</a><a class="mh-btn" href="#traditional">Explore traditional foods</a></p></div>';
    html += '<div class="mh-seg" role="group" aria-label="Time period">' + ['day', 'week', 'month', 'year'].map(x => '<button type="button" class="mh-btn small" data-act="period" data-period="' + x + '" aria-pressed="' + (x === period) + '">' + { day: 'Day', week: 'Week', month: 'Month', year: 'Year' }[x] + '</button>').join('') + '</div>';
    html += '<p class="mh-sub">Showing ' + (period === 'day' ? 'today' : 'the average per logged day over the last ' + days.length + ' days') + '. ' + (logged.length ? plural(logged.length, 'day', 'days') + ' with food logged.' : 'No food logged in this period yet. <a href="#diary">Log a meal</a>.') + '</p><div class="mh-cards">';
    if (showKcal()) { const kc = avg('kcal'); html += card('Calories', kc === null ? NONE : esc(nf(kc)) + ' kcal', eg.available ? 'Estimated need: about ' + esc(nf(eg.target)) + ' kcal. An estimate, not a prescription.' : esc((eg.reasons || [])[0] || 'Complete your profile for an estimate.'), meter(kc, eg.available ? eg.target : null, 'Calories compared with estimated need')); }
    for (const [k, title] of [['protein', 'Protein'], ['carbs', 'Carbohydrate'], ['fat', 'Fat']]) {
      const v = avg(k), m = T.macros && T.macros[k];
      html += card(title, v === null ? NONE : esc(nf(v)) + ' g', (m ? 'Reference range ' + esc(nf(m.low)) + ' to ' + esc(nf(m.high)) + ' g (' + esc(m.basis) + ').' : k === 'protein' && T.protein.min ? 'Reference: at least ' + esc(T.protein.min) + ' g (' + esc(T.protein.basis) + ').' : 'Add your profile for a reference range.') + (partial(k) ? ' Some foods do not report this nutrient.' : ''));
    }
    const fib = avg('fiber'), na = avg('sodium'), su = avg('sugars'), as = avg('addedSugars');
    html += card('Fiber', fib === null ? NONE : esc(nf(fib)) + ' g', 'Reference: about ' + esc(nf(T.fiber.min)) + ' g a day (' + esc(T.fiber.basis) + ').' + (partial('fiber') ? ' Some foods do not report fiber, so the real amount may be higher.' : ''), meter(fib, T.fiber.min, 'Fiber compared with reference'));
    html += card('Sodium', na === null ? NONE : esc(nf(na)) + ' mg', 'Reference: reduce if above 2,300 mg a day.' + (partial('sodium') ? ' Some foods do not report sodium.' : ''), meter(na, 2300, 'Sodium compared with 2,300 mg'));
    html += card('Sugars', su === null ? NONE : esc(nf(su)) + ' g total', as === null ? 'Added sugar is unknown: most USDA reference foods do not separate it. Count the spoons of sugar in tea and coffee yourself.' : 'Added sugars logged: ' + esc(nf(as)) + ' g (only foods that report it).');
    // Day: today's running total. Longer periods: the average of the days with water logged, so a day with none
    // logged is not counted as 0 (the same rule as My progress).
    const wDays = days.filter(d => state.water[d] > 0), w = period === 'day' ? state.water[days[0]] || 0 : wDays.length ? wDays.reduce((a, d) => a + state.water[d], 0) / wDays.length : null;
    html += card('Water', w === null ? NONE : esc(water(w)), (period !== 'day' && wDays.length ? 'Average on the ' + plural(wDays.length, 'day', 'days') + ' you logged water. ' : '') + (T.water.disabled ? esc(T.water.reason) : 'Drinks reference: about ' + esc(water(T.water.beveragesMl)) + ' a day for adults; more in heat or with exercise.'), '<p><button type="button" class="mh-btn small" data-act="water" data-ml="240">+ 1 cup</button></p>');
    const wk = H.weeklyActivity(state.activity.filter(a => a.date >= addDays(todayISO(), -6)));
    html += card('Activity, last 7 days', esc(wk.moderateEquivalentMin) + ' min', 'WHO: 150 to 300 moderate minutes a week (vigorous minutes count double) and muscle strengthening on 2 or more days. Strength days: ' + esc(wk.strengthDays) + '.', meter(wk.moderateEquivalentMin, 150, 'Weekly activity minutes compared with 150'));
    const ls = state.sleep[addDays(todayISO(), -1)] || state.sleep[todayISO()];
    html += card('Sleep', ls ? esc(nf(H.sleepHours(ls.bed, ls.wake), 1)) + ' h' : NONE, 'Adults need 7 or more hours a night (CDC). <a href="#move">Log sleep</a>');
    if (p.trackWeight && state.weights.length) { const ws = state.weights.slice(-2); html += card('Weight', esc(weight(ws[ws.length - 1].kg)), ws.length > 1 ? 'Change since the previous entry: ' + esc(weight(ws[1].kg - ws[0].kg)) + '. Day-to-day changes are normal.' : 'Add more entries to see a trend.'); }
    html += '</div>';
    if (logged.length) {
      const gaps = ['potassium', 'calcium', 'iron', 'magnesium', 'vitD', 'vitC', 'vitA', 'folate', 'vitB12'].filter(k => T[k] && T[k].min && avg(k) !== null && avg(k) < T[k].min * 0.5);
      html += '<section class="mh-panel"><h3>Nutrients to look at</h3>' + (gaps.length ? '<ul>' + gaps.map(k => '<li>' + esc(LABEL[k]) + ': ' + fmt(avg(k), k) + ' logged; reference ' + esc(nf(T[k].min, 1) + ' ' + T[k].unit) + '</li>').join('') + '</ul>' : '<p>No large gaps in the nutrients we track, based on what you logged.</p>') + '<p class="mh-sub">Based only on logged foods. Foods you did not log and nutrients a food does not report make these totals lower than your real intake. This is not a medical finding.</p></section>';
    }
    const ins = H.insights(periodDays('week').filter(d => (state.diary[d] || []).length).map(dayTotals), T);
    html += '<section class="mh-panel"><h3>Patterns this week</h3><ul>' + ins.map(i => '<li>' + esc(i.text) + '</li>').join('') + '</ul></section>';
    if (state.plan) {
      const d = state.plan.days[Math.round((Date.parse(todayISO()) - Date.parse(state.plan.start)) / 864e5)];
      html += '<section class="mh-panel"><h3>Today in your meal plan</h3>' + (d ? '<ul>' + SLOTS.map(m => '<li><strong>' + esc(MEAL_LABEL[m].replace(/s$/, '')) + ':</strong> ' + (d.meals[m] ? '<a href="#traditional/' + esc(d.meals[m].id) + '">' + esc(d.meals[m].name) + '</a>' + (d.meals[m].servings !== 1 ? ' × ' + esc(d.meals[m].servings) : '') : 'Your choice') + '</li>').join('') + '</ul>' : '<p>Your saved plan does not cover today. <a href="#plan">Make a new plan</a>.</p>') + '</section>';
    }
    html += '<section class="mh-panel"><h3>My reminders</h3>' + (state.reminders.length ? '<ul>' + state.reminders.map((r, i) => '<li>' + esc(r.time) + ' · ' + esc(r.text) + ' <button type="button" class="mh-btn small" data-act="del-reminder" data-i="' + i + '" aria-label="Remove reminder ' + esc(r.text) + '">Remove</button></li>').join('') + '</ul>' : '<p>No reminders yet.</p>') +
      '<form data-form="reminder" class="mh-inline"><label>Time <input type="time" name="time" required></label><label>Reminder <input name="text" maxlength="80" required placeholder="Drink a glass of water"></label><button class="mh-btn">Add reminder</button></form><p class="mh-sub">Reminders appear on this page while it is open. Phone notifications need an app and are planned for later.</p></section>';
    return html;
  };

  // ---------------------------------------------------------------- my progress: 30-day comparison and 12-week charts
  // Built only from entries the page already keeps; mood and gratitude notes are never used here. A day, night or
  // week with nothing logged is unknown, not zero: averages count only what was logged, and an empty week has no
  // column. The charts (health-charts.js) are drawn by drawCharts() once the view knows how wide they can be.
  const HC = window.HHCharts, WEEKS = 12;
  let charts = {};
  const md = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const span = w => md(w.start) + ' to ' + md(w.end);
  const dayIndex = (from, iso) => Math.round((Date.parse(iso) - Date.parse(from)) / 864e5);
  const waterIn = ml => metric() ? ml : H.units.mlToOz(ml), weightIn = kg => metric() ? kg : H.units.kgToLb(kg);
  const amount = (v, d, unit) => esc(nf(v, d)) + ' ' + esc(unit);
  // A 30-day card. The change is worked out from the rounded values shown, so the numbers on the card add up.
  function pcard(title, now, then, d, unit, sub, thenNote) {
    const a = now === null ? null : R(now, d), b = then === null ? null : R(then, d), diff = a === null || b === null ? null : R(a - b, d);
    const change = diff === null ? '' : ' <strong>' + (diff === 0 ? 'About the same.' : (diff > 0 ? 'Up ' : 'Down ') + amount(Math.abs(diff), d, unit) + '.') + '</strong>';
    return '<article class="mh-card"><h3>' + esc(title) + '</h3><p class="mh-big">' + (a === null ? NONE : amount(a, d, unit)) + '</p>' + (sub ? '<p class="mh-sub">' + sub + '</p>' : '') +
      '<p>The 30 days before: ' + (b === null ? 'nothing logged.' : amount(b, d, unit) + (thenNote || '') + '.' + change) + '</p></article>';
  }
  // A chart section: summary, notes, the chart (an empty box until drawCharts fills it), its tooltip and its
  // numbers as a table. With nothing to draw, it shows `empty` instead.
  function chartSection(name, title, summary, notes, label, table, empty) {
    return '<section class="mh-panel"><h3>' + esc(title) + '</h3>' + (empty ? '<p>' + empty + '</p>' : '<p>' + summary + '</p>' + notes +
      '<div class="mh-plotwrap"><div class="mh-plot" data-chart="' + name + '" tabindex="0" role="group" aria-label="' + esc(label) + '"></div><div class="mh-tip" aria-hidden="true" hidden></div></div>' +
      '<details><summary>Show the numbers</summary>' + table + '</details>') + '</section>';
  }
  const tableHtml = (caption, heads, rows) => '<div class="mh-scroll"><table class="mh-table"><caption>' + esc(caption) + '</caption><thead><tr>' + heads.map(h => '<th scope="col">' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';

  VIEWS.progress = () => {
    charts = {};
    const p = state.profile, t = todayISO(), withWeight = p.trackWeight && !p.considerations.eatingDisorder, T = H.targets(profileForEngine(), null);
    const rec = { diary: state.diary, activity: state.activity, sleep: state.sleep, water: state.water, weights: withWeight ? state.weights : [] };
    const weeks = H.dayWindows(t, WEEKS, 7), wk = weeks.map(w => H.periodSummary(w, rec, [])), [before, now] = H.dayWindows(t, 2, 30).map(w => H.periodSummary(w, rec));
    const trend = withWeight ? H.weightTrend(state.weights, { start: weeks[0].start, end: t }) : null, pts = trend ? trend.points : [];
    const newest = WEEKS - 1, weekRows = cells => weeks.map((w, i) => '<tr><th scope="row">' + esc(span(w)) + '</th>' + cells(i) + '</tr>').reverse();
    let html = '<h2>My progress</h2><p class="mh-vh" id="mhChartLive" aria-live="polite"></p>';
    // The 12 weeks cover the two 30-day periods, so nothing in them means nothing to compare either.
    if (!wk.some(s => s.activity || s.sleep || s.water || s.food.days) && !pts.length) return html + '<div class="mh-callout"><p><strong>Nothing to show yet.</strong> Your progress appears here once you log activity, water, sleep' + (withWeight ? ', weight' : '') + ' or meals. Start whenever you like: averages count only what you log.</p><p class="mh-actions"><a class="mh-btn primary" href="#move">Log activity, water and sleep</a><a class="mh-btn" href="#diary">Log a meal</a></p></div>';
    html += '<p>How your entries changed over time. Averages count only the days' + (withWeight ? ', nights and weigh-ins' : ' and nights') + ' you logged, so anything not logged is never counted as zero. Activity adds up the minutes you logged.</p>';

    // Last 30 days against the 30 days before.
    const fd = now.food.days - before.food.days, foodSub = (k, name) => 'Average per day with food logged.' + (now.food.partial[k] || before.food.partial[k] ? ' Some foods do not report ' + name + ', so the real amount may be higher.' : '');
    html += '<p><strong>Last 30 days</strong> (' + esc(span(now)) + ') compared with <strong>the 30 days before</strong> (' + esc(span(before)) + ').</p><div class="mh-cards">' +
      '<article class="mh-card"><h3>Days with food logged</h3><p class="mh-big">' + esc(now.food.days) + ' of ' + esc(now.days) + ' days</p><p>The 30 days before: ' + esc(before.food.days) + ' of ' + esc(before.days) + ' days. <strong>' + (fd === 0 ? 'The same.' : esc(Math.abs(fd)) + (fd > 0 ? ' more ' : ' fewer ') + (Math.abs(fd) === 1 ? 'day' : 'days') + '.') + '</strong></p></article>';
    if (showKcal()) html += pcard('Calories', now.food.avg.kcal, before.food.avg.kcal, 0, 'kcal', foodSub('kcal', 'calories'));
    html += pcard('Fiber', now.food.avg.fiber, before.food.avg.fiber, 0, 'g', foodSub('fiber', 'fiber')) + pcard('Sodium', now.food.avg.sodium, before.food.avg.sodium, 0, 'mg', foodSub('sodium', 'sodium')) +
      pcard('Activity', now.activity ? now.activity.perWeek : null, before.activity ? before.activity.perWeek : null, 0, 'min a week', 'Moderate-equivalent minutes logged, per week.') +
      pcard('Sleep', now.sleep ? now.sleep.avgHours : null, before.sleep ? before.sleep.avgHours : null, 1, 'h', now.sleep ? 'A night on average (' + plural(now.sleep.nights, 'night', 'nights') + ' logged).' : '', before.sleep ? ', ' + plural(before.sleep.nights, 'night', 'nights') : '') +
      pcard('Water', now.water ? waterIn(now.water.avgMl) : null, before.water ? waterIn(before.water.avgMl) : null, 0, metric() ? 'ml' : 'fl oz', now.water ? 'A day on average (' + plural(now.water.days, 'day', 'days') + ' logged).' : '', before.water ? ', ' + plural(before.water.days, 'day', 'days') : '');
    if (withWeight) html += pcard('Weight', now.weight ? weightIn(now.weight.avgKg) : null, before.weight ? weightIn(before.weight.avgKg) : null, 1, metric() ? 'kg' : 'lb', now.weight ? 'Average of ' + plural(now.weight.count, 'weigh-in', 'weigh-ins') + '.' : '', before.weight ? ', ' + plural(before.weight.count, 'weigh-in', 'weigh-ins') : '');
    html += '</div>';

    // The last 12 weeks, one column for each 7 days ending today.
    const actV = wk.map(s => s.activity ? s.activity.minutes : null), slV = wk.map(s => s.sleep ? s.sleep.avgHours : null), waV = wk.map(s => s.water ? waterIn(s.water.avgMl) : null);
    const wu = metric() ? 'ml' : 'fl oz', wRef = T.water.disabled ? null : waterIn(T.water.beveragesMl), points = v => weeks.map((w, i) => ({ label: md(w.end), value: v[i] }));
    if ([actV, slV, waV].some(v => v.some(x => x !== null)) || pts.length) html += '<p><strong>The last 12 weeks</strong>, one column for each 7 days, ending today. A week with nothing logged has no column. Point at or tap a column or dot to read it, or tab to a chart and use the arrow keys.</p>';
    charts.activity = { n: WEEKS, tip: i => wk[i].activity ? [nf(actV[i]) + ' min', span(weeks[i]), plural(wk[i].activity.strengthDays, 'strength day', 'strength days')] : ['Nothing logged', span(weeks[i])],
      draw: (width, fontPx, height) => HC.columns({ width, height, fontPx, points: points(actV), ref: { value: 150, label: '150 min (WHO)' }, tick: v => nf(v), valueLabel: v => nf(v) + ' min' }) };
    const lastA = wk[newest].activity;
    html += chartSection('activity', 'Activity by week', 'Last 7 days: ' + (lastA ? esc(nf(lastA.minutes)) + (lastA.minutes === 1 ? ' minute' : ' minutes') : 'nothing logged') + '. 150 minutes or more in ' + actV.filter(v => v !== null && v >= 150).length + ' of the ' + WEEKS + ' weeks.',
      '<p class="mh-sub">Moderate-equivalent minutes: vigorous minutes count double, and strength training counts as strength days. The dashed line is 150 minutes, the low end of the 150 to 300 minutes a week that the WHO suggests for adults.</p>',
      'Activity by week, last 12 weeks. Use the arrow keys to read each week.',
      tableHtml('Activity by week, newest first', ['Week', 'Minutes', 'Strength days'], weekRows(i => wk[i].activity ? '<td>' + esc(nf(actV[i])) + '</td><td>' + esc(wk[i].activity.strengthDays) + '</td>' : '<td colspan="2">Nothing logged</td>')),
      actV.every(v => v === null) ? 'No activity logged in the last 12 weeks. <a href="#move">Log activity</a>.' : '');
    charts.sleep = { n: WEEKS, tip: i => wk[i].sleep ? [nf(slV[i], 1) + ' h a night', span(weeks[i]), plural(wk[i].sleep.nights, 'night', 'nights') + ' logged'] : ['Nothing logged', span(weeks[i])],
      draw: (width, fontPx, height) => HC.columns({ width, height, fontPx, points: points(slV), ref: { value: 7, label: '7 h (CDC)' }, tick: v => nf(v, 1) + ' h', valueLabel: v => nf(v, 1) + ' h' }) };
    const lastS = wk[newest].sleep;
    html += chartSection('sleep', 'Sleep by week', 'Last 7 days: ' + (lastS ? esc(nf(lastS.avgHours, 1)) + ' hours a night on average (' + plural(lastS.nights, 'night', 'nights') + ' logged)' : 'no sleep logged') + '.',
      '<p class="mh-sub">Average hours a night, counting only the nights you logged. The dashed line is 7 hours: adults need 7 or more hours a night (CDC).</p>',
      'Sleep by week, last 12 weeks. Use the arrow keys to read each week.',
      tableHtml('Sleep by week, newest first', ['Week', 'Hours a night', 'Nights logged'], weekRows(i => wk[i].sleep ? '<td>' + esc(nf(slV[i], 1)) + '</td><td>' + esc(wk[i].sleep.nights) + '</td>' : '<td colspan="2">Nothing logged</td>')),
      slV.every(v => v === null) ? 'No sleep logged in the last 12 weeks. <a href="#move">Log sleep</a>.' : '');
    charts.water = { n: WEEKS, tip: i => wk[i].water ? [nf(waV[i]) + ' ' + wu + ' a day', span(weeks[i]), plural(wk[i].water.days, 'day', 'days') + ' logged'] : ['Nothing logged', span(weeks[i])],
      draw: (width, fontPx, height) => HC.columns({ width, height, fontPx, points: points(waV), ref: wRef === null ? null : { value: wRef, label: 'Drinks: ' + nf(wRef) + ' ' + wu }, tick: v => nf(v), valueLabel: v => nf(v) + ' ' + wu }) };
    const lastW = wk[newest].water;
    html += chartSection('water', 'Water by week', 'Last 7 days: ' + (lastW ? esc(water(lastW.avgMl)) + ' a day on average (' + plural(lastW.days, 'day', 'days') + ' logged)' : 'no water logged') + '.',
      '<p class="mh-sub">Average a day, counting only the days you logged. ' + (T.water.disabled ? esc(T.water.reason) : 'The dashed line is a general reference for drinks: about ' + esc(water(T.water.beveragesMl)) + ' a day for adults; more in heat or with exercise. Needs vary; this is not a rule.') + '</p>',
      'Water by week, last 12 weeks. Use the arrow keys to read each week.',
      tableHtml('Water by week, newest first', ['Week', wu + ' a day', 'Days logged'], weekRows(i => wk[i].water ? '<td>' + esc(nf(waV[i])) + '</td><td>' + esc(wk[i].water.days) + '</td>' : '<td colspan="2">Nothing logged</td>')),
      waV.every(v => v === null) ? 'No water logged in the last 12 weeks. <a href="#move">Log water</a>.' : '');
    if (withWeight) {
      const start = weeks[0].start, last = WEEKS * 7 - 1, ch = trend && trend.changeKg !== null ? R(weightIn(Math.abs(trend.changeKg)), 1) : null;
      charts.weight = { n: pts.length, tip: i => [weight(pts[i].kg), niceDate(pts[i].date)],
        draw: (width, fontPx, height) => HC.line({ width, height, fontPx, points: pts.map(x => ({ x: dayIndex(start, x.date), value: weightIn(x.kg) })), xMax: last, xTicks: [0, 28, 56, last].map(d => ({ x: d, label: md(addDays(start, d)) })), minSpan: metric() ? 5 : 10, tick: v => nf(v), valueLabel: v => nf(v, 1) + ' ' + (metric() ? 'kg' : 'lb') }) };
      const summary = trend ? 'Latest: ' + esc(weight(trend.last.kg)) + ' on ' + esc(niceDate(trend.last.date)) + '. ' + (ch === null ? 'Log more weigh-ins to see the change over time.' : 'Since ' + esc(niceDate(trend.first.date)) + ': ' + (ch === 0 ? 'no change' : (trend.changeKg < 0 ? 'down ' : 'up ') + esc(weight(Math.abs(trend.changeKg)))) + '.') : '';
      // Loss faster than about 2 lb a week gets a calm note; the engine needs 3 or more weigh-ins over 2 weeks or more.
      const fast = trend && trend.fastLoss ? '<p class="mh-warn">Your weigh-ins show a loss of about ' + esc(weight(-trend.ratePerWeekKg)) + ' a week. That is faster than the 1 to 2 lb' + (metric() ? ' (about 0.5 to 0.9 kg)' : '') + ' a week that the <a href="https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html" target="_blank" rel="noopener noreferrer">CDC</a> describes as gradual, steady loss. Losing weight this fast can be hard on your body, so please talk with a doctor, especially if you are not trying to lose weight or you feel unwell.</p>' : '';
      html += chartSection('weight', 'Weight over 12 weeks', summary, fast + '<p class="mh-sub">Weight goes up and down from day to day with water, salt and meals, so look at the trend over weeks.' + (p.considerations.pregnant || p.considerations.breastfeeding ? ' Weight changes are expected during pregnancy and breastfeeding; your care team can tell you what is healthy for you.' : '') + '</p>',
        'Weight over the last 12 weeks: ' + plural(pts.length, 'weigh-in', 'weigh-ins') + '. Use the arrow keys to read each one.',
        tableHtml('Weigh-ins, newest first', ['Date', 'Weight'], pts.slice().reverse().map(x => '<tr><th scope="row">' + esc(niceDate(x.date)) + '</th><td>' + esc(weight(x.kg)) + '</td></tr>')),
        pts.length ? '' : 'No weigh-ins in the last 12 weeks. <a href="#move">Log your weight</a>.');
    }
    return html + '<p class="mh-sub">These charts are drawn in your browser from your own entries. Nothing is sent anywhere.</p>';
  };

  VIEWS.profile = () => {
    const p = state.profile, m = metric(), y = new Date().getFullYear(), cons = p.considerations;
    const ftin = p.heightCm ? H.units.cmToFtIn(p.heightCm) : { ft: '', in: '' };
    return '<h2>My profile</h2><p>Every question is optional. Answers are used only to estimate your needs and to screen foods for your allergies. Estimates are for adults 18 and older.</p>' +
      '<form data-form="profile" class="mh-form" novalidate>' +
      '<fieldset><legend>Units</legend><label class="mh-check"><input type="radio" name="units" value="imperial"' + (m ? '' : ' checked') + '> <span>Pounds, feet and inches</span></label><label class="mh-check"><input type="radio" name="units" value="metric"' + (m ? ' checked' : '') + '> <span>Kilograms and centimeters</span></label></fieldset>' +
      '<fieldset><legend>About you</legend>' +
      '<label>Year of birth <input name="birthYear" inputmode="numeric" maxlength="4" autocomplete="off" value="' + esc(p.birthYear || '') + '" aria-describedby="mhAgeHelp"></label><p id="mhAgeHelp" class="mh-sub">Personal estimates are for adults 18 and older.</p>' +
      '<label class="mh-check" id="mhHad18"' + (p.birthYear === y - 18 ? '' : ' hidden') + '><input type="checkbox" name="had18"' + (p.had18 ? ' checked' : '') + '> <span>I have already had my 18th birthday</span></label>' +
      '<label>Sex used in the energy equation <select name="sex"><option value="unspecified">Prefer not to say</option><option value="female"' + (p.sex === 'female' ? ' selected' : '') + '>Female</option><option value="male"' + (p.sex === 'male' ? ' selected' : '') + '>Male</option></select></label><p class="mh-sub">The equation has separate versions for female and male bodies. If you prefer not to say, we average them.</p>' +
      '<div data-units="imperial" class="mh-inline"' + (m ? ' hidden' : '') + '><label>Height (feet) <input name="ft" inputmode="numeric" maxlength="1" value="' + esc(ftin.ft) + '"></label><label>Inches <input name="inch" inputmode="decimal" maxlength="4" value="' + esc(ftin.in) + '"></label><label>Weight (pounds) <input name="lb" inputmode="decimal" maxlength="5" value="' + esc(p.weightKg ? R(H.units.kgToLb(p.weightKg), 1) : '') + '"></label></div>' +
      '<div data-units="metric" class="mh-inline"' + (m ? '' : ' hidden') + '><label>Height (cm) <input name="heightCm" inputmode="decimal" maxlength="5" value="' + esc(p.heightCm ? R(p.heightCm, 1) : '') + '"></label><label>Weight (kg) <input name="weightKg" inputmode="decimal" maxlength="5" value="' + esc(p.weightKg ? R(p.weightKg, 1) : '') + '"></label></div>' +
      '<label>Activity level <select name="activity">' + Object.entries(H.ACTIVITY).map(([k, a]) => '<option value="' + esc(k) + '"' + (p.activity === k ? ' selected' : '') + '>' + esc(a.label) + '</option>').join('') + '</select></label></fieldset>' +
      '<fieldset><legend>My goals</legend>' + GOALS.map(([v, l]) => chk('goals', v, l, p.goals.includes(v))).join('') + '</fieldset>' +
      '<fieldset><legend>How I like to eat</legend>' + PATTERN_OPTS.map(([v, l]) => chk('patterns', v, l, p.patterns.includes(v))).join('') + '</fieldset>' +
      '<fieldset><legend>Food allergies</legend><p class="mh-sub">An allergy is an immune reaction. We use this list to warn you and to keep foods out of meal plans. We never promise that a food is allergy-safe.</p>' + ALLERGEN_OPTS.map(a => chk('allergens', a, H.ALLERGEN_LABEL[a], p.allergens.includes(a))).join('') +
      '<label>Other allergies (separate with commas) <input name="otherAllergies" maxlength="200" value="' + esc(p.otherAllergies.join(', ')) + '"></label><p class="mh-sub">We cannot screen for other allergies automatically. We will remind you to check recipes yourself.</p></fieldset>' +
      '<fieldset><legend>Food intolerances</legend><p class="mh-sub">Trouble digesting a food, such as lactose intolerance. Not an immune reaction.</p>' + INTOLERANCES.map(([v, l]) => chk('intolerances', v, l, p.intolerances.includes(v))).join('') + '</fieldset>' +
      '<fieldset><legend>Health considerations (optional)</legend><p class="mh-sub">These change what the tool will suggest, for your safety. You can remove them at any time.</p>' + CONSIDERATIONS.map(([v, l]) => chk('considerations', v, l, cons[v])).join('') + '</fieldset>' +
      '<fieldset><legend>What to show</legend>' + chk('trackCalories', 'on', 'Show calories', p.trackCalories) + chk('trackWeight', 'on', 'Show weight features (BMI and weight log)', p.trackWeight) + '</fieldset>' +
      '<div class="mh-actions"><button class="mh-btn primary">Save my profile</button></div></form>' +
      '<section class="mh-panel" id="mhResults" aria-labelledby="mhResultsH">' + profileResults() + '</section>';
  };
  function profileResults() {
    const p = profileForEngine(); let h = '<h3 id="mhResultsH">Your estimates</h3>';
    if (!p.age) return h + '<p>Enter your year of birth, height and weight to see estimates.</p>';
    const v = H.validateProfile(p);
    if (!v.ok) return h + '<ul class="mh-warn">' + v.errors.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul>' + (p.age < 18 ? '<p><a href="#learn">Health topics for everyone</a></p>' : '');
    v.cautions.forEach(c => { h += '<p class="mh-warn">' + esc(c.text) + '</p>'; });
    const b = H.bmi(p.weightKg, p.heightCm);
    if (b && p.trackWeight) h += '<p><strong>BMI:</strong> ' + esc(b.value.toFixed(1)) + ' (' + esc(b.category) + ', CDC adult categories). BMI is a screening number; it does not measure body fat or health on its own. <a href="#learn/bmi">About BMI</a></p>';
    const eg = H.energyGoal(p, goalKind());
    if (eg.available && showKcal()) {
      h += '<p><strong>Resting energy (BMR):</strong> about ' + esc(nf(eg.bmr.value)) + ' kcal a day (' + esc(eg.bmr.equation) + ').</p><p><strong>Daily energy estimate:</strong> about ' + esc(nf(eg.tdee.value)) + ' kcal for your activity level (likely range ' + esc(nf(eg.tdee.low)) + ' to ' + esc(nf(eg.tdee.high)) + ').</p><p><strong>Suggested daily target:</strong> about ' + esc(nf(eg.target)) + ' kcal. ' + esc(eg.note) + '</p>' +
        '<details><summary>How this is calculated</summary><p>Resting energy uses the Mifflin-St Jeor equation (1990), which a 2005 systematic review found most often within 10% of measured resting energy among the common equations. Individual results can still be off by 10% or more, especially for older adults and people with obesity, and some groups were underrepresented in the studies. The activity multiplier is a rough guide. Notice how you feel and how your weight changes over weeks rather than following the number exactly. Weight-loss targets are never more than 500 kcal below maintenance and never below ' + esc(nf(eg.floor)) + ' kcal.</p></details>';
    } else if (!eg.available) h += '<p>' + esc((eg.reasons || []).join(' ')) + '</p>';
    const loss = H.energyGoal(p, 'gradualLoss');
    if (p.trackWeight && loss.available) h += '<form data-form="goal" class="mh-inline"><label>Goal weight (' + (metric() ? 'kg' : 'lb') + ') <input name="goal" inputmode="decimal" maxlength="5" required></label><button class="mh-btn">How long would it take?</button></form><div id="mhGoalOut" aria-live="polite"></div>';
    const T = H.targets(p, eg.available ? eg.target : null);
    h += '<div class="mh-scroll"><table class="mh-table"><caption>Daily reference amounts for adults (National Academies Dietary Reference Intakes and Dietary Guidelines)</caption><thead><tr><th scope="col">Nutrient</th><th scope="col">Reference</th><th scope="col">Type</th></tr></thead><tbody>' +
      ['protein', 'fiber', 'sodium', 'addedSugars', 'satFat', 'potassium', 'calcium', 'iron', 'magnesium', 'vitD', 'vitC', 'folate', 'vitB12'].map(k => { const t = T[k]; const val = t.min ? 'At least ' + nf(t.min, 1) + ' ' + t.unit : t.max ? 'Less than ' + nf(t.max) + ' ' + t.unit : 'Needs a calorie estimate'; return '<tr><th scope="row">' + esc(LABEL[k]) + '</th><td>' + esc(val) + (t.basis ? '<br><span class="mh-sub">' + esc(t.basis) + '</span>' : '') + '</td><td>' + esc(t.kind) + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="mh-sub">RDA: Recommended Dietary Allowance. AI: Adequate Intake. CDRR: Chronic Disease Risk Reduction level. DGA: Dietary Guidelines for Americans. These are for healthy adults; a health condition can change them.</p>';
    return h;
  }

  VIEWS.diary = arg => {
    const date = DATE.test(arg || '') ? arg : todayISO(), entries = state.diary[date] || [], tot = dayTotals(date);
    let html = '<h2>Food diary</h2><div class="mh-inline"><label>Date <input type="date" data-act="diary-date" value="' + esc(date) + '" max="' + esc(addDays(todayISO(), 1)) + '"></label><button type="button" class="mh-btn small" data-act="copy-day" data-date="' + esc(date) + '">Copy the previous day\'s meals</button></div>';
    html += '<p class="mh-sub">' + (entries.length ? plural(entries.length, 'item', 'items') + '. ' + (showKcal() ? 'Calories: ' + fmt(tot.total.kcal, 'kcal') + '. ' : '') + 'Protein ' + fmt(tot.total.protein, 'protein') + ', fiber ' + fmt(tot.total.fiber, 'fiber') + ', sodium ' + fmt(tot.total.sodium, 'sodium') + '.' + (tot.coverage.fiber.partial || tot.coverage.sodium.partial ? ' Some foods do not report every nutrient, so totals may be low.' : '') : 'Nothing logged for this day yet.') + '</p>';
    for (const meal of MEALS) {
      const rows = entries.map((e, i) => [e, i]).filter(([e]) => e.meal === meal);
      html += '<section class="mh-meal"><h3>' + esc(MEAL_LABEL[meal]) + '</h3>' + (rows.length ? '<ul>' + rows.map(([e, i]) => '<li><span>' + esc(e.label) + ' · ' + esc(nf(e.grams)) + ' g' + (showKcal() ? ' · ' + fmt(e.nutrients.kcal, 'kcal') : '') + ' <span class="mh-tag">' + esc(QUALITY[e.quality]) + '</span></span> <button type="button" class="mh-btn small" data-act="del-entry" data-date="' + esc(date) + '" data-i="' + i + '" aria-label="Remove ' + esc(e.label) + '">Remove</button></li>').join('') + '</ul>' : '<p class="mh-sub">Nothing logged.</p>') + '</section>';
    }
    const chips = (title, refs) => { const items = refs.map(r => findItem(r.kind, r.ref)).filter(Boolean); return items.length ? '<p>' + title + ' ' + items.map(i => '<button type="button" class="mh-chip" data-act="pick" data-kind="' + esc(i.kind) + '" data-ref="' + esc(i.ref) + '">' + esc(i.name) + '</button>').join(' ') + '</p>' : ''; };
    html += '<section class="mh-panel"><h3>Add food</h3><form data-form="add-entry" data-date="' + esc(date) + '" class="mh-form">' +
      '<label>Meal <select name="meal">' + MEALS.map(m => '<option value="' + m + '">' + esc(MEAL_LABEL[m]) + '</option>').join('') + '</select></label>' +
      '<label for="mhSearch">Search foods and dishes (English or Amharic)</label><input id="mhSearch" data-act="search" type="search" autocomplete="off" placeholder="misir, injera, ምስር, banana" aria-describedby="mhSearchHelp" aria-controls="mhResultsList"><p id="mhSearchHelp" class="mh-sub">Choose a result, then set the amount.</p>' +
      chips('Favorites:', state.favorites) + chips('Recent:', state.recent.slice(0, 8)) +
      '<ul id="mhResultsList" class="mh-results" aria-label="Search results"></ul><div id="mhPick"></div></form></section>';
    html += '<section class="mh-panel"><h3>Packaged food barcode</h3><p>Type the number printed under the barcode. We look it up in Open Food Facts, a free community database. Only the barcode number is sent. You check the result against the package before saving it.</p><form data-form="barcode" class="mh-inline"><label>Barcode number <input name="code" inputmode="numeric" maxlength="14" required autocomplete="off"></label><button class="mh-btn">Look up</button></form><div id="mhBarcode" aria-live="polite"></div><p class="mh-sub">Camera scanning is not available in this version. Not found? Create your own food below from the label.</p></section>';
    html += '<section class="mh-panel"><h3>Create my own food</h3><p class="mh-sub">For a restaurant meal, a packaged food or a family recipe. Leave a nutrient blank if you do not know it; it will show as unknown, not zero.</p><form data-form="custom-food" class="mh-form"><label>Name <input name="name" maxlength="100" required></label><label>Ingredients (optional; helps allergy screening) <textarea name="ingredients" maxlength="1000" rows="2"></textarea></label><fieldset><legend>Nutrition per 100 g (from a label or recipe)</legend><div class="mh-grid4">' +
      ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugars', 'addedSugars', 'sodium'].map(k => '<label>' + esc(LABEL[k]) + ' (' + esc(UNITS[k]) + ') <input name="' + k + '" inputmode="decimal" maxlength="7"></label>').join('') + '</div></fieldset><fieldset><legend>Contains</legend>' +
      ALLERGEN_OPTS.map(a => chk('allergens', a, H.ALLERGEN_LABEL[a], false)).join('') + chk('unknownIngredients', 'on', 'I am not sure of all the ingredients', false) + '</fieldset><div class="mh-actions"><button class="mh-btn">Save my food</button></div></form></section>';
    return html;
  };
  function pickPanel(item) {
    const opts = (item.portions || []).map((x, i) => '<option value="p' + i + '">' + esc(x.label) + ' (' + esc(nf(x.grams)) + ' g)</option>').join('');
    const scr = allergyList().length ? H.screen(item.screenItems, allergyList()) : null;
    return '<div class="mh-pick"><h4>' + esc(item.name) + (item.am ? ' <span lang="am">' + esc(item.am) + '</span>' : '') + '</h4><p><span class="mh-tag">' + esc(QUALITY[item.quality]) + '</span></p>' + (item.note ? '<p class="mh-sub">' + esc(item.note) + '</p>' : '') + (scr ? screenNotice(scr, true) : '') +
      '<input type="hidden" name="kind" value="' + esc(item.kind) + '"><input type="hidden" name="ref" value="' + esc(item.ref) + '">' +
      '<div class="mh-inline"><label>Amount <input name="qty" inputmode="decimal" maxlength="6" value="1" required></label><label>Unit <select name="unit">' + opts + '<option value="g"' + (opts ? '' : ' selected') + '>grams</option><option value="oz">ounces (weight)</option></select></label></div>' +
      '<div class="mh-actions"><button class="mh-btn primary">Add to diary</button><button type="button" class="mh-btn small" data-act="fav" data-kind="' + esc(item.kind) + '" data-ref="' + esc(item.ref) + '">Add to favorites</button></div></div>';
  }

  VIEWS.foods = arg => {
    if (arg && foodByKey[arg]) return foodDetail(foodByKey[arg]);
    const groups = [...new Set(FOODS.map(f => f.group))].sort();
    return '<h2>Food search</h2><p>' + FOODS.length + ' foods from USDA FoodData Central, each linked to its USDA record. Values are per 100 g unless you choose a portion.</p>' +
      '<div class="mh-inline"><label>Search <input data-act="food-filter" type="search" autocomplete="off" placeholder="lentils, teff, collards"></label><label>Group <select data-act="food-group"><option value="">All groups</option>' + groups.map(g => '<option>' + esc(g) + '</option>').join('') + '</select></label></div><ul class="mh-list" id="mhFoodList">' + foodListItems(FOODS) + '</ul>';
  };
  const foodListItems = l => l.length ? l.map(f => '<li><a href="#foods/' + esc(f.key) + '">' + esc(f.name) + '</a>' + (f.am ? ' <span lang="am">' + esc(f.am) + '</span>' : '') + '<br><span class="mh-sub">' + (showKcal() ? fmt(f.per100g.kcal, 'kcal') + ' per 100 g · ' : '') + (f.allergens.length ? 'Contains ' + esc(allergenText(f.allergens)) : 'No major allergen in USDA data') + '</span></li>').join('') : '<li>No match. Try another word.</li>';
  function foodDetail(f) {
    return '<p><a href="#foods">← All foods</a></p><h2>' + esc(f.name) + (f.am ? ' <span lang="am">' + esc(f.am) + '</span>' : '') + '</h2>' +
      (f.note ? '<p class="mh-warn">' + esc(f.note) + '</p>' : '') + (f.proxyFor ? '<p class="mh-callout">Stand-in: ' + esc(f.proxyFor) + '</p>' : '') +
      '<p><strong>Allergens:</strong> ' + esc(allergenText(f.allergens)) + '. Ingredient data can be incomplete, and brands and recipes differ.</p>' +
      '<p><strong>Source:</strong> <a href="' + esc(f.source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(f.source.description) + '</a> (' + esc(f.source.dataset) + ', FDC ID ' + esc(f.source.fdcId) + ', published ' + esc(f.source.published) + '). Data quality: ' + esc(QUALITY[f.confidence]) + '. Retrieved for this site on 2026-12-03.</p>' +
      '<form data-form="portion" class="mh-inline"><input type="hidden" name="key" value="' + esc(f.key) + '"><label>Show nutrients for <select name="p"><option value="100">100 g</option>' + f.portions.map(x => '<option value="' + esc(x.grams) + '">' + esc(x.label) + ' (' + esc(nf(x.grams)) + ' g)</option>').join('') + '</select></label><button class="mh-btn small">Update</button></form>' +
      '<div id="mhFoodTable">' + nutrientTable(f.per100g, null, 'Nutrients in 100 g') + '</div><p class="mh-sub">"Not reported" means USDA has no value for this food. It is not zero.</p><p><a class="mh-btn" href="#diary">Log food in my diary</a></p>';
  }

  VIEWS.traditional = arg => {
    if (arg && dishById[arg]) return dishDetail(dishById[arg]);
    const trad = DISHES.filter(d => d.category !== 'Everyday'), cats = [...new Set(trad.map(d => d.category))];
    return '<h2>Traditional foods</h2><p>Ethiopian and Eritrean dishes with estimated nutrition, allergens, cultural notes and home-style recipes. No food here is "good" or "bad": how a dish is cooked and how much is served matter most.</p>' +
      '<p class="mh-callout">Nutrition for each dish is estimated from an illustrative home recipe and USDA ingredient data. Your family\'s recipe may differ. Use the <a href="#recipe">recipe calculator</a> to estimate your own.</p>' +
      cats.map(c => '<section><h3>' + esc(c) + '</h3><div class="mh-cards">' + trad.filter(d => d.category === c).map(d => '<article class="mh-card"><h4><a href="#traditional/' + esc(d.id) + '">' + esc(d.name) + '</a></h4>' + (d.am ? '<p lang="am">' + esc(d.am) + '</p>' : '') + '<p class="mh-sub">' + (showKcal() ? 'About ' + esc(nf(d.perServing.kcal)) + ' kcal, ' : '') + esc(nf(d.perServing.fiber, 1)) + ' g fiber per serving (' + esc(d.servingLabel) + ')</p><p class="mh-sub">' + (d.plant ? 'Plant-based. ' : '') + 'Allergens: ' + esc(allergenText(d.allergens)) + '</p></article>').join('') + '</div></section>').join('') +
      '<p class="mh-sub">Photos will be added once images with clear usage rights are available. Tigrinya names will be added after review by a fluent speaker. Amharic names are drafts awaiting review.</p>';
  };
  function dishDetail(d) {
    const keys = ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'fat', 'satFat', 'cholesterol', 'sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'zinc', 'vitA', 'vitC', 'vitK', 'folate'];
    const ingr = srcDish[d.id].ingredients.map(i => { const f = i.key ? foodByKey[i.key] : null, sub = i.dish ? dishById[i.dish] : null; return '<li>' + esc(nf(i.grams)) + ' g ' + esc(sub ? sub.name : f ? f.name : 'Unlisted ingredient') + (f && f.proxyFor ? ' <span class="mh-sub">(stand-in: ' + esc(f.proxyFor.split('.')[0]) + ')</span>' : '') + '</li>'; }).join('');
    const scr = allergyList().length ? H.screen(dishItems(d), allergyList()) : null;
    return '<p><a href="#traditional">← All traditional foods</a></p><article id="mhDish"><h2>' + esc(d.name) + '</h2>' + (d.am ? '<p lang="am" class="mh-am">' + esc(d.am) + '</p>' : '') + readAloud('mhDish') +
      (scr ? screenNotice(scr, true) : '') + (d.safety ? '<p class="mh-warn">' + esc(d.safety) + '</p>' : '') +
      '<p>' + esc(d.culture || '') + '</p><p><strong>Serving:</strong> ' + esc(servingText(d)) + '. <strong>Allergens:</strong> ' + esc(allergenText(d.allergens)) + '. <strong>Data:</strong> ' + esc(QUALITY[d.confidence]) + '.</p>' +
      nutrientTable(d.perServing, keys, 'Estimated nutrients per serving') +
      '<h3>Typical ingredients (whole recipe, ' + esc(d.servings) + ' servings)</h3><ul>' + ingr + '</ul><p class="mh-sub">Plus water. Assumptions: ' + esc((d.assumptions || []).join(' ')) + '</p>' +
      (d.steps ? '<h3>How it is made</h3><ol>' + d.steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' : '') +
      (d.variations ? '<h3>Variations</h3><p>' + esc(d.variations) + '</p>' : '') + (d.healthier ? '<h3>Lighter ways to prepare it</h3><p>' + esc(d.healthier) + '</p>' : '') +
      '</article><div class="mh-actions"><a class="mh-btn primary" href="#diary">Log food in my diary</a><button type="button" class="mh-btn" data-act="to-recipe" data-id="' + esc(d.id) + '">Open in recipe calculator</button></div>';
  }

  let recipeRows = null, pendingOff = null, lastRecipe = null;
  VIEWS.recipe = () => {
    if (!recipeRows) recipeRows = [{ key: 'lentils-red-raw', grams: 250 }, { key: 'onion', grams: 300 }, { key: 'canola-oil', grams: 60 }];
    const opts = sel => FOODS.map(f => '<option value="' + esc(f.key) + '"' + (f.key === sel ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('');
    return '<h2>Recipe calculator</h2><p>Enter your ingredients and amounts. We add up the USDA values for each ingredient and divide by the number of servings. Weigh ingredients if you can; cups and spoons vary.</p>' +
      '<form data-form="recipe" class="mh-form"><label>Recipe name <input name="name" maxlength="80" value="My recipe"></label><div class="mh-scroll"><table class="mh-table"><caption>Ingredients</caption><thead><tr><th scope="col">Ingredient</th><th scope="col">Grams</th><th scope="col"><span class="mh-vh">Remove</span></th></tr></thead><tbody>' +
      recipeRows.map((r, i) => '<tr><td><label class="mh-vh" for="ri' + i + '">Ingredient ' + (i + 1) + '</label><select id="ri' + i + '" name="key' + i + '">' + opts(r.key) + '</select></td><td><label class="mh-vh" for="rg' + i + '">Grams of ingredient ' + (i + 1) + '</label><input id="rg' + i + '" name="g' + i + '" inputmode="decimal" maxlength="6" value="' + esc(r.grams) + '" size="6"></td><td><button type="button" class="mh-btn small" data-act="rm-row" data-i="' + i + '" aria-label="Remove ingredient ' + (i + 1) + '">Remove</button></td></tr>').join('') +
      '</tbody></table></div><div class="mh-actions"><button type="button" class="mh-btn small" data-act="add-row">+ Add ingredient</button></div>' +
      '<div class="mh-inline"><label>Servings <input name="servings" inputmode="numeric" maxlength="3" value="4"></label><label>Cooked weight in grams (optional) <input name="yield" inputmode="decimal" maxlength="6"></label></div><div class="mh-actions"><button class="mh-btn primary">Calculate</button></div></form><div id="mhRecipeOut" aria-live="polite"></div>';
  };

  VIEWS.plan = () => {
    const p = state.profile, eg = H.energyGoal(profileForEngine(), goalKind());
    return '<h2>Meal planner</h2><p>Plans mix traditional Ethiopian and Eritrean dishes with everyday American meals. Foods that conflict with your allergies and intolerances are removed first.</p>' +
      (p.considerations.eatingDisorder ? '<p class="mh-warn">' + esc(H.SPECIAL.eatingDisorder) + '</p>' : '') +
      '<form data-form="plan" class="mh-form"><div class="mh-inline"><label>Length <select name="days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></label><label>Start date <input type="date" name="start" value="' + esc(todayISO()) + '"></label></div>' +
      '<fieldset><legend>Eating pattern</legend>' + PATTERN_OPTS.map(([v, l]) => chk('patterns', v, l, p.patterns.includes(v))).join('') + '</fieldset>' +
      '<p><strong>Allergies and intolerances used:</strong> ' + esc(allergyList().length ? allergyList().map(a => H.ALLERGEN_LABEL[a]).join(', ') : 'none entered') + '. <a href="#profile">Change</a></p>' +
      '<label class="mh-check"><input type="checkbox" name="useEnergy"' + (eg.available && showKcal() ? ' checked' : ' disabled') + '> <span>Size portions to my energy estimate' + (eg.available && showKcal() ? ' (about ' + esc(nf(eg.target)) + ' kcal)' : ' (needs a completed profile with calories shown)') + '</span></label>' +
      '<div class="mh-actions"><button class="mh-btn primary">Make my plan</button></div></form><div id="mhPlanOut">' + (state.plan ? planHtml(state.plan) : '') + '</div>';
  };
  function planHtml(plan) {
    let h = '<h3 tabindex="-1">Your plan from ' + esc(niceDate(plan.start)) + '</h3>' + (plan.warnings.length ? '<ul class="mh-warn">' + plan.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '');
    h += '<div class="mh-scroll"><table class="mh-table mh-plan"><caption>Meals by day</caption><thead><tr><th scope="col">Day</th>' + SLOTS.map(s => '<th scope="col">' + esc(MEAL_LABEL[s].replace(/s$/, '')) + '</th>').join('') + (showKcal() ? '<th scope="col">About</th>' : '') + '</tr></thead><tbody>' +
      plan.days.map((d, i) => '<tr><th scope="row">' + esc(niceDate(addDays(plan.start, i))) + '</th>' + SLOTS.map(m => '<td>' + (d.meals[m] ? '<a href="#traditional/' + esc(d.meals[m].id) + '">' + esc(d.meals[m].name) + '</a>' + (d.meals[m].servings !== 1 ? ' × ' + esc(d.meals[m].servings) : '') : 'Your choice') + '</td>').join('') + (showKcal() ? '<td>' + esc(nf(d.kcal)) + ' kcal</td>' : '') + '</tr>').join('') + '</tbody></table></div>';
    const g = H.groceryList({ days: plan.days }, dishById, foodByKey);
    h += '<h3>Grocery list</h3><p class="mh-sub">Approximate raw amounts for the whole plan, before cooking. Round up to package sizes.</p><ul class="mh-columns">' + g.map(x => '<li>' + esc(x.name) + ': ' + esc(x.grams >= 1000 ? nf(x.grams / 1000, 1) + ' kg' : nf(x.grams) + ' g') + (metric() ? '' : ' (' + esc(nf(x.grams / 453.6, 2)) + ' lb)') + '</li>').join('') + '</ul>';
    const cook = {}; plan.days.forEach(d => Object.values(d.meals).forEach(m => { if (m) cook[m.id] = (cook[m.id] || 0) + m.servings; }));
    h += '<h3>Meal prep schedule</h3><p>Cook these in batches, for example on the weekend and again midweek. Most wats keep 3 to 4 days in the refrigerator; freeze the rest.</p><ul>' + Object.entries(cook).sort((a, b) => b[1] - a[1]).map(([id, n]) => '<li>' + esc(dishById[id] ? dishById[id].name : id) + ': ' + esc(nf(n, 1)) + (n === 1 ? ' serving' : ' servings') + '</li>').join('') + '</ul>';
    h += '<h3>Swaps and budget ideas</h3><ul><li>Kibbeh (spiced butter): use vegetable oil for some or all of it, for less saturated fat and no milk.</li><li>Blended injera: 100% teff injera has more fiber and no wheat.</li><li>Fresh greens: frozen spinach or collards cost less and are just as nutritious.</li><li>Meat: lentils, split peas or chickpeas a few days a week; dry legumes cost much less.</li><li>Salt: lean on lemon, garlic, ginger and berbere for flavor.</li></ul>';
    h += '<div class="mh-actions"><button type="button" class="mh-btn" data-act="print-plan">Print plan and grocery list</button></div><p class="mh-sub">' + esc(plan.excluded.length === 1 ? '1 dish was' : plan.excluded.length + ' dishes were') + ' left out because of your allergies, intolerances or eating pattern. Plans are suggestions, not prescriptions.</p>';
    return h;
  }

  VIEWS.allergy = () => {
    const A = C.allergy;
    return '<h2>Allergy center</h2><div class="mh-emergency" role="note"><h3>Severe reaction? Call 911.</h3><ul>' + A.emergency.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></div>' +
      '<p><strong>Your list:</strong> ' + esc(allergyList().length ? allergyList().map(a => H.ALLERGEN_LABEL[a]).join(', ') : 'none entered') + (state.profile.otherAllergies.length ? '; also ' + esc(state.profile.otherAllergies.join(', ')) + ' (not screened automatically)' : '') + '. <a href="#profile">Update my allergies</a></p>' +
      '<section class="mh-panel"><h3>Check an ingredient list</h3><p>Paste or type the ingredients from a package or recipe. We look for words linked to ' + (allergyList().length ? 'your allergies' : 'the major allergens') + ', including some Amharic words.</p><form data-form="label-check" class="mh-form"><label>Ingredients <textarea name="text" rows="4" maxlength="3000"></textarea></label><div class="mh-actions"><button class="mh-btn">Check</button></div></form><div id="mhLabelOut" aria-live="polite"></div></section>' +
      '<section class="mh-panel"><h3>Check a dish</h3><form data-form="dish-check" class="mh-inline"><label>Dish <select name="id">' + DISHES.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join('') + '</select></label><button class="mh-btn">Check</button></form><div id="mhDishOut" aria-live="polite"></div></section>' +
      '<section class="mh-panel"><h3>Allergy, intolerance or preference?</h3><dl>' + A.types.map(t => '<dt>' + esc(t.title) + '</dt><dd>' + esc(t.text) + '</dd>').join('') + '</dl><p>' + esc(A.diagnosis) + '</p></section>' +
      '<section class="mh-panel"><h3>Reading packaged food labels</h3><ul><li>U.S. labels must name nine major food allergens: milk, eggs, fish, crustacean shellfish, tree nuts, peanuts, wheat, soybeans and sesame (sesame since January 1, 2023).</li><li>Look for the "Contains" statement and read the whole ingredient list.</li><li>"May contain" statements are voluntary. No statement does not mean no risk.</li><li>Imported spice blends and flours (berbere, shiro, mitmita, teff) may be mixed or packed with other ingredients. Ask the shop or the maker.</li><li>At restaurants, ask whether kibbeh (butter) is used, whether the injera contains wheat or barley, and whether pans or oil are shared.</li></ul></section>' +
      '<section class="mh-panel"><h3>Substitution ideas</h3><ul><li>Milk (kibbeh, ayib): cook with oil; spiced oil gives a similar flavor.</li><li>Wheat or gluten: 100% teff injera, rice or potatoes; check that the teff flour is not milled with wheat.</li><li>Egg (doro wat): serve it without eggs.</li><li>Peanuts (kolo): roasted barley or chickpeas from a peanut-free source.</li><li>Sesame: check bread, tahini and spice blends.</li></ul></section>' +
      '<p class="mh-sub">Sources: ' + A.sources.map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a>').join('; ') + '. ' + esc(C.review.status) + '.</p>';
  };

  VIEWS.move = () => {
    const t = todayISO(), wk = H.weeklyActivity(state.activity.filter(a => a.date >= addDays(t, -6)));
    const kg = state.profile.weightKg, T = H.targets(profileForEngine(), null), recent = state.activity.slice(-10).reverse();
    const nights = periodDays('week').filter(d => state.sleep[d]), sAvg = nights.length ? nights.reduce((a, d) => a + H.sleepHours(state.sleep[d].bed, state.sleep[d].wake), 0) / nights.length : null;
    return '<h2>Move, water &amp; sleep</h2>' +
      '<section class="mh-panel"><h3>Physical activity</h3><p>Last 7 days: <strong>' + esc(wk.moderateEquivalentMin) + '</strong> moderate-equivalent minutes (WHO suggests 150 to 300 a week) and <strong>' + esc(wk.strengthDays) + '</strong> ' + (wk.strengthDays === 1 ? 'strength day' : 'strength days') + ' (WHO suggests 2 or more).</p>' +
      '<form data-form="activity" class="mh-inline"><label>Date <input type="date" name="date" value="' + esc(t) + '" max="' + esc(t) + '"></label><label>Activity <select name="type">' + ACTIVITIES.map(([v, l]) => '<option value="' + v + '">' + esc(l) + '</option>').join('') + '</select></label><label>Minutes <input name="minutes" inputmode="numeric" maxlength="4"></label><label>Steps (optional) <input name="steps" inputmode="numeric" maxlength="6"></label><button class="mh-btn">Log activity</button></form>' +
      (recent.length ? '<ul>' + recent.map(a => '<li>' + esc(niceDate(a.date)) + ': ' + esc(a.label) + (a.minutes ? ', ' + esc(nf(a.minutes)) + ' min' : '') + (a.steps ? ', ' + esc(nf(a.steps)) + ' steps' : '') + (kg && a.minutes && showKcal() ? ' (about ' + esc(nf(H.kcalFromMet(H.MET[a.type], kg, a.minutes))) + ' kcal, a rough estimate)' : '') + '</li>').join('') + '</ul>' : '') +
      '<details><summary>Beginner routines</summary><h4>Walking, week 1</h4><p>Walk 10 minutes on 5 days, at a pace where you can talk but not sing. Add 5 minutes each week.</p><h4>15-minute home strength routine (2 days a week)</h4><ol><li>Sit-to-stand from a sturdy chair, 8 to 12 times.</li><li>Wall push-ups, 8 to 12 times.</li><li>Step-ups on the bottom stair, holding the rail, 8 times each leg.</li><li>Calf raises holding a counter, 12 times.</li><li>Repeat the circuit twice. Rest when you need to.</li></ol><h4>Gentle stretching</h4><p>Hold each stretch for 15 to 30 seconds without bouncing: calves, thighs, chest and shoulders.</p><p class="mh-warn">Stop and get medical help if you feel chest pain, severe shortness of breath or dizziness. If you have heart disease or joint problems, or are pregnant, ask your clinician which activities suit you.</p></details>' +
      '<p class="mh-sub">Phone and watch apps (Apple Health, Android Health Connect, Samsung Health, Fitbit) cannot share data with a website directly; that needs a native app and your permission. For now, enter activity by hand.</p></section>' +
      '<section class="mh-panel"><h3>Water</h3><p>Today: <strong>' + esc(water(state.water[t] || 0)) + '</strong>. ' + (T.water.disabled ? esc(T.water.reason) : 'Reference for drinks: about ' + esc(water(T.water.beveragesMl)) + ' a day for adults; more in heat or with exercise. Needs vary; this is not a rule.') + '</p><div class="mh-actions"><button type="button" class="mh-btn" data-act="water" data-ml="240">+ 1 cup (8 oz)</button><button type="button" class="mh-btn" data-act="water" data-ml="500">+ 1 bottle (16.9 oz)</button><button type="button" class="mh-btn small" data-act="water" data-ml="-240">− 1 cup</button></div>' +
      '<p class="mh-sub">Last 7 days: ' + periodDays('week').reverse().map(d => esc(shortDay(d)) + ' ' + (state.water[d] > 0 ? esc(water(state.water[d])) : 'not logged')).join(' · ') + '</p></section>' +
      '<section class="mh-panel"><h3>Sleep</h3><p>' + (sAvg !== null ? 'Average over the last 7 nights logged: <strong>' + esc(nf(sAvg, 1)) + ' hours</strong>. ' : '') + 'Adults need 7 or more hours a night (CDC).</p><form data-form="sleep" class="mh-inline"><label>Night of <input type="date" name="date" value="' + esc(addDays(t, -1)) + '" max="' + esc(t) + '"></label><label>Bedtime <input type="time" name="bed" required value="22:30"></label><label>Wake time <input type="time" name="wake" required value="06:30"></label><label>How rested? <select name="quality"><option value="">Skip</option><option value="1">1, very tired</option><option value="2">2</option><option value="3">3, okay</option><option value="4">4</option><option value="5">5, very rested</option></select></label><button class="mh-btn">Log sleep</button></form>' +
      '<details><summary>Sleep tips</summary><ul><li>Keep the same wake time every day.</li><li>Avoid caffeine, including late buna rounds, in the 6 hours before bed.</li><li>Keep the bedroom dark, quiet and cool, and phones out of bed.</li><li>Shift workers: blackout curtains and a regular sleep block help.</li></ul><p>Loud snoring, gasping at night or feeling tired all the time can be signs of a sleep disorder. Talk with a clinician.</p></details></section>' +
      (state.profile.trackWeight ? '<section class="mh-panel"><h3>Weight</h3><form data-form="weight" class="mh-inline"><label>Date <input type="date" name="date" value="' + esc(t) + '" max="' + esc(t) + '"></label><label>Weight (' + (metric() ? 'kg' : 'lb') + ') <input name="w" inputmode="decimal" maxlength="5" required></label><button class="mh-btn">Log weight</button></form>' + (state.weights.length ? '<ul>' + state.weights.slice(-8).reverse().map(x => '<li>' + esc(niceDate(x.date)) + ': ' + esc(weight(x.kg)) + '</li>').join('') + '</ul>' : '') + '<p class="mh-sub">Weight changes from day to day with water, salt and meals. Look at the trend over weeks.</p></section>' : '');
  };

  VIEWS.mind = () => {
    const t = todayISO(), mood = state.mood[t], low = Object.keys(state.mood).some(d => d >= addDays(t, -6) && state.mood[d].score === 1);
    return '<h2>Mind &amp; mood</h2>' + crisisHtml(low) +
      '<section class="mh-panel"><h3>Breathing exercise</h3><p>Box breathing: breathe in for 4 counts, hold for 4, breathe out for 4, hold for 4. Try 4 rounds.</p><div class="mh-breathe" id="mhBreathe" aria-hidden="true"></div><p id="mhBreatheCue" class="mh-big" aria-live="polite">Ready when you are</p><div class="mh-actions"><button type="button" class="mh-btn primary" data-act="breathe">Start</button><button type="button" class="mh-btn" data-act="breathe-stop">Stop</button></div></section>' +
      '<section class="mh-panel"><h3>Mood journal (optional)</h3><form data-form="mood" class="mh-form"><fieldset><legend>How are you feeling today?</legend>' + [[1, 'Very low'], [2, 'Low'], [3, 'Okay'], [4, 'Good'], [5, 'Very good']].map(([v, l]) => '<label class="mh-check"><input type="radio" name="score" value="' + v + '"' + (mood && mood.score === v ? ' checked' : '') + ' required> <span>' + l + '</span></label>').join('') + '</fieldset><label>Note (optional) <textarea name="note" rows="2" maxlength="500">' + esc(mood ? mood.note : '') + '</textarea></label><div class="mh-actions"><button class="mh-btn">Save</button></div></form>' +
      '<p class="mh-sub">Last 7 days: ' + periodDays('week').reverse().map(d => esc(shortDay(d)) + ' ' + (state.mood[d] ? esc(state.mood[d].score) + '/5' : 'none')).join(' · ') + '</p></section>' +
      '<section class="mh-panel"><h3>Gratitude</h3><form data-form="gratitude" class="mh-form"><label>Three good things today <textarea name="text" rows="3" maxlength="600">' + esc(state.gratitude[t] || '') + '</textarea></label><div class="mh-actions"><button class="mh-btn">Save</button></div></form></section>' +
      '<section class="mh-panel"><h3>Ways to manage stress</h3><ul><li>Move your body: even a short walk can ease tension.</li><li>Stay connected: call family, visit friends, join church or community events.</li><li>Protect your sleep and limit alcohol.</li><li>Set limits on work hours and news when you can. Rest is not laziness.</li><li>Talking with a counselor is a sign of strength. Community health centers offer low-cost mental health care.</li></ul><p class="mh-sub">This journal is for reflection only. It does not diagnose any condition, and mood notes are never included in reports.</p></section>';
  };
  function crisisHtml(strong) {
    return '<div class="' + (strong ? 'mh-emergency' : 'mh-panel') + '" role="note"><h3>' + (strong ? 'You noted a very low mood this week. You do not have to handle this alone.' : 'If you need to talk to someone now') + '</h3><ul>' + C.crisis.map(c => '<li><strong>' + esc(c.name) + ':</strong> ' + esc(c.text) + (c.url ? ' <a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Website</a>' : '') + '</li>').join('') + '</ul></div>';
  }

  VIEWS.learn = arg => {
    const a = C.articles.find(x => x.id === arg);
    if (a) return '<p><a href="#learn">← All topics</a></p><article id="mhArticle"><p class="mh-eyebrow">' + esc(a.topic) + '</p><h2>' + esc(a.title) + '</h2>' + readAloud('mhArticle') + '<p class="mh-lead">' + esc(a.summary) + '</p>' + a.body.map(x => '<p>' + esc(x) + '</p>').join('') +
      '<h3>What you can do</h3><ul>' + a.practical.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><h3>Limits of this information</h3><p>' + esc(a.limitations) + '</p></article>' +
      '<h3>Sources</h3><ul>' + a.sources.map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a></li>').join('') + '</ul><p class="mh-sub">Written ' + esc(C.review.written) + '. Review status: ' + esc(C.review.status) + '.</p>';
    return '<h2>Learn</h2><label>Search topics <input data-act="learn-filter" type="search" autocomplete="off"></label><ul class="mh-list" id="mhLearnList">' + learnItems(C.articles) + '</ul><p class="mh-sub">Each article lists its sources. ' + esc(C.review.status) + '. Spot an error? <a href="contact.html">Contact us</a>.</p>' +
      '<section class="mh-panel"><h3>Find care</h3><ul><li><a href="https://findahealthcenter.hrsa.gov/" target="_blank" rel="noopener noreferrer">Find a Health Center</a> (HRSA): community health centers charge based on income, with or without insurance.</li><li><a href="https://www.healthcare.gov/" target="_blank" rel="noopener noreferrer">HealthCare.gov</a>: health insurance options and help paying for them. Some states run their own marketplace, and HealthCare.gov sends you there.</li><li><a href="index.html?category=Healthcare#directory">Healthcare listings in the Habesha Hub directory</a>: community-submitted listings. Habesha Hub does not check licenses or endorse any provider. Searching the directory does not use your My Health entries.</li></ul></section>';
  };
  const learnItems = l => l.length ? l.map(a => '<li><a href="#learn/' + esc(a.id) + '">' + esc(a.title) + '</a><br><span class="mh-sub">' + esc(a.topic) + '. ' + esc(a.summary) + '</span></li>').join('') : '<li>No topic matches. Try another word.</li>';

  // Browsers give each website only a few megabytes of local storage (shared by every Habesha Hub page), so
  // show how much My Health uses and warn well before the limit. Sizes are approximate (characters stored).
  function storageNote() {
    let chars = 0; try { chars = (localStorage.getItem(KEY) || '').length; } catch (e) { return ''; }
    if (chars > 2500000) return '<p class="mh-warn">Storage space is getting full: this browser holds about ' + (chars / 1e6).toFixed(1) + ' MB of My Health data. Download a backup now. If saving stops working, new entries will last only until you close this page.</p>';
    return '<p class="mh-sub" id="mhStorageUse">This browser holds about ' + Math.max(1, Math.round(chars / 1000)) + ' KB of My Health data. Browsers allow only a few megabytes for each website, so download a backup now and then.</p>';
  }
  VIEWS.data = () => {
    const mode = state.consent === 'device' ? 'Saved in this browser on this device.' : state.consent === 'session' ? 'Not saved: entries last until you close this page.' : 'Nothing saved yet. We will ask before saving anything.';
    return '<h2>My data</h2><section class="mh-panel"><h3>Where your information is</h3><p><strong>' + esc(mode) + '</strong></p>' + (state.consent === 'device' ? storageNote() : '') + '<ul><li>It is not sent to Habesha Hub, not shared, not sold and not used for advertising. This page runs no analytics or ad trackers.</li><li>It does not sync between devices. There is no sign-in. Sync will only be added if the site owner approves it after privacy, security and legal reviews.</li><li>The only outside request is the optional barcode lookup, which sends the barcode number to Open Food Facts.</li><li>Anyone who uses this browser profile could see saved entries. Clearing your browser data removes them.</li></ul>' +
      '<div class="mh-actions">' + (state.consent === 'device' ? '<button type="button" class="mh-btn" data-act="stop-saving">Stop saving on this device</button>' : '<button type="button" class="mh-btn" data-act="start-saving">Save on this device</button>') + '</div></section>' +
      '<section class="mh-panel"><h3>Reports</h3><form data-form="report" class="mh-form"><label>Period <select name="period"><option value="day">Today</option><option value="week" selected>Last 7 days</option><option value="month">Last 30 days</option><option value="year">Last 365 days</option></select></label><fieldset><legend>Include</legend>' +
      [['nutrition', 'Nutrition summary'], ['diary', 'Food diary details'], ['activity', 'Activity'], ['water', 'Water'], ['sleep', 'Sleep'], ['weight', 'Weight'], ['plan', 'Meal plan and grocery list']].filter(([v]) => v !== 'weight' || state.profile.trackWeight).map(([v, l]) => chk('sections', v, l, ['nutrition', 'activity', 'water', 'sleep'].includes(v))).join('') + '</fieldset><p class="mh-sub">Mood and gratitude notes are never included in reports.</p><div class="mh-actions"><button class="mh-btn primary" name="how" value="show">Create report</button><button class="mh-btn" name="how" value="csv">Download food diary (CSV)</button></div></form><div id="mhReport"></div></section>' +
      '<section class="mh-panel"><h3>Backup and restore</h3><p>A backup file contains your personal health information. Keep it private.</p><div class="mh-actions"><button type="button" class="mh-btn" data-act="export">Download all my data (JSON)</button><button type="button" class="mh-btn" data-act="restore">Restore from a backup</button><input type="file" id="mhRestore" accept=".json,application/json" hidden></div></section>' +
      '<section class="mh-panel"><h3>Display</h3><form data-form="display" class="mh-inline"><label>Text size <select name="textSize"><option value="normal">Standard</option><option value="large"' + (state.ui.textSize === 'large' ? ' selected' : '') + '>Large</option></select></label><label>Theme <select name="theme"><option value="system">Match my device</option><option value="light"' + (state.ui.theme === 'light' ? ' selected' : '') + '>Light</option><option value="dark"' + (state.ui.theme === 'dark' ? ' selected' : '') + '>Dark</option></select></label><button class="mh-btn">Apply</button></form></section>' +
      '<section class="mh-panel"><h3>Delete everything</h3><p>Removes your profile, diary, plans and logs from this browser.</p><button type="button" class="mh-btn danger" data-act="delete-all">Delete all My Health data</button></section>' +
      '<section class="mh-panel"><h3>Not available yet</h3><p>These features are not turned on. We will add them only after privacy, security and clinical-safety reviews:</p><ul><li>Sign-in and sync across devices.</li><li>Personal health records, such as blood pressure, blood sugar or lab results.</li><li>An AI wellness assistant (opt-in only, and never with your data unless you agree).</li><li>Food photo estimates and nutrition-label photo reading. A photo cannot reliably show exact ingredients, allergens, portion sizes or nutrients, so any such estimate would need your confirmation before it is saved.</li><li>Voice logging, and connections to phone and watch health apps (these need a native app).</li><li>Amharic and Tigrinya versions of My Health, after review by qualified translators.</li></ul></section>';
  };

  // ---------------------------------------------------------------- routing and rendering
  // Keep keyboard focus clear of the sticky site header (WCAG 2.2, 2.4.11 Focus Not Obscured): scrolling that
  // follows focus leaves room for the header, whose height changes with screen width and text size.
  const siteHeader = document.querySelector('header.hh-header');
  const padForHeader = () => { if (siteHeader) document.documentElement.style.scrollPaddingTop = Math.ceil(siteHeader.getBoundingClientRect().height + 12) + 'px'; };
  if (siteHeader && 'ResizeObserver' in window) new ResizeObserver(padForHeader).observe(siteHeader);
  function applyDisplay() {
    padForHeader();
    document.documentElement.classList.toggle('mh-large', state.ui.textSize === 'large');
    document.body.classList.toggle('mh-dark', state.ui.theme === 'dark');
    document.body.classList.toggle('mh-light', state.ui.theme === 'light');
  }
  function route() { const [r, arg] = (location.hash.slice(1) || 'today').split('/'); let a = ''; try { a = arg ? decodeURIComponent(arg) : ''; } catch (e) { a = ''; } return { r: has(VIEWS, r) ? r : 'today', arg: a }; }
  function render(focus) {
    const { r, arg } = route(); stopBreathing();
    view.innerHTML = VIEWS[r](arg);
    document.querySelectorAll('#mhTabs a').forEach(a => { if (a.getAttribute('href') === '#' + r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const h2 = view.querySelector('h2'); document.title = (h2 ? h2.textContent + ' · ' : '') + 'My Health | Habesha Hub';
    if (focus && h2) { h2.setAttribute('tabindex', '-1'); h2.focus(); }
    applyDisplay(); drawCharts(true);
  }

  // ---------------------------------------------------------------- charts: drawing, and reading values by pointer, touch or keyboard
  // Each chart is drawn at the width it gets, with labels sized to the text, and drawn again when either changes.
  // Positions are geometry in the SVG; the tooltip is placed through the CSSOM, which the page's policy allows.
  function drawCharts(force) {
    const plots = view.querySelectorAll('.mh-plot[data-chart]'); if (!plots.length) return;
    const px = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * 0.75, height = Math.round(px * 15);
    plots.forEach(el => {
      const c = charts[el.dataset.chart], w = el.clientWidth, key = w + ':' + px;
      if (!c || !w || (!force && el.dataset.drawn === key)) return;
      hidePoint(el); el.dataset.drawn = key; el.innerHTML = c.draw(w, px, height);
    });
  }
  if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(() => drawCharts(false))).observe(view);
  const hitOf = t => t && t.closest ? t.closest('.mh-hit') : null;
  const plotOf = t => t && t.closest ? t.closest('.mh-plot[data-chart]') : null;
  const isPlot = t => !!(t && t.matches && t.matches('.mh-plot[data-chart]'));
  const tipOf = plot => plot.parentNode.querySelector('.mh-tip');
  function showPoint(plot, i, speak) {
    const c = charts[plot.dataset.chart], svg = plot.querySelector('svg'); if (!c || !c.n || !svg) return;
    i = clamp(i, 0, c.n - 1);
    const hit = svg.querySelector('.mh-hit[data-i="' + i + '"]'), tip = tipOf(plot); if (!hit || !tip) return;
    const x = Number(hit.getAttribute('data-x')), y = Number(hit.getAttribute('data-y')), lines = c.tip(i);
    plot.dataset.on = String(i); plot.classList.add('is-reading');
    svg.querySelectorAll('.is-on').forEach(m => m.classList.remove('is-on'));
    svg.querySelectorAll('[data-mark="' + i + '"]').forEach(m => m.classList.add('is-on'));
    svg.querySelectorAll('.mh-band').forEach(m => { m.setAttribute('x', hit.getAttribute('x')); m.setAttribute('width', hit.getAttribute('width')); m.setAttribute('visibility', 'visible'); });
    svg.querySelectorAll('.mh-cross').forEach(m => { m.setAttribute('x1', x); m.setAttribute('x2', x); m.setAttribute('visibility', 'visible'); });
    svg.querySelectorAll('.mh-spot').forEach(m => { m.setAttribute('cx', x); m.setAttribute('cy', y); m.setAttribute('visibility', 'visible'); });
    tip.replaceChildren(...lines.map((s, k) => { const el = document.createElement(k ? 'span' : 'strong'); el.textContent = s; return el; }));
    tip.hidden = false;
    // Above the point when there is room, otherwise below it, and never past either side of the chart.
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.round(clamp(x - w / 2, 0, Math.max(0, plot.clientWidth - w))) + 'px';
    tip.style.top = Math.round(y - h - 12 >= 0 ? y - h - 12 : y + 12) + 'px';
    if (speak) { const live = document.getElementById('mhChartLive'); if (live) live.textContent = lines.join(', '); }
  }
  function hidePoint(plot) {
    delete plot.dataset.on; plot.classList.remove('is-reading');
    plot.querySelectorAll('.is-on').forEach(m => m.classList.remove('is-on'));
    plot.querySelectorAll('.mh-band, .mh-cross, .mh-spot').forEach(m => m.setAttribute('visibility', 'hidden'));
    const tip = tipOf(plot); if (tip) { tip.hidden = true; tip.replaceChildren(); tip.removeAttribute('style'); }
  }
  view.addEventListener('pointermove', e => { const hit = hitOf(e.target), plot = plotOf(hit); if (plot && plot.dataset.on !== hit.getAttribute('data-i')) showPoint(plot, Number(hit.getAttribute('data-i')), false); });
  view.addEventListener('pointerdown', e => { const hit = hitOf(e.target), plot = plotOf(hit); if (plot) showPoint(plot, Number(hit.getAttribute('data-i')), false); });
  // A mouse leaving the chart hides its tooltip; a touch ends without leaving, so a tap elsewhere hides it instead.
  view.addEventListener('pointerout', e => { const plot = plotOf(hitOf(e.target)); if (plot && e.pointerType === 'mouse' && !plot.contains(e.relatedTarget) && plot !== document.activeElement) hidePoint(plot); });
  document.addEventListener('pointerdown', e => { if (!(e.target.closest && e.target.closest('.mh-plotwrap'))) view.querySelectorAll('.mh-plot[data-chart]').forEach(pl => { if (pl !== document.activeElement) hidePoint(pl); }); });
  // Keyboard: Tab reaches each chart once; the newest value is read first, arrows move, Home and End jump.
  view.addEventListener('focusin', e => { if (!isPlot(e.target)) return; const c = charts[e.target.dataset.chart]; if (c) showPoint(e.target, e.target.dataset.on !== undefined ? Number(e.target.dataset.on) : c.n - 1, true); });
  view.addEventListener('focusout', e => { if (isPlot(e.target)) hidePoint(e.target); });
  view.addEventListener('keydown', e => {
    const plot = isPlot(e.target) ? e.target : null, c = plot && charts[plot.dataset.chart]; if (!c || !c.n) return;
    const tip = tipOf(plot), shown = !!tip && !tip.hidden;
    const cur = plot.dataset.on !== undefined ? Number(plot.dataset.on) : c.n - 1;
    const next = { ArrowLeft: cur - 1, ArrowDown: cur - 1, ArrowRight: cur + 1, ArrowUp: cur + 1, Home: 0, End: c.n - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault(); showPoint(plot, shown || e.key === 'Home' || e.key === 'End' ? next : cur, true);
  });
  // Escape closes any open chart reading, whether the keyboard or the pointer opened it, without moving either
  // (WCAG 1.4.13).
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = view.querySelectorAll('.mh-plot[data-on]'); open.forEach(hidePoint); if (open.length) e.preventDefault(); });
  window.addEventListener('hashchange', () => { if (window.speechSynthesis) speechSynthesis.cancel(); render(true); });
  // The skip link moves focus to the main content itself. The address after "#" picks the view, so following the
  // link to #mh-main would switch to Today and drop anything typed.
  const skipLink = document.querySelector('a.skip[href="#mh-main"]');
  if (skipLink) skipLink.addEventListener('click', e => { e.preventDefault(); document.getElementById('mh-main').focus(); });

  // ---------------------------------------------------------------- events
  const num = v => { const s = String(v ?? '').trim().replace(',', '.'); const x = Number(s); return s !== '' && Number.isFinite(x) ? x : null; };
  const formEl = (f, n) => f.elements.namedItem(n);
  view.addEventListener('input', e => {
    const t = e.target, act = t.dataset.act;
    if (act === 'search') { const out = document.getElementById('mhResultsList'), items = searchItems(t.value); out.innerHTML = items.map(i => '<li><button type="button" class="mh-result" data-act="pick" data-kind="' + esc(i.kind) + '" data-ref="' + esc(i.ref) + '">' + esc(i.name) + (i.am ? ' <span lang="am">' + esc(i.am) + '</span>' : '') + '</button></li>').join('') || (t.value.trim() ? '<li class="mh-sub">No match. Try another spelling, or create your own food below.</li>' : ''); }
    if (act === 'food-filter' || act === 'food-group') { const q = view.querySelector('[data-act=food-filter]').value.trim().toLowerCase(), g = view.querySelector('[data-act=food-group]').value; document.getElementById('mhFoodList').innerHTML = foodListItems(FOODS.filter(f => (!g || f.group === g) && (!q || f.name.toLowerCase().includes(q) || (f.am && f.am.includes(q))))); }
    if (act === 'learn-filter') { const q = t.value.trim().toLowerCase(); document.getElementById('mhLearnList').innerHTML = learnItems(C.articles.filter(a => (a.title + ' ' + a.topic + ' ' + a.summary).toLowerCase().includes(q))); }
    if (t.name === 'birthYear') { const box = document.getElementById('mhHad18'); if (box) box.hidden = num(t.value) !== new Date().getFullYear() - 18; }
  });
  view.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.act === 'diary-date' && DATE.test(t.value)) location.hash = 'diary/' + t.value;
    if (t.dataset.act === 'food-group') t.dispatchEvent(new Event('input', { bubbles: true }));
    if (t.name === 'units' && t.form && t.form.dataset.form === 'profile') {
      const f = t.form, toMetric = t.value === 'metric';
      if (toMetric) { const cm = H.units.ftInToCm(num(formEl(f, 'ft').value), num(formEl(f, 'inch').value)), kg = H.units.lbToKg(num(formEl(f, 'lb').value)); formEl(f, 'heightCm').value = cm === null ? '' : R(cm, 1); formEl(f, 'weightKg').value = kg === null ? '' : R(kg, 1); }
      else { const cm = num(formEl(f, 'heightCm').value), kg = num(formEl(f, 'weightKg').value), x = cm === null ? null : H.units.cmToFtIn(cm); formEl(f, 'ft').value = x ? x.ft : ''; formEl(f, 'inch').value = x ? x.in : ''; formEl(f, 'lb').value = kg === null ? '' : R(H.units.kgToLb(kg), 1); }
      f.querySelector('[data-units=imperial]').hidden = toMetric; f.querySelector('[data-units=metric]').hidden = !toMetric;
    }
    if (t.id === 'mhRestore' && t.files && t.files[0]) {
      const file = t.files[0]; t.value = '';
      if (file.size > 5e6) { say('That file is too large to be a My Health backup.'); return; }
      const rd = new FileReader();
      rd.onload = () => { let s = null; try { s = sanitize(JSON.parse(rd.result)); } catch (er) { s = null; } if (!s) { say('That file is not a My Health backup.'); return; } s.consent = state.consent; s.consentAt = state.consentAt; s.policy = state.policy; state = s; recipeRows = null; render(); save('Backup restored.'); };
      rd.readAsText(file);
    }
  });

  let breathTimer = null;
  function stopBreathing() { if (breathTimer) { clearInterval(breathTimer); breathTimer = null; } const b = document.getElementById('mhBreathe'); if (b) b.className = 'mh-breathe'; }
  function speak(el) {
    if (!window.speechSynthesis || !el) return;
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
    const u = new SpeechSynthesisUtterance(el.innerText); u.lang = 'en-US';
    // Prefer a voice that runs on the device, so the text is not sent to an online speech service.
    const v = speechSynthesis.getVoices().find(x => x.localService && /^en/i.test(x.lang)); if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  view.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    const act = b.dataset.act;
    if (act === 'period') { state.ui.period = oneOf(b.dataset.period, ['day', 'week', 'month', 'year'], 'day'); render(); if (state.consent === 'device') persist(); view.querySelector('[data-period="' + state.ui.period + '"]').focus(); }
    if (act === 'water') { const d = todayISO(); state.water[d] = clamp((state.water[d] || 0) + Number(b.dataset.ml), 0, 20000); render(); save('Water today: ' + water(state.water[d]) + '.'); }
    if (act === 'pick') { const item = findItem(b.dataset.kind, b.dataset.ref), out = document.getElementById('mhPick'); if (item && out) { out.innerHTML = pickPanel(item); out.querySelector('input[name=qty]').focus(); } }
    if (act === 'fav') { const r = itemRef({ kind: b.dataset.kind, ref: b.dataset.ref }); if (r && !state.favorites.some(f => f.kind === r.kind && f.ref === r.ref)) state.favorites.push(r); save('Added to favorites.'); }
    if (act === 'del-entry') { const d = b.dataset.date; if (!DATE.test(d)) return; const l = state.diary[d]; if (l) { l.splice(Number(b.dataset.i), 1); if (!l.length) delete state.diary[d]; } render(); save('Removed.'); }
    if (act === 'copy-day') { const d = b.dataset.date; if (!DATE.test(d)) return; const prev = state.diary[addDays(d, -1)] || []; if (!prev.length) { say('Nothing was logged the day before.'); return; } state.diary[d] = (state.diary[d] || []).concat(prev.map(x => JSON.parse(JSON.stringify(x)))); render(); save('Copied ' + plural(prev.length, 'item', 'items') + '.'); }
    if (act === 'del-reminder') { state.reminders.splice(Number(b.dataset.i), 1); render(); save('Reminder removed.'); }
    if (act === 'add-row') { syncRecipeRows(); if (recipeRows.length < 30) recipeRows.push({ key: 'onion', grams: 100 }); render(); }
    if (act === 'rm-row') { syncRecipeRows(); recipeRows.splice(Number(b.dataset.i), 1); render(); }
    if (act === 'to-recipe') { const d = dishById[b.dataset.id]; if (!d) return; const acc = []; d.flatIngredients.forEach(x => { const f = acc.find(y => y.key === x.key); if (f) f.grams += x.grams; else acc.push({ key: x.key, grams: x.grams }); }); recipeRows = acc.map(x => ({ key: x.key, grams: R(x.grams) })); location.hash = 'recipe'; say('Loaded ' + d.name + '. Change the amounts to match your recipe.'); }
    if (act === 'print-plan') printOnly('mhPlanOut');
    if (act === 'print-report') printOnly('mhReport');
    if (act === 'speak') speak(document.getElementById(b.dataset.target));
    if (act === 'breathe') {
      stopBreathing(); const steps = ['Breathe in', 'Hold', 'Breathe out', 'Hold'], cue = document.getElementById('mhBreatheCue'), circle = document.getElementById('mhBreathe'); let i = 0, round = 0;
      const tick = () => { if (round >= 4) { stopBreathing(); cue.textContent = 'Well done.'; return; } cue.textContent = steps[i] + ' for 4'; circle.className = 'mh-breathe s' + i; i = (i + 1) % 4; if (i === 0) round++; };
      tick(); breathTimer = setInterval(tick, 4000);
    }
    if (act === 'breathe-stop') { stopBreathing(); document.getElementById('mhBreatheCue').textContent = 'Stopped.'; }
    if (act === 'export') download('my-health-' + todayISO() + '.json', JSON.stringify(Object.assign({ note: 'Habesha Hub My Health backup. It contains personal health information: keep it private.', exportedAt: new Date().toISOString() }, state), null, 1), 'application/json');
    if (act === 'restore') document.getElementById('mhRestore').click();
    if (act === 'delete-all') openDlg(confirmDlg);
    if (act === 'stop-saving') { try { localStorage.removeItem(KEY); } catch (er) { /* nothing stored */ } state.consent = 'session'; updateBadge(); render(); say('Removed from this device. Your entries stay until you close this page.'); }
    if (act === 'start-saving') { state.consent = null; pendingMsg = null; openDlg(consentDlg); }
  });
  document.getElementById('mhConfirmYes').addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ } state = blank(); recipeRows = null; closeDlg(confirmDlg); updateBadge(); location.hash = 'today'; render(true); say('All My Health data was deleted from this browser.'); });
  document.getElementById('mhConfirmNo').addEventListener('click', () => closeDlg(confirmDlg));

  function syncRecipeRows() { const f = view.querySelector('form[data-form=recipe]'); if (!f) return; recipeRows = recipeRows.map((r, i) => ({ key: foodByKey[formEl(f, 'key' + i).value] ? formEl(f, 'key' + i).value : r.key, grams: clamp(num(formEl(f, 'g' + i).value) || 0, 0, 5000) })); }

  view.addEventListener('submit', async e => {
    const f = e.target; if (!f.dataset.form) return; e.preventDefault();
    const fd = new FormData(f), kind = f.dataset.form;
    if (kind === 'profile') {
      const y = new Date().getFullYear(), metricNow = fd.get('units') === 'metric', byRaw = String(fd.get('birthYear') || '').trim(), by = num(byRaw), msgs = [];
      const p = { units: metricNow ? 'metric' : 'imperial', had18: fd.get('had18') === 'on', sex: fd.get('sex'), activity: fd.get('activity'), goals: fd.getAll('goals'), patterns: fd.getAll('patterns'), allergens: fd.getAll('allergens'), intolerances: fd.getAll('intolerances'),
        otherAllergies: String(fd.get('otherAllergies') || '').split(',').map(s => s.trim()).filter(Boolean), considerations: Object.fromEntries(fd.getAll('considerations').map(k => [k, true])), trackCalories: fd.get('trackCalories') === 'on', trackWeight: fd.get('trackWeight') === 'on' };
      p.birthYear = Number.isInteger(by) && by >= 1900 && by <= y ? by : null; if (byRaw && p.birthYear === null) msgs.push('Please check the year of birth.');
      if (metricNow) { p.heightCm = num(fd.get('heightCm')); p.weightKg = num(fd.get('weightKg')); }
      else { p.heightCm = H.units.ftInToCm(num(fd.get('ft')), num(fd.get('inch'))); p.weightKg = H.units.lbToKg(num(fd.get('lb'))); }
      state.profile = cleanProfile(p);
      const v = H.validateProfile(profileForEngine()), problems = msgs.concat(state.profile.birthYear ? v.errors : []);
      render(); save(problems.length ? 'Profile updated. Please check: ' + problems.join(' ') : 'Profile updated.');
      document.getElementById('mhResults').scrollIntoView({ block: 'start' });
    }
    if (kind === 'goal') {
      const g = num(fd.get('goal')), out = document.getElementById('mhGoalOut'), p = state.profile; if (g === null || g <= 0) { out.textContent = 'Enter a goal weight.'; return; }
      const gk = metric() ? g : H.units.lbToKg(g), t = H.goalTimeline(p.weightKg, gk, H.MAX_LOSS_KG_WEEK, p.heightCm);
      out.innerHTML = !t ? '<p>Add your current weight first.</p>' : t.refused ? '<p class="mh-warn">' + esc(t.reason) + '</p>' : t.gain ? '<p>This tool plans gradual weight loss only. For gaining weight, a registered dietitian can help you plan.</p>' : t.weeks === 0 ? '<p>You are already at this weight.</p>' :
        '<p>At no more than about 1 lb (0.5 kg) a week, reaching ' + esc(weight(gk)) + ' would take at least <strong>' + esc(t.weeks) + ' weeks</strong> (about ' + esc(nf(t.weeks / 4.35)) + ' months). Slower is fine, and plateaus are normal. The tool will not plan faster loss.</p>';
    }
    if (kind === 'add-entry') {
      const item = findItem(fd.get('kind'), fd.get('ref')); if (!item) { say('Choose a food first.'); return; }
      const qty = num(fd.get('qty')), unit = String(fd.get('unit') || 'g'); if (!qty || qty <= 0) { say('Enter an amount greater than zero.'); return; }
      const portion = /^p\d+$/.test(unit) ? item.portions[Number(unit.slice(1))] : null;
      const grams = portion ? qty * portion.grams : unit === 'oz' ? H.units.ozToG(qty) : qty;
      if (!(grams > 0) || grams > 5000) { say('That amount looks too large. Please check it.'); return; }
      const date = DATE.test(f.dataset.date) ? f.dataset.date : todayISO();
      (state.diary[date] = state.diary[date] || []).push({ meal: oneOf(fd.get('meal'), MEALS, 'snack'), kind: item.kind, ref: item.ref, label: item.name, grams: R(grams, 1), nutrients: H.scale(item.per100g, grams), quality: item.quality });
      state.recent = [{ kind: item.kind, ref: item.ref }].concat(state.recent.filter(r => !(r.kind === item.kind && r.ref === item.ref))).slice(0, 12);
      render(); document.getElementById('mhSearch').focus(); save('Added ' + item.name + '.');
    }
    if (kind === 'custom-food') {
      const name = String(fd.get('name') || '').trim().slice(0, 100); if (!name) { say('Give your food a name.'); return; }
      const per = nutrients({}); for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugars', 'addedSugars', 'sodium']) { const x = num(fd.get(k)); per[k] = x === null || x < 0 ? null : x; }
      const text = String(fd.get('ingredients') || '').slice(0, 1000), found = text.trim() ? H.screenText(text, ALLERGEN_OPTS).found : [];
      state.custom.push({ id: 'c' + Date.now(), name, ingredientsText: text, per100g: per, allergens: allergenList(fd.getAll('allergens').concat(found)), mayContain: [], allergensKnown: fd.get('unknownIngredients') !== 'on' && !!text.trim(), source: 'user', portions: [] });
      render(); save('Added "' + name + '" to my foods. Search for it above to log it.');
    }
    if (kind === 'barcode') {
      const code = String(fd.get('code') || '').replace(/\D/g, ''), out = document.getElementById('mhBarcode');
      if (!/^\d{8,14}$/.test(code)) { out.textContent = 'Enter the 8 to 14 digits under the barcode.'; return; }
      out.textContent = 'Looking up…';
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
      try {
        const res = await fetch('https://world.openfoodfacts.org/api/v2/product/' + code + '.json?fields=product_name,brands,nutriments,ingredients_text,allergens_tags,traces_tags', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
        const j = await res.json();
        if (!j || j.status !== 1 || !isObj(j.product)) { out.innerHTML = '<p>Not found in Open Food Facts. You can create your own food below from the package label.</p>'; return; }
        const pr = j.product, n = isObj(pr.nutriments) ? pr.nutriments : {}, g = k => fin(n[k]), mg = k => g(k) === null ? null : g(k) * 1000;
        const per = nutrients({ kcal: g('energy-kcal_100g'), protein: g('proteins_100g'), carbs: g('carbohydrates_100g'), fiber: g('fiber_100g'), sugars: g('sugars_100g'), addedSugars: g('added-sugars_100g'), fat: g('fat_100g'), satFat: g('saturated-fat_100g'), transFat: g('trans-fat_100g'), sodium: mg('sodium_100g'), cholesterol: mg('cholesterol_100g'), calcium: mg('calcium_100g'), iron: mg('iron_100g'), potassium: mg('potassium_100g') });
        const MAP = { 'en:milk': 'milk', 'en:eggs': 'egg', 'en:fish': 'fish', 'en:crustaceans': 'shellfish', 'en:nuts': 'treenut', 'en:peanuts': 'peanut', 'en:gluten': 'gluten', 'en:soybeans': 'soy', 'en:sesame-seeds': 'sesame' };
        const tags = v => Array.isArray(v) ? v.map(t => MAP[t]).filter(Boolean) : [];
        const ingredients = str(pr.ingredients_text, 3000), name = [str(pr.brands, 60), str(pr.product_name, 80)].filter(Boolean).join(' ').trim() || 'Packaged food ' + code;
        const item = cleanCustom({ id: 'off' + code, name, ingredientsText: ingredients, per100g: per, allergens: tags(pr.allergens_tags).concat(ingredients ? H.screenText(ingredients, ALLERGEN_OPTS).found : []), mayContain: tags(pr.traces_tags), allergensKnown: !!ingredients.trim(), source: 'off', portions: [] });
        pendingOff = item;
        const scr = allergyList().length ? H.screen([{ name: item.name, allergens: item.allergensKnown ? item.allergens : null, mayContain: item.mayContain }], allergyList()) : null;
        out.innerHTML = '<div class="mh-pick"><h4>' + esc(item.name) + '</h4><p><span class="mh-tag">' + esc(QUALITY.label) + '</span></p>' + (scr ? screenNotice(scr, false) : '') +
          '<p><strong>Ingredients:</strong> ' + esc(ingredients || 'Not listed in the database. Read the package.') + '</p><p><strong>Allergens listed:</strong> ' + esc(item.allergens.length ? allergenText(item.allergens) : 'none listed') + (item.mayContain.length ? '; may contain ' + esc(allergenText(item.mayContain)) : '') + '</p>' +
          nutrientTable(per, ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'addedSugars', 'fat', 'satFat', 'sodium'], 'Per 100 g, from Open Food Facts') +
          '<p class="mh-sub">Community data can be out of date or wrong. Compare it with the package before saving. Data © Open Food Facts contributors, available under the Open Database License (ODbL).</p><div class="mh-actions"><button type="button" class="mh-btn primary" id="mhOffSave">It matches the package: save to my foods</button></div></div>';
        document.getElementById('mhOffSave').addEventListener('click', () => { if (!state.custom.some(c => c.id === pendingOff.id)) state.custom.push(pendingOff); render(); save('Added "' + pendingOff.name + '" to my foods. Search for it above to log it.'); });
      } catch (er) { out.textContent = 'The lookup did not work (no connection, or the service is busy). You can create your own food below from the package label.'; }
      finally { clearTimeout(timer); }
    }
    if (kind === 'portion') { const food = foodByKey[fd.get('key')], g = num(fd.get('p')); if (food && g) document.getElementById('mhFoodTable').innerHTML = nutrientTable(H.scale(food.per100g, g), null, 'Nutrients in ' + nf(g, 1) + ' g'); }
    if (kind === 'recipe') {
      syncRecipeRows(); const servings = clamp(Math.round(num(fd.get('servings')) || 1), 1, 100), yieldG = num(fd.get('yield'));
      const items = recipeRows.filter(r => r.grams > 0 && foodByKey[r.key]).map(r => ({ food: foodByKey[r.key], grams: r.grams }));
      if (!items.length) { say('Add at least one ingredient with an amount in grams.'); return; }
      const res = H.recipe(items, { yieldGrams: yieldG && yieldG > 0 ? yieldG : null, servings }), al = [...new Set(items.flatMap(i => i.food.allergens))], name = String(fd.get('name') || 'My recipe').trim().slice(0, 80) || 'My recipe';
      lastRecipe = { id: 'r' + Date.now(), name, per100g: res.per100g, servingGrams: res.servingGrams, allergens: al };
      document.getElementById('mhRecipeOut').innerHTML = '<h3>' + esc(name) + ': per serving (about ' + esc(nf(res.servingGrams)) + ' g)</h3><p><strong>Allergens from these ingredients:</strong> ' + esc(allergenText(al)) + '</p>' + nutrientTable(res.perServing, ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'fat', 'satFat', 'sodium', 'potassium', 'calcium', 'iron', 'vitC', 'vitA', 'folate'], 'Estimated per serving') +
        '<p class="mh-sub">' + esc(res.assumptions.join(' ')) + (Object.values(res.coverage).some(c => c.partial) ? ' Some ingredients do not report every nutrient; those totals are lower bounds.' : '') + '</p><div class="mh-actions"><button type="button" class="mh-btn" id="mhSaveRecipe">Save as my recipe</button></div>';
      document.getElementById('mhSaveRecipe').addEventListener('click', () => { state.customDishes.push(lastRecipe); save('Added "' + lastRecipe.name + '" to my recipes. You can log it in your diary.'); });
    }
    if (kind === 'plan') {
      const pats = fd.getAll('patterns').filter(x => keysOf(PATTERN_OPTS).includes(x)), p = profileForEngine(), eg = H.energyGoal(p, goalKind()), al = allergyList();
      const res = H.mealPlan({ dishes: DISHES, days: Number(fd.get('days')), patterns: pats.length ? pats : ['balanced'], allergens: al, avoid: al.includes('gluten') ? DISHES.filter(d => d.tags.includes('gluten-uncertain')).map(d => d.id) : [], energyKcal: fd.get('useEnergy') === 'on' && eg.available && showKcal() ? eg.target : null, seed: Date.now() % 100000, profile: p });
      const out = document.getElementById('mhPlanOut');
      if (!res.ok) { out.innerHTML = '<p class="mh-warn">' + esc(res.refusals.join(' ')) + '</p>'; return; }
      if (state.profile.otherAllergies.length) res.warnings.push('We cannot screen for "' + state.profile.otherAllergies.join(', ') + '" automatically. Check each recipe yourself.');
      state.plan = cleanPlan(Object.assign(res, { start: DATE.test(fd.get('start')) ? fd.get('start') : todayISO() }));
      out.innerHTML = planHtml(state.plan); out.querySelector('h3').focus(); save('Plan ready.');
    }
    if (kind === 'label-check') {
      const r = H.screenText(fd.get('text'), allergyList().length ? allergyList() : ALLERGEN_OPTS);
      document.getElementById('mhLabelOut').innerHTML = '<div class="mh-allergy mh-' + esc(r.status) + '" role="status"><p>' + (r.status === 'contains' ? '<strong>Allergy warning:</strong> found words linked to ' + esc(r.found.map(a => H.ALLERGEN_LABEL[a]).join(', ')) + '.' : r.status === 'unknown' ? 'No ingredients entered.' : 'No words linked to ' + (allergyList().length ? 'your allergies' : 'the major allergens') + ' were found.') + '</p>' + (r.warnings.length ? '<ul>' + r.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') + '</div><p class="mh-sub">This check cannot promise that a food is safe. When in doubt, do not eat it, and ask the maker.</p>';
    }
    if (kind === 'dish-check') { const d = dishById[fd.get('id')]; if (!d) return; const r = H.screen(dishItems(d), allergyList().length ? allergyList() : ALLERGEN_OPTS); document.getElementById('mhDishOut').innerHTML = screenNotice(r, true) + (allergyList().length ? '' : '<p class="mh-sub">You have not entered allergies, so this checks all major allergens.</p>') + (d.variations ? '<p class="mh-sub">Recipes vary: ' + esc(d.variations) + '</p>' : ''); }
    if (kind === 'activity') {
      const min = num(fd.get('minutes')), steps = num(fd.get('steps')), type = oneOf(fd.get('type'), Object.keys(H.MET), 'walkingModerate');
      if (!(min > 0) && !(steps > 0)) { say('Enter minutes or steps.'); return; } if ((min || 0) > 1440 || (steps || 0) > 200000) { say('Please check the numbers.'); return; }
      state.activity.push({ date: DATE.test(fd.get('date')) ? fd.get('date') : todayISO(), type, label: ACT_LABEL[type], minutes: min > 0 ? min : null, steps: steps > 0 ? Math.round(steps) : null }); render(); save('Activity logged.');
    }
    if (kind === 'sleep') {
      const d = fd.get('date'), bed = fd.get('bed'), wake = fd.get('wake'); if (!DATE.test(d) || !TIME.test(bed) || !TIME.test(wake)) { say('Please check the date and times.'); return; }
      state.sleep[d] = { bed, wake, quality: [1, 2, 3, 4, 5].includes(Number(fd.get('quality'))) ? Number(fd.get('quality')) : null }; render(); save('Sleep logged: ' + nf(H.sleepHours(bed, wake), 1) + ' hours.');
    }
    if (kind === 'weight') {
      const w = num(fd.get('w')), kg = w === null ? null : metric() ? w : H.units.lbToKg(w), d = fd.get('date');
      if (!kg || kg < 30 || kg > 300 || !DATE.test(d)) { say('Please check the weight and date.'); return; }
      state.weights = state.weights.filter(x => x.date !== d).concat([{ date: d, kg }]).sort((a, b) => a.date.localeCompare(b.date)); render(); save('Weight logged.');
    }
    if (kind === 'mood') { const sc = Number(fd.get('score')); if (![1, 2, 3, 4, 5].includes(sc)) return; state.mood[todayISO()] = { score: sc, note: String(fd.get('note') || '').slice(0, 500) }; render(); save('Mood noted.'); }
    if (kind === 'gratitude') { const tx = String(fd.get('text') || '').slice(0, 600); if (tx.trim()) state.gratitude[todayISO()] = tx; else delete state.gratitude[todayISO()]; save('Noted.'); }
    if (kind === 'reminder') { const tm = fd.get('time'); if (!TIME.test(tm) || state.reminders.length >= 20) { say('Please check the time.'); return; } state.reminders.push({ time: tm, text: String(fd.get('text') || '').trim().slice(0, 80) || 'Reminder' }); state.reminders.sort((a, b) => a.time.localeCompare(b.time)); render(); save('Reminder added.'); }
    if (kind === 'display') { state.ui.textSize = oneOf(fd.get('textSize'), ['normal', 'large'], 'normal'); state.ui.theme = oneOf(fd.get('theme'), ['system', 'light', 'dark'], 'system'); applyDisplay(); save('Display updated.'); }
    if (kind === 'report') {
      const how = e.submitter ? e.submitter.value : 'show', days = periodDays(fd.get('period')), sections = fd.getAll('sections');
      if (how === 'csv') {
        const keys = (showKcal() ? ['kcal'] : []).concat(['protein', 'carbs', 'fat', 'fiber', 'sodium']);
        const rows = [['date', 'meal', 'item', 'grams'].concat(keys.map(k => k + (k === 'kcal' ? '' : k === 'sodium' ? '_mg' : '_g')), ['data_quality'])];
        days.slice().reverse().forEach(d => (state.diary[d] || []).forEach(x => rows.push([d, x.meal, x.label, x.grams].concat(keys.map(k => x.nutrients[k] === null ? 'unknown' : R(x.nutrients[k], 1)), [x.quality]))));
        // Spreadsheet safety: cells that start with = + - @ are prefixed so they are not run as formulas.
        const cell = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        download('my-food-diary-' + todayISO() + '.csv', rows.map(r => r.map(cell).join(',')).join('\n'), 'text/csv'); say('Food diary downloaded.'); return;
      }
      const out = document.getElementById('mhReport'); out.innerHTML = reportHtml(days, sections) + '<div class="mh-actions"><button type="button" class="mh-btn primary" data-act="print-report">Print or save as PDF</button></div>';
      const h = out.querySelector('h3'); h.setAttribute('tabindex', '-1'); h.focus();
    }
  });

  function reportHtml(days, sections) {
    const logged = days.filter(d => (state.diary[d] || []).length);
    let h = '<div class="mh-report"><h3>My Health report: ' + esc(niceDate(days[days.length - 1])) + ' to ' + esc(niceDate(days[0])) + '</h3><p class="mh-sub">Private. Estimates from what was logged; foods not logged and unknown nutrient values make totals lower than real intake. Not a medical record. Created ' + esc(new Date().toLocaleString('en-US')) + '.</p>';
    if (sections.includes('nutrition')) {
      const t = logged.map(dayTotals), avg = k => { const v = t.map(x => x.total[k]).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      h += '<h4>Nutrition (average per logged day; ' + logged.length + ' of ' + days.length + ' days logged)</h4>' + nutrientTable(Object.fromEntries(H.NUTRIENT_KEYS.map(k => [k, avg(k)])), ['kcal', 'protein', 'carbs', 'fat', 'satFat', 'fiber', 'sugars', 'sodium', 'potassium', 'calcium', 'iron'], 'Average per logged day');
    }
    if (sections.includes('diary')) h += '<h4>Food diary</h4>' + (logged.length ? logged.slice().reverse().map(d => '<p><strong>' + esc(niceDate(d)) + ':</strong> ' + state.diary[d].map(x => esc(MEAL_LABEL[x.meal] + ': ' + x.label + ', ' + nf(x.grams) + ' g')).join('; ') + '</p>').join('') : '<p>No entries.</p>');
    if (sections.includes('activity')) { const a = state.activity.filter(x => days.includes(x.date)); h += '<h4>Activity</h4>' + (a.length ? '<ul>' + a.map(x => '<li>' + esc(niceDate(x.date) + ': ' + x.label + (x.minutes ? ', ' + nf(x.minutes) + ' min' : '') + (x.steps ? ', ' + nf(x.steps) + ' steps' : '')) + '</li>').join('') + '</ul>' : '<p>No entries.</p>'); }
    if (sections.includes('water')) { const w = days.filter(d => state.water[d] > 0).reverse(); h += '<h4>Water</h4><p>' + (w.length ? w.map(d => esc(niceDate(d) + ': ' + water(state.water[d]))).join(' · ') : 'No entries.') + '</p>'; }
    if (sections.includes('sleep')) { const s = days.filter(d => state.sleep[d]); h += '<h4>Sleep</h4>' + (s.length ? '<ul>' + s.map(d => '<li>' + esc(niceDate(d) + ': ' + nf(H.sleepHours(state.sleep[d].bed, state.sleep[d].wake), 1) + ' h' + (state.sleep[d].quality ? ', rested ' + state.sleep[d].quality + '/5' : '')) + '</li>').join('') + '</ul>' : '<p>No entries.</p>'); }
    if (sections.includes('weight') && state.profile.trackWeight) { const w = state.weights.filter(x => days.includes(x.date)); h += '<h4>Weight</h4>' + (w.length ? '<ul>' + w.map(x => '<li>' + esc(niceDate(x.date) + ': ' + weight(x.kg)) + '</li>').join('') + '</ul>' : '<p>No entries.</p>'); }
    if (sections.includes('plan') && state.plan) h += planHtml(state.plan).replace(/<div class="mh-actions">[\s\S]*?<\/div>/, '');
    return h + '</div>';
  }

  // In-page reminders: checked every 20 seconds while the page is open (no notification permission needed).
  let lastMinute = '';
  setInterval(() => { const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); if (hm === lastMinute) return; lastMinute = hm; state.reminders.filter(r => r.time === hm).forEach(r => say('Reminder: ' + r.text, 60000)); }, 20000);

  updateBadge(); render();
})();
