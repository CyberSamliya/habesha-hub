// Unit tests for health-engine.js, health-foods-data.js and health-recipes.js (synthetic data only).
//   node tools/test-health-engine.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const H = require('../health-engine.js');
const FOODS = require('../health-foods-data.js').foods;
const DISHES = require('../health-recipes.js');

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
console.log(`health engine: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
