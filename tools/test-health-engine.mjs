// Unit tests for health-engine.js, health-charts.js, health-foods-data.js and health-recipes.js (synthetic data only).
//   node tools/test-health-engine.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const H = require('../health-engine.js');
const FOODS = require('../health-foods-data.js').foods;
const DISHES = require('../health-recipes.js');
const HC = require('../health-charts.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
const near = (a, b, tol = 0.5) => a !== null && Math.abs(a - b) <= tol;
const food = k => FOODS.find(f => f.key === k);

// ---- units
ok('lb to kg', near(H.units.lbToKg(154), 69.85, 0.01));
ok('5 ft 7 in to cm', near(H.units.ftInToCm(5, 7), 170.18, 0.01));
ok('cm back to ft/in', H.units.cmToFtIn(170.18).ft === 5 && near(H.units.cmToFtIn(170.18).in, 7, 0.05));
ok('8 oz to ml', near(H.units.ozToMl(8), 236.6, 0.1));

// ---- BMI (CDC cut points)
ok('BMI value', H.bmi(70, 175).value === 22.9, H.bmi(70, 175));
ok('BMI category healthy', H.bmi(70, 175).category === 'Healthy weight');
ok('BMI 25 is overweight', H.bmi(76.5625, 175).category === 'Overweight');
ok('BMI 30 is obesity', H.bmi(91.875, 175).category === 'Obesity');
ok('BMI category matches the value shown (24.96 shows as 25.0, Overweight)', H.bmi(150 / 2.2046226218, 165.1).value === 25 && H.bmi(150 / 2.2046226218, 165.1).category === 'Overweight', H.bmi(150 / 2.2046226218, 165.1));
ok('BMI 24.94 stays healthy weight', H.bmi(68, 165.1).category === 'Healthy weight', H.bmi(68, 165.1));
ok('BMI missing input is null', H.bmi(null, 175) === null);

// ---- Mifflin-St Jeor, hand-checked: 10w + 6.25h - 5a + s
ok('BMR male', H.bmrMifflin({ weightKg: 80, heightCm: 180, age: 40, sex: 'male' }).value === 1730);   // 800+1125-200+5
ok('BMR female', H.bmrMifflin({ weightKg: 70, heightCm: 170, age: 30, sex: 'female' }).value === 1452); // 700+1062.5-150-161 = 1451.5
ok('BMR unspecified averages', H.bmrMifflin({ weightKg: 70, heightCm: 170, age: 30 }).value === 1535);   // (1617.5+1451.5)/2 = 1534.5
ok('BMR missing data', H.bmrMifflin({ weightKg: 70, age: 30 }) === null);
ok('TDEE moderate', H.tdee(1730, 'moderate').value === 2682);  // 1730*1.55 = 2681.5
ok('TDEE unknown activity', H.tdee(1730, 'couch') === null);

// ---- energy goals and safety limits
const adultF = { age: 30, sex: 'female', weightKg: 70, heightCm: 170, activity: 'light' };
let g = H.energyGoal(adultF, 'maintain');
ok('maintain = TDEE', g.available && g.target === g.tdee.value);
g = H.energyGoal(adultF, 'gradualLoss');
ok('gradual loss is 500 below', g.target === g.tdee.value - 500, g);
g = H.energyGoal({ age: 40, sex: 'female', weightKg: 40, heightCm: 155, activity: 'sedentary' }, 'gradualLoss');
ok('BMI-underweight person gets no loss goal', !g.available && /underweight/.test(g.reasons[0]), g);
g = H.energyGoal({ age: 70, sex: 'female', weightKg: 48, heightCm: 150, activity: 'sedentary' }, 'gradualLoss');
ok('maintenance at or below floor: no loss goal', !g.available, g);
g = H.energyGoal({ age: 70, sex: 'female', weightKg: 60, heightCm: 155, activity: 'light' }, 'gradualLoss');
ok('loss goal never above maintenance', !g.available || g.target < g.tdee.value, g);
g = H.energyGoal({ age: 60, sex: 'female', weightKg: 60, heightCm: 152, activity: 'sedentary' }, 'gradualLoss');
ok('never below female floor', g.available && g.target >= 1200, g);
g = H.energyGoal({ age: 40, sex: 'male', weightKg: 60, heightCm: 160, activity: 'sedentary' }, 'gradualLoss');
ok('never below male floor', g.available && g.target >= 1500, g);
ok('under 18 refused', !H.energyGoal({ ...adultF, age: 16 }, 'maintain').available);
ok('pregnancy: no energy target', !H.energyGoal({ ...adultF, considerations: { pregnant: true } }, 'maintain').available);
ok('eating disorder: no energy target', !H.energyGoal({ ...adultF, considerations: { eatingDisorder: true } }, 'maintain').available);
ok('kidney disease: no energy target', !H.energyGoal({ ...adultF, considerations: { kidney: true } }, 'maintain').available);
ok('diabetes meds: maintain allowed', H.energyGoal({ ...adultF, considerations: { diabetesMeds: true } }, 'maintain').available);
ok('diabetes meds: no weight-loss goal', !H.energyGoal({ ...adultF, considerations: { diabetesMeds: true } }, 'gradualLoss').available);
const tl = H.goalTimeline(90, 80, 2);
ok('timeline caps unsafe rate', tl.capped && tl.ratePerWeekKg === 0.5 && tl.weeks === 20, tl);

// ---- reference targets
const T = H.targets({ age: 30, sex: 'female', weightKg: 70 }, 2000);
ok('fiber 14 g/1000 kcal', T.fiber.min === 28);
ok('sodium 2300', T.sodium.max === 2300);
ok('added sugar < 10% kcal', T.addedSugars.max === 50);
ok('sat fat < 10% kcal', T.satFat.max === 22);
ok('protein RDA', T.protein.min === 56);
ok('iron women 19-50', T.iron.min === 18);
ok('iron women 51+', H.targets({ age: 55, sex: 'female' }, 1800).iron.min === 8);
ok('calcium women 51+', H.targets({ age: 55, sex: 'female' }, 1800).calcium.min === 1200);
ok('vit D 71+', H.targets({ age: 75, sex: 'male' }, 1800).vitD.min === 20);
ok('fluid restriction disables water goal', H.targets({ age: 50, considerations: { fluidRestriction: true } }, 2000).water.disabled === true);

// ---- nutrition math: unknown values are never zero
const shrimp = food('shrimp');
ok('USDA leaves shrimp fiber unknown', shrimp.per100g.fiber === null);
const s = H.scale(shrimp.per100g, 150);
ok('scaled unknown stays null', s.fiber === null);
ok('scaling is linear', near(s.protein, shrimp.per100g.protein * 1.5, 0.001));
const tot = H.sum([s, H.scale(food('rice-white').per100g, 100)]);
ok('partial coverage flagged', tot.coverage.fiber.partial === true && tot.total.fiber !== null);
ok('all-unknown is null', H.sum([H.scale({}, 100)]).total.kcal === null);
ok('zero grams gives zero', H.scale(food('banana').per100g, 0).kcal === 0);

// ---- food database integrity
ok('76 foods', FOODS.length === 76, FOODS.length);
ok('every food has a USDA source id', FOODS.every(f => Number.isInteger(f.source.fdcId) && /^https:\/\/fdc\.nal\.usda\.gov\//.test(f.source.url)));
ok('allergen keys are known', FOODS.every(f => f.allergens.every(a => H.MAJOR_ALLERGENS.includes(a) || a === 'gluten')));
ok('no negative nutrient', FOODS.every(f => Object.values(f.per100g).every(v => v === null || v >= 0)));
ok('injera-usda is flagged as buckwheat', /buckwheat/.test(food('injera-usda').note));
ok('teff matches USDA 367 kcal/100 g', food('teff-grain').per100g.kcal === 367);

// ---- dishes
const dishes = H.buildDishes(DISHES, FOODS);
const D = id => dishes.find(d => d.id === id);
ok('all dishes resolve completely', dishes.every(d => d.ingredientsComplete), dishes.filter(d => !d.ingredientsComplete).map(d => d.id));
ok('dish ids unique', new Set(DISHES.map(d => d.id)).size === DISHES.length);
ok('every traditional dish has culture, steps and assumptions', DISHES.filter(d => d.category !== 'Everyday').every(d => d.culture && d.steps && d.steps.length && Array.isArray(d.assumptions)));
ok('teff injera has no wheat', !D('injera-teff').allergens.includes('wheat'));
ok('blended injera contains wheat and gluten', D('injera-blend').allergens.includes('wheat') && D('injera-blend').allergens.includes('gluten'));
ok('doro wat: milk (kibbeh) and egg', D('doro-wat').allergens.includes('milk') && D('doro-wat').allergens.includes('egg'));
ok('firfir inherits from injera', D('firfir').flatIngredients.some(x => x.key === 'teff-grain'));
ok('beyaynetu is plant-based', D('beyaynetu').plant === true);
ok('kitfo carries food-safety note', /160°F/.test(D('kitfo').safety));
const injera = D('injera-teff');
ok('teff injera serving = 500 g flour / 10', near(injera.perServing.kcal, 367 * 5 / 10, 0.5), injera.perServing.kcal);
ok('recipe yield changes per-100 g only', near(H.recipe([{ food: food('teff-grain'), grams: 100 }], { yieldGrams: 200 }).per100g.kcal, 183.5, 0.01));

// ---- allergen screening never says "safe"
let r = H.screen([D('doro-wat')], ['egg']);
ok('screen finds egg', r.status === 'contains' && r.contains.includes('egg'));
r = H.screen([D('misir-wat')], ['peanut']);
ok('not-found is not "safe"', r.status === 'not-found' && /not a guarantee/.test(r.message));
ok('cross-contact note shown', r.notes.some(n => /share/.test(n)));
r = H.screen([{ name: 'Mystery stew' }], ['milk']);
ok('unknown ingredients are unknown', r.status === 'unknown');
r = H.screenText('Teff flour, wheat flour, water, salt. May contain sesame.', ['wheat', 'sesame']);
ok('label text finds wheat', r.status === 'contains' && r.found.includes('wheat'));
ok('label precautionary statement surfaced', r.warnings.some(w => /may contain/.test(w)));
ok('empty label is unknown', H.screenText('', ['milk']).status === 'unknown');
ok('Amharic word matched', H.screenText('ቅቤ, ሽንኩርት', ['milk']).status === 'contains');

// ---- meal planner
let plan = H.mealPlan({ dishes, days: 7, energyKcal: 2000, allergens: ['milk', 'egg'], seed: 7 });
const used = plan.days.flatMap(d => Object.values(d.meals)).filter(Boolean).map(m => D(m.id));
ok('plan has 7 days', plan.days.length === 7);
ok('plan excludes declared allergens', used.every(d => !d.allergens.includes('milk') && !d.allergens.includes('egg')));
plan = H.mealPlan({ dishes, days: 14, patterns: ['fasting'], seed: 3 });
ok('fasting plan only plant-based', plan.days.flatMap(d => Object.values(d.meals)).filter(Boolean).every(m => D(m.id).plant));
ok('fasting plan explains it never skips meals', plan.warnings.some(w => /never suggests skipping meals/.test(w)));
plan = H.mealPlan({ dishes, days: 30, patterns: ['glutenFree'], allergens: ['peanut'], seed: 9 });
ok('30-day gluten-free plan', plan.days.length === 30 && plan.days.flatMap(d => Object.values(d.meals)).filter(Boolean).every(m => !D(m.id).allergens.includes('wheat') && !D(m.id).allergens.includes('gluten') && !D(m.id).allergens.includes('peanut')));
ok('oats are not offered as gluten-free (often processed with wheat)', D('oatmeal-banana').tags.includes('gluten-uncertain') && !H.PATTERNS.glutenFree(D('oatmeal-banana')));
ok('gluten-free plan never includes uncertain dishes', plan.days.flatMap(d => Object.values(d.meals)).filter(Boolean).every(m => !D(m.id).tags.includes('gluten-uncertain')));
ok('red meat dishes tagged', D('tibs').tags.includes('red-meat') && D('kitfo').tags.includes('red-meat') && !D('misir-wat').tags.includes('red-meat'));
ok('Mediterranean-style: no red meat, low saturated fat', !H.PATTERNS.mediterranean(D('tibs')) && !H.PATTERNS.mediterranean(D('doro-wat')) && H.PATTERNS.mediterranean(D('misir-wat')) && H.PATTERNS.mediterranean(D('salmon-plate')));
ok('Mediterranean-style: unknown saturated fat is excluded', !H.PATTERNS.mediterranean({ tags: [], perServing: { satFat: null } }));
plan = H.mealPlan({ dishes, days: 14, patterns: ['mediterranean'], seed: 4 });
ok('14-day Mediterranean-style plan fills every slot', plan.days.length === 14 && plan.days.every(d => Object.values(d.meals).every(Boolean)), plan.warnings);
ok('days capped at 30', H.mealPlan({ dishes, days: 400 }).days.length === 30);
ok('eating disorder: planner refuses', H.mealPlan({ dishes, profile: { considerations: { eatingDisorder: true } } }).ok === false);
const incomplete = dishes.map(d => d.id === 'shiro' ? { ...d, ingredientsComplete: false } : d);
ok('incomplete dish excluded when allergies declared', H.mealPlan({ dishes: incomplete, allergens: ['milk'], days: 30, seed: 2 }).excluded.some(e => e.id === 'shiro' && /incomplete/.test(e.reason)));
ok('no dish twice in one day', H.mealPlan({ dishes, days: 30, seed: 4 }).days.every(d => { const ids = Object.values(d.meals).filter(Boolean).map(m => m.id); return new Set(ids).size === ids.length; }));
ok('same seed, same plan', JSON.stringify(H.mealPlan({ dishes, seed: 5 }).days) === JSON.stringify(H.mealPlan({ dishes, seed: 5 }).days));
const low = H.mealPlan({ dishes: dishes.filter(d => d.id === 'buna' || d.id === 'gomen' || d.id === 'shai'), days: 2, energyKcal: 2000, profile: { sex: 'female' } });
ok('low-energy plan warns', low.warnings.some(w => /^2 days come out below 1,200 kcal/.test(w)), low.warnings);
const sized = H.mealPlan({ dishes, days: 30, energyKcal: 2000, patterns: ['fasting'], seed: 11 });
ok('with an energy target, coffee or tea never fills a meal slot', sized.days.every(d => Object.values(d.meals).every(m => !m || !['buna', 'shai'].includes(m.id))), sized.days.map(d => d.meals.snack && d.meals.snack.id));
ok('without an energy target, drinks can still appear as snacks', [1, 2, 3, 4, 5, 6].some(seed => H.mealPlan({ dishes, days: 30, patterns: ['fasting'], seed }).days.some(d => d.meals.snack && ['buna', 'shai'].includes(d.meals.snack.id))));
const groceries = H.groceryList(H.mealPlan({ dishes, days: 7, seed: 1 }), Object.fromEntries(dishes.map(d => [d.id, d])), Object.fromEntries(FOODS.map(f => [f.key, f])));
ok('grocery list aggregates', groceries.length > 5 && groceries.every(x => x.grams > 0));

// ---- insights, activity, sleep
const days = [1, 2, 3].map(() => ({ total: { kcal: 1800, fiber: 10, sodium: 3500, addedSugars: 20 } }));
const ins = H.insights(days, T);
ok('low fiber insight', ins.some(i => /fiber/.test(i.text)));
ok('high sodium insight', ins.some(i => /sodium/.test(i.text)));
ok('insights say not medical', ins.some(i => /not a medical finding/.test(i.text)));
ok('needs 3 days', H.insights(days.slice(0, 2), T)[0].text.includes('at least 3'));
ok('MET kcal', H.kcalFromMet(3.5, 70, 30) === 129);  // 3.5*3.5*70/200*30 = 128.6
const wk = H.weeklyActivity([{ type: 'walkingBrisk', minutes: 100, date: 'a' }, { type: 'running', minutes: 30, date: 'b' }, { type: 'strength', minutes: 20, date: 'c' }, { type: 'strength', minutes: 20, date: 'd' }]);
ok('WHO weekly: vigorous counts double, strength counted separately', wk.moderateEquivalentMin === 160 && wk.metsAerobicGoal && wk.metsStrengthGoal, wk);
ok('strength minutes are not aerobic minutes', H.weeklyActivity([{ type: 'strength', minutes: 200, date: 'a' }]).moderateEquivalentMin === 0);
ok('light activity (stretching) is not counted as moderate', H.weeklyActivity([{ type: 'stretching', minutes: 60, date: 'a' }]).moderateEquivalentMin === 0);
ok('sleep across midnight', H.sleepHours('22:30', '06:45') === 8.25);
ok('sleep bad input', H.sleepHours('late', '7') === null);

ok('goal timeline: underweight goal refused', H.goalTimeline(70, 45, 0.5, 170).refused === true);
ok('goal timeline: 5 kg at 0.5 kg a week is 10 weeks', H.goalTimeline(80, 75, 0.5, 175).weeks === 10);
ok('goal timeline: faster rates are capped', H.goalTimeline(80, 75, 2, 175).weeks === 10 && H.goalTimeline(80, 75, 2, 175).capped === true);
ok('goal timeline: gain is flagged, not planned', H.goalTimeline(60, 65, 0.5, 170).gain === true && H.goalTimeline(60, 65, 0.5, 170).weeks === 0);

// ---- progress over time (the My progress view)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok('three 7-day windows, oldest first, the last ending on the given day', same(H.dayWindows('2026-12-04', 3, 7),
  [{ start: '2026-11-14', end: '2026-11-20' }, { start: '2026-11-21', end: '2026-11-27' }, { start: '2026-11-28', end: '2026-12-04' }]), H.dayWindows('2026-12-04', 3, 7));
ok('two 30-day windows: the last 30 days and the 30 days before', same(H.dayWindows('2026-12-04', 2, 30), [{ start: '2026-10-06', end: '2026-11-04' }, { start: '2026-11-05', end: '2026-12-04' }]), H.dayWindows('2026-12-04', 2, 30));
ok('windows cross the end of daylight saving time without losing a day', same(H.dayWindows('2026-11-03', 1, 7), [{ start: '2026-10-28', end: '2026-11-03' }]), H.dayWindows('2026-11-03', 1, 7));
ok('windows cross a new year and a leap day', H.dayWindows('2027-01-02', 1, 7)[0]?.start === '2026-12-27' && H.dayWindows('2028-03-01', 1, 2)[0]?.start === '2028-02-29');
ok('no windows for a date that is not a date', H.dayWindows('2026-13-45', 2, 7).length === 0 && H.dayWindows('soon', 2, 7).length === 0);

const week = { start: '2026-11-28', end: '2026-12-04' };
const rec = {
  activity: [{ date: '2026-11-27', type: 'running', minutes: 60 }, { date: '2026-11-28', type: 'walkingBrisk', minutes: 30 }, { date: '2026-12-01', type: 'running', minutes: 20 },
    { date: '2026-12-02', type: 'strength', minutes: 20 }, { date: '2026-12-03', type: 'walkingModerate', minutes: null, steps: 6000 }, { date: '2026-12-05', type: 'walkingBrisk', minutes: 45 }],
  sleep: { '2026-11-27': { bed: '23:00', wake: '07:00' }, '2026-11-28': { bed: '22:30', wake: '06:30' }, '2026-11-30': { bed: '00:30', wake: '06:30' }, '2026-12-04': { bed: '23:00', wake: '06:00' } },
  water: { '2026-11-28': 1000, '2026-11-29': 0, '2026-12-01': 2000, '2026-12-06': 5000 },
  diary: { '2026-11-20': [{ nutrients: { kcal: 9999, fiber: 99, sodium: 9999 } }], '2026-11-29': [{ nutrients: { kcal: 500, fiber: 5, sodium: null } }, { nutrients: { kcal: 300, fiber: null, sodium: 400 } }],
    '2026-12-02': [{ nutrients: { kcal: 1000, fiber: 10, sodium: 1000 } }], '2026-12-03': [{ nutrients: { kcal: 200, fiber: null, sodium: null } }], '2026-12-04': [] },
  weights: [{ date: '2026-11-20', kg: 80 }, { date: '2026-11-29', kg: 79 }, { date: '2026-12-03', kg: 78.5 }]
};
const ps = H.periodSummary(week, rec);
ok('period length in days', ps.days === 7 && ps.start === '2026-11-28' && ps.end === '2026-12-04', ps);
ok('activity in the window only: vigorous minutes count double, strength days apart, steps added up', same(ps.activity, { minutes: 70, perWeek: 70, strengthDays: 1, entries: 4, steps: 6000 }), ps.activity);
ok('sleep: average of the nights logged (8, 6 and 7 hours)', ps.sleep && ps.sleep.nights === 3 && near(ps.sleep.avgHours, 7, 1e-9), ps.sleep);
ok('water: average of the days with water logged; a day at 0 and unlogged days are left out', same(ps.water, { avgMl: 1500, days: 2 }), ps.water);
ok('food: days with entries only; an empty day is not a logged day', ps.food.days === 3, ps.food);
ok('food: average calories per logged day', near(ps.food.avg.kcal, 2000 / 3, 1e-9) && ps.food.partial.kcal === false, ps.food);
ok('food: a day where no food reports fiber is left out of the fiber average, not counted as 0 g', near(ps.food.avg.fiber, 7.5, 1e-9) && ps.food.partial.fiber === true, ps.food);
ok('food: sodium averaged over the days that report it, marked partial', near(ps.food.avg.sodium, 700, 1e-9) && ps.food.partial.sodium === true, ps.food);
ok('weight: weigh-ins in the window only', ps.weight && ps.weight.count === 2 && near(ps.weight.avgKg, 78.75, 1e-9) && ps.weight.first.kg === 79 && ps.weight.last.kg === 78.5, ps.weight);
const empty = H.periodSummary({ start: '2026-10-01', end: '2026-10-07' }, rec);
ok('a period with nothing logged is reported as not logged, never as zero', empty.activity === null && empty.sleep === null && empty.water === null && empty.weight === null && empty.food.days === 0 && empty.food.avg.kcal === null && empty.food.avg.fiber === null, empty);
ok('activity per week over 30 days (the Nov 27 run is inside this window: 120 + 30 + 40 minutes)', near(H.periodSummary({ start: '2026-11-05', end: '2026-12-04' }, rec).activity?.perWeek ?? null, 190 * 7 / 30, 1e-9));
ok('a summary with no records at all', H.periodSummary(week, {}).activity === null && H.periodSummary(week, {}).food?.days === 0);
ok('food keys can be chosen', Object.keys(H.periodSummary(week, rec, ['protein']).food?.avg || {}).join() === 'protein');

const weekly = kgs => kgs.map((kg, i) => ({ date: ['2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04'][i], kg }));
const twelve = { start: '2026-09-12', end: '2026-12-04' };
const t1 = H.weightTrend(weekly([90, 89, 88, 87]), twelve);
ok('weight trend: change from the first to the last weigh-in', t1?.points?.length === 4 && t1.first.kg === 90 && t1.last.kg === 87 && t1.changeKg === -3 && t1.spanDays === 21, t1);
ok('weight trend: weekly rate from all weigh-ins (1 kg a week)', near(t1?.ratePerWeekKg ?? null, -1, 1e-9), t1);
ok('losing 1 kg (2.2 lb) a week is flagged as faster than gradual loss', t1?.fastLoss === true);
ok('losing 0.5 kg (1.1 lb) a week is not flagged', H.weightTrend(weekly([90, 89.5, 89, 88.5]), twelve)?.fastLoss === false);
ok('losing 0.9 kg (just under 2 lb) a week is not flagged', H.weightTrend(weekly([90, 89.1, 88.2, 87.3]), twelve)?.fastLoss === false);
ok('gaining is never flagged as fast loss', H.weightTrend(weekly([80, 81, 82, 83]), twelve)?.fastLoss === false);
const drop = H.weightTrend([{ date: '2026-12-01', kg: 80 }, { date: '2026-12-04', kg: 78 }], twelve);
ok('two weigh-ins a few days apart give a change but no weekly rate and no flag', drop?.changeKg === -2 && drop.ratePerWeekKg === null && drop.fastLoss === false, drop);
ok('three weigh-ins over 13 days give no weekly rate', H.weightTrend([{ date: '2026-11-21', kg: 80 }, { date: '2026-11-27', kg: 79 }, { date: '2026-12-04', kg: 77 }], twelve)?.ratePerWeekKg === null);
const blip = H.weightTrend([{ date: '2026-11-19', kg: 80 }, { date: '2026-11-26', kg: 80 }, { date: '2026-12-03', kg: 80 }, { date: '2026-12-04', kg: 77.5 }], twelve);
ok('one low weigh-in at the end does not set the rate (least-squares slope, -15/146 kg a day)', near(blip?.ratePerWeekKg ?? null, -15 / 146 * 7, 1e-9) && blip.fastLoss === false, blip);
const mixed = H.weightTrend([{ date: '2026-12-03', kg: 70 }, { date: '2026-08-01', kg: 99 }, { date: '2026-11-01', kg: 71 }, { date: '2026-12-09', kg: 50 }], twelve);
ok('weight trend: only weigh-ins in the window, sorted by date', same(mixed?.points, [{ date: '2026-11-01', kg: 71 }, { date: '2026-12-03', kg: 70 }]) && mixed.changeKg === -1, mixed);
ok('one weigh-in: no change yet', H.weightTrend([{ date: '2026-12-01', kg: 70 }], twelve)?.changeKg === null);
ok('no weigh-ins in the window: no trend', H.weightTrend([{ date: '2026-01-01', kg: 70 }], twelve) === null && H.weightTrend([], twelve) === null);
// ---- progress charts (health-charts.js): numbers in, SVG markup out
// Elements of an SVG string with a given class: { tag, a: attributes, text }.
const parts = (svg, cls) => [...svg.matchAll(/<(\w+)\b([^>]*?)\/?>(?:([^<]*)<\/\1>)?/g)]
  .map(m => ({ tag: m[1], a: Object.fromEntries([...m[2].matchAll(/([\w:-]+)="([^"]*)"/g)].map(x => [x[1], x[2]])), text: m[3] || '' }))
  .filter(t => (t.a.class || '').split(' ').includes(cls));
const labelBox = (t, px) => { const w = t.text.length * px * 0.6, x = +t.a.x, anchor = t.a['text-anchor'] || 'start'; return anchor === 'middle' ? [x - w / 2, x + w / 2] : anchor === 'end' ? [x - w, x] : [x, x + w]; };
const W12 = ['Sep 18', 'Sep 25', 'Oct 2', 'Oct 9', 'Oct 16', 'Oct 23', 'Oct 30', 'Nov 6', 'Nov 13', 'Nov 20', 'Nov 27', 'Dec 4'];
const minutes = [30, null, 0, 150, 200, 90, 120, 60, null, 45, 180, 140];
const colOpts = { width: 320, fontPx: 12, points: W12.map((label, i) => ({ label, value: minutes[i] })), ref: { value: 150, label: '150 (WHO)' } };
const col = HC.columns(colOpts);
const bars = parts(col, 'mh-bar'), hits = parts(col, 'mh-hit'), base = parts(col, 'mh-base')[0];
ok('a column for each week with minutes; none for a week with nothing logged or with 0 minutes', same(bars.map(b => +b.a['data-mark']), [0, 3, 4, 5, 6, 7, 9, 10, 11]), bars.map(b => b.a['data-mark']));
ok('one hover and focus area per week, side by side across the whole plot', hits.length === 12 && hits.every((h, i) => i === 0 || near(+h.a.x, +hits[i - 1].a.x + +hits[i - 1].a.width, 0.11)) && near(+hits[11].a.x + +hits[11].a.width, 320 - 8, 0.11), hits.map(h => [h.a.x, h.a.width]));
ok('columns grow from one baseline in proportion to the values (200 and 60 minutes)', base && near((+base.a.y1 - +hits[4].a['data-y']) / (+base.a.y1 - +hits[7].a['data-y']), 200 / 60, 0.02), [base, hits[4], hits[7]]);
ok('a week with nothing logged anchors its tooltip at the baseline', base && hits[1].a['data-y'] === base.a.y1);
const band = parts(col, 'mh-band')[0];
ok('a hidden band, drawn behind the columns, can mark the week being read (even one with nothing logged)', band && band.tag === 'rect' && band.a.visibility === 'hidden' && col.indexOf('class="mh-band"') < col.indexOf('class="mh-bar"'), band);
const refLine = parts(col, 'mh-ref')[0], grids = parts(col, 'mh-grid');
ok('the scale reaches past the reference line, so it is always drawn inside the chart', refLine && grids.length >= 1 && +refLine.a.y1 > Math.min(...grids.map(g => +g.a.y1)) && +refLine.a.y1 < +base.a.y1, [refLine, grids.map(g => g.a.y1)]);
const lowRef = HC.columns(Object.assign({}, colOpts, { points: W12.map(label => ({ label, value: 10 })) })), lowLine = parts(lowRef, 'mh-ref')[0];
ok('small values still show the reference line inside the chart', lowLine && +lowLine.a.y1 > Math.min(...parts(lowRef, 'mh-grid').map(g => +g.a.y1)) - 0.01);
ok('the newest week is labeled on the axis and with its value', parts(col, 'mh-xlab').some(t => t.text === 'Dec 4') && same(parts(col, 'mh-val').map(t => t.text), ['140']), parts(col, 'mh-val'));
for (const width of [272, 320, 700]) {
  const c = HC.columns(Object.assign({}, colOpts, { width })), xl = parts(c, 'mh-xlab').map(t => labelBox(t, 12)).sort((a, b) => a[0] - b[0]);
  ok('axis labels do not overlap at ' + width + 'px', xl.length >= 3 && xl.every((b, i) => i === 0 || b[0] >= xl[i - 1][1] + 4), xl);
  const all = [...c.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map(m => labelBox({ a: Object.fromEntries([...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(x => [x[1], x[2]])), text: m[2] }, 12));
  ok('every label stays inside the chart at ' + width + 'px', all.length >= 8 && all.every(([a, b]) => a >= -0.5 && b <= width + 0.5), all.filter(([a, b]) => a < -0.5 || b > width + 0.5));
}
ok('chart markup has no inline styles, scripts or event handlers (the Content Security Policy would block them)', col.includes('<svg') && !/style=|<script|\son\w+=/i.test(col));
ok('chart labels are escaped', HC.columns(Object.assign({}, colOpts, { points: [{ label: '<b onmouseover=x>', value: 5 }] })).includes('&lt;b onmouseover=x&gt;') && !HC.columns(Object.assign({}, colOpts, { points: [{ label: '<b>', value: 5 }] })).includes('<b>'));
const none = HC.columns(Object.assign({}, colOpts, { points: W12.map(label => ({ label, value: null })) }));
ok('nothing logged at all: no columns, but the axis and hover areas stay', parts(none, 'mh-bar').length === 0 && parts(none, 'mh-hit').length === 12 && parts(none, 'mh-val').length === 0);
ok('the chart is hidden from screen readers (the summary and the table carry the values)', /^<svg\b[^>]*aria-hidden="true"/.test(col));

const lb = [150.2, 150.6, 150.4, 149.8, 149.9];
const ln = HC.line({ width: 320, fontPx: 12, xMax: 83, minSpan: 10, points: lb.map((value, i) => ({ x: i * 14, value, label: 'w' + i })), xTicks: [{ x: 0, label: 'Sep 12' }, { x: 83, label: 'Dec 4' }] });
const path = parts(ln, 'mh-line')[0];
ok('a weight line through every weigh-in', path && (path.a.d.match(/[ML]/g) || []).length === 5, path);
ok('a dot on each weigh-in when there are few', parts(ln, 'mh-dot').length === 5);
const many = HC.line({ width: 320, fontPx: 12, xMax: 83, minSpan: 10, points: Array.from({ length: 30 }, (_, i) => ({ x: i * 2, value: 150 + (i % 3), label: 'd' + i })) });
ok('only the newest weigh-in gets a dot when there are many', parts(many, 'mh-dot').length === 1 && parts(many, 'mh-hit').length === 30);
const yt = parts(ln, 'mh-tick').map(t => Number(t.text));
ok('the weight scale spans at least 10 units, so small day-to-day changes do not look dramatic', yt.length >= 2 && yt.every(Number.isFinite) && Math.max(...yt) - Math.min(...yt) >= 10, yt);
ok('the newest weigh-in is labeled with its value', same(parts(ln, 'mh-val').map(t => t.text), ['149.9']));
const lhits = parts(ln, 'mh-hit');
ok('one hover area per weigh-in, splitting the space between neighbors', lhits.length === 5 && lhits.every((h, i) => i === 0 || near(+h.a.x, +lhits[i - 1].a.x + +lhits[i - 1].a.width, 0.11)), lhits.map(h => [h.a.x, h.a.width]));
const one = HC.line({ width: 320, fontPx: 12, xMax: 83, minSpan: 10, points: [{ x: 40, value: 70, label: 'only' }] });
ok('one weigh-in: a dot and no line', parts(one, 'mh-line').length === 0 && parts(one, 'mh-dot').length === 1);
ok('weight chart markup has no inline styles or scripts', [ln, many, one].every(x => x.includes('<svg')) && !/style=|<script|\son\w+=/i.test(ln + many + one));
console.log(`health engine: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
