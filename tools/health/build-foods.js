// Builds health-foods-data.js from USDA FoodData Central bulk downloads (public domain, CC0).
//   node tools/health/build-foods.js <SR Legacy CSV folder> <FNDDS CSV folder>
// Downloads (no API key needed):
//   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
//   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_csv_2024-10-31.zip
// Rules: a nutrient USDA does not report is written as null (unknown), never 0.
'use strict';
const fs = require('fs'), path = require('path');
const [srDir, fnddsDir] = process.argv.slice(2);
if (!srDir || !fnddsDir) { console.error('Usage: node tools/health/build-foods.js <sr-folder> <fndds-folder>'); process.exit(2); }
const ROOT = path.join(__dirname, '..', '..');
const LIST = JSON.parse(fs.readFileSync(path.join(__dirname, 'food-list.json'), 'utf8'));

// Our nutrient key -> FoodData Central nutrient id(s), first available wins.
const NUTRIENTS = {
  kcal: [1008], protein: [1003], carbs: [1005], fiber: [1079], sugars: [2000], addedSugars: [1235],
  fat: [1004], satFat: [1258], transFat: [1257], monoFat: [1292], polyFat: [1293], cholesterol: [1253],
  sodium: [1093], potassium: [1092], calcium: [1087], iron: [1089], magnesium: [1090], zinc: [1095], phosphorus: [1091],
  vitA: [1106], vitC: [1162], vitD: [1114], vitE: [1109], vitK: [1185], thiamin: [1165], riboflavin: [1166], niacin: [1167],
  vitB6: [1175], folate: [1190, 1177], vitB12: [1178], water: [1051], caffeine: [1057]
};

function parseCSV(file, want) {
  // Small streaming-free CSV parser (quoted fields, doubled quotes). `want(row)` filters rows early.
  const text = fs.readFileSync(file, 'utf8'); const rows = []; let i = 0, field = '', row = [], q = false, header = null;
  const push = () => { if (!header) header = row; else { const o = {}; header.forEach((h, k) => { o[h] = row[k]; }); if (!want || want(o)) rows.push(o); } row = []; };
  for (; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); field = ''; push(); } else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); push(); }
  return rows;
}

function load(dir, ids, usesNumbers) {
  const set = new Set(ids.map(String));
  const foods = Object.fromEntries(parseCSV(path.join(dir, 'food.csv'), r => set.has(r.fdc_id)).map(r => [r.fdc_id, r]));
  // SR Legacy food_nutrient.csv uses nutrient ids (1008); the FNDDS file uses legacy nutrient numbers (208).
  const nbrToId = {}; for (const r of parseCSV(path.join(dir, 'nutrient.csv'))) if (r.nutrient_nbr) nbrToId[String(Number(r.nutrient_nbr))] = r.id;
  const ids2 = new Set(parseCSV(path.join(dir, 'nutrient.csv')).map(r => r.id));
  const nut = {}; for (const r of parseCSV(path.join(dir, 'food_nutrient.csv'), r => set.has(r.fdc_id))) {
    const nid = usesNumbers ? nbrToId[String(Number(r.nutrient_id))] : r.nutrient_id;
    if (nid && ids2.has(nid)) (nut[r.fdc_id] ||= {})[nid] = Number(r.amount);
  }
  const units = Object.fromEntries(parseCSV(path.join(dir, 'measure_unit.csv')).map(r => [r.id, r.name]));
  const portions = {}; for (const r of parseCSV(path.join(dir, 'food_portion.csv'), r => set.has(r.fdc_id))) {
    const g = Number(r.gram_weight); if (!(g > 0)) continue;
    const unit = units[r.measure_unit_id] && units[r.measure_unit_id] !== 'undetermined' ? units[r.measure_unit_id] : '';
    const label = usesNumbers ? (r.portion_description || '').trim() : [r.amount && r.amount !== '' ? String(Number(r.amount)) : '', unit, r.modifier || '', r.portion_description || ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (label && !/quantity not specified/i.test(label)) (portions[r.fdc_id] ||= []).push({ label, grams: Math.round(g * 10) / 10 });
  }
  return { foods, nut, portions };
}

const byDs = { sr: [], fndds: [] };
for (const f of LIST.foods) byDs[f.dataset].push(f.fdcId);
const data = { sr: load(srDir, byDs.sr), fndds: load(fnddsDir, byDs.fndds, true) };
const DS = { sr: { name: 'USDA FoodData Central, SR Legacy (April 2018)', confidence: 'reference' }, fndds: { name: 'USDA FoodData Central, FNDDS 2021-2023 (released October 2024)', confidence: 'survey-recipe' } };

const out = []; let errors = 0;
for (const f of LIST.foods) {
  const d = data[f.dataset], id = String(f.fdcId), rec = d.foods[id];
  if (!rec) { console.error('Missing fdcId', id, f.key); errors++; continue; }
  if (!rec.description.startsWith(f.expect)) { console.error('Description mismatch for', f.key, ':', rec.description); errors++; continue; }
  const per100g = {};
  for (const [k, ids] of Object.entries(NUTRIENTS)) { const hit = ids.find(n => d.nut[id] && Number.isFinite(d.nut[id][n])); per100g[k] = hit ? Math.round(d.nut[id][hit] * 1000) / 1000 : null; }
  out.push({ key: f.key, name: f.name, am: f.am || '', amStatus: 'draft-needs-review', group: f.group, plant: !!f.plant, allergens: f.allergens,
    note: f.note || '', proxyFor: f.proxyFor || '', per100g, portions: (d.portions[id] || []).slice(0, 6),
    source: { dataset: DS[f.dataset].name, fdcId: Number(id), description: rec.description, published: rec.publication_date, url: 'https://fdc.nal.usda.gov/food-details/' + id + '/nutrients' },
    confidence: f.proxyFor ? 'proxy' : DS[f.dataset].confidence });
}
if (errors) { console.error(errors + ' error(s); nothing written.'); process.exit(1); }
const body = '// Generated by tools/health/build-foods.js from USDA FoodData Central (public domain, CC0 1.0). Do not edit by hand.\n' +
  '// null means USDA does not report that nutrient for the food: unknown, not zero.\n' +
  'var HH_HEALTH_FOODS = ' + JSON.stringify({ builtFrom: [DS.sr.name, DS.fndds.name], attribution: 'Source: USDA FoodData Central, fdc.nal.usda.gov', foods: out }) + ';\n' +
  "if (typeof module !== 'undefined') module.exports = HH_HEALTH_FOODS;\n";
fs.writeFileSync(path.join(ROOT, 'health-foods-data.js'), body);
console.log('Wrote', out.length, 'foods to health-foods-data.js (' + Math.round(body.length / 1024) + ' KB)');
