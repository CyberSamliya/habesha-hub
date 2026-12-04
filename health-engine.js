/* Habesha Health & Wellness Center: calculation engine.
 * Pure functions only: no storage, no network, no DOM. Used by my-health.js in the browser
 * and by tools/test-health-engine.mjs in Node. Every formula and reference value cites its
 * source in docs/health/CALCULATIONS.md. Outputs are estimates for adults (18+), never
 * clinical measurements.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HHHealth = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LB_PER_KG = 2.2046226218, CM_PER_IN = 2.54;
  const round = (x, d = 0) => (x === null || x === undefined || !Number.isFinite(x)) ? null : Math.round(x * 10 ** d) / 10 ** d;
  const num = x => (typeof x === 'number' && Number.isFinite(x)) ? x : (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : null);

  // ------------------------------------------------------------------ units
  const units = {
    lbToKg: lb => num(lb) === null ? null : num(lb) / LB_PER_KG,
    kgToLb: kg => num(kg) === null ? null : num(kg) * LB_PER_KG,
    ftInToCm: (ft, inch) => (num(ft) === null && num(inch) === null) ? null : ((num(ft) || 0) * 12 + (num(inch) || 0)) * CM_PER_IN,
    cmToFtIn: cm => { const t = num(cm) / CM_PER_IN; return { ft: Math.floor(t / 12), in: round(t - Math.floor(t / 12) * 12, 1) }; },
    ozToMl: oz => num(oz) === null ? null : num(oz) * 29.5735,
    mlToOz: ml => num(ml) === null ? null : num(ml) / 29.5735,
    ozToG: oz => num(oz) === null ? null : num(oz) * 28.3495
  };

  // ------------------------------------------------------------------ profile checks
  // The personalized tools are for adults 18+. Some situations change energy and nutrient needs so much
  // that general formulas should not set targets; we show education and suggest a professional instead.
  const SPECIAL = {
    pregnant: 'Pregnancy changes energy and nutrient needs. Please plan meals with your prenatal care provider or a registered dietitian.',
    breastfeeding: 'Breastfeeding changes energy and fluid needs. Please ask your health care provider or a registered dietitian for personal targets.',
    eatingDisorder: 'Calorie targets and weight tracking can be harmful during or after an eating disorder. Calorie and weight features stay off; please work with your care team.',
    kidney: 'Kidney disease can require specific limits on protein, potassium, phosphorus, sodium and fluids. Please follow the plan from your kidney care team.',
    diabetesMeds: 'If you take insulin or other diabetes medicines, changes in food or fasting can cause low blood sugar. Please plan changes with your health care provider.',
    fluidRestriction: 'You told us you have a fluid limit from a clinician. Water goals are turned off; follow your clinician\'s limit.',
    under18: 'The personal tools are for adults 18 and older. Families can use the general education pages.'
  };

  function validateProfile(p) {
    const errors = [], cautions = [];
    const age = num(p.age), h = num(p.heightCm), w = num(p.weightKg);
    if (age === null) errors.push('Age is needed for energy estimates.');
    else if (age < 18) errors.push(SPECIAL.under18);
    else if (age > 110) errors.push('Please check the age you entered.');
    if (h !== null && (h < 120 || h > 230)) errors.push('Please check your height.');
    if (w !== null && (w < 30 || w > 300)) errors.push('Please check your weight.');
    for (const k of ['pregnant', 'breastfeeding', 'eatingDisorder', 'kidney', 'diabetesMeds', 'fluidRestriction']) if (p.considerations && p.considerations[k]) cautions.push({ key: k, text: SPECIAL[k] });
    return { ok: errors.length === 0, errors, cautions };
  }
  const blocksEnergyTargets = p => !!(p.considerations && (p.considerations.pregnant || p.considerations.breastfeeding || p.considerations.eatingDisorder || p.considerations.kidney));
  const blocksWeightLoss = p => blocksEnergyTargets(p) || !!(p.considerations && p.considerations.diabetesMeds);

  // ------------------------------------------------------------------ calculators
  // BMI = kg / m^2. CDC adult categories. BMI does not measure body fat and is less accurate for
  // athletes, older adults and some ethnic groups.
  function bmi(weightKg, heightCm) {
    const w = num(weightKg), h = num(heightCm);
    if (w === null || h === null || h <= 0) return null;
    // Categorize the value as shown (one decimal), as the CDC calculator does, so 24.96 shows as 25.0 Overweight.
    const v = round(w / ((h / 100) ** 2), 1);
    const category = v < 18.5 ? 'Underweight' : v < 25 ? 'Healthy weight' : v < 30 ? 'Overweight' : 'Obesity';
    return { value: v, category };
  }

  // Mifflin-St Jeor (Mifflin et al., Am J Clin Nutr 1990;51:241-7).
  // sex: 'male' | 'female' are the two equations; 'unspecified' averages them and says so.
  function bmrMifflin({ weightKg, heightCm, age, sex }) {
    const w = num(weightKg), h = num(heightCm), a = num(age);
    if (w === null || h === null || a === null) return null;
    const base = 10 * w + 6.25 * h - 5 * a;
    const male = base + 5, female = base - 161;
    if (sex === 'male') return { value: round(male), equation: 'Mifflin-St Jeor (male)' };
    if (sex === 'female') return { value: round(female), equation: 'Mifflin-St Jeor (female)' };
    return { value: round((male + female) / 2), equation: 'Mifflin-St Jeor (average of both equations; choose a physiological sex for a closer estimate)' };
  }

  // Common activity multipliers applied to BMR (used widely in dietetics practice; approximate).
  const ACTIVITY = {
    sedentary: { factor: 1.2, label: 'Mostly sitting, little exercise' },
    light: { factor: 1.375, label: 'Light activity 1 to 3 days a week' },
    moderate: { factor: 1.55, label: 'Moderate activity 3 to 5 days a week' },
    active: { factor: 1.725, label: 'Hard activity 6 to 7 days a week' },
    veryActive: { factor: 1.9, label: 'Physical job plus hard training' }
  };
  function tdee(bmrValue, activity) {
    const b = num(bmrValue), a = ACTIVITY[activity];
    if (b === null || !a) return null;
    return { value: round(b * a.factor), low: round(b * a.factor * 0.9), high: round(b * a.factor * 1.1), factor: a.factor };
  }

  // Safety floors for any energy goal the tool suggests. Below these, nutrient needs are hard to meet
  // without supervision. They are the lower ends of the 2013 AHA/ACC/TOS guideline ranges (1,200 to 1,500 kcal
  // for women, 1,500 to 1,800 for men); see docs/health/CALCULATIONS.md.
  const FLOOR = { female: 1200, male: 1500, unspecified: 1500 };
  const MAX_DEFICIT = 500;             // kcal/day, about 0.5 kg (1 lb) a week
  const MAX_LOSS_KG_WEEK = 0.5;        // the tool never suggests faster than about 1 lb a week

  function energyGoal(profile, goal) {
    const v = validateProfile(profile);
    if (!v.ok) return { available: false, reasons: v.errors };
    if (blocksEnergyTargets(profile)) return { available: false, reasons: v.cautions.map(c => c.text) };
    const b = bmrMifflin(profile); const t = b && tdee(b.value, profile.activity || 'sedentary');
    if (!t) return { available: false, reasons: ['Height, weight, age and activity level are needed for an energy estimate.'] };
    const floor = FLOOR[profile.sex] || FLOOR.unspecified;
    let target = t.value, note = 'Estimated energy to maintain your current weight.';
    if (goal === 'gradualLoss') {
      if (blocksWeightLoss(profile)) return { available: false, reasons: v.cautions.map(c => c.text) };
      const b2 = bmi(profile.weightKg, profile.heightCm);
      if (b2 && b2.value < 18.5) return { available: false, reasons: ['Your BMI is in the underweight range, so the tool will not suggest weight loss. Please talk with a health care provider.'] };
      if (t.value <= floor) return { available: false, reasons: ['Your estimated energy needs are already near the lowest level this tool will suggest, so it will not set a weight-loss goal. A registered dietitian can help you plan safely.'] };
      target = Math.max(t.value - MAX_DEFICIT, floor);
      note = target === floor && t.value - MAX_DEFICIT < floor
        ? 'A gradual goal near the minimum this tool will suggest (' + floor + ' kcal). For more change, please work with a professional.'
        : 'About 500 kcal below maintenance, for gradual change of up to about 0.5 kg (1 lb) a week.';
    }
    return { available: true, bmr: b, tdee: t, target: round(target), floor, note, estimate: true };
  }

  // Weeks to reach a weight goal at a safe rate. Never faster than MAX_LOSS_KG_WEEK, and no plan for a goal
  // in the underweight BMI range (when height is given). Weight gain is out of scope (refer to a dietitian).
  function goalTimeline(currentKg, goalKg, ratePerWeekKg, heightCm) {
    const c = num(currentKg), g = num(goalKg), r = Math.min(num(ratePerWeekKg) || MAX_LOSS_KG_WEEK, MAX_LOSS_KG_WEEK);
    if (c === null || g === null || g <= 0) return null;
    const gb = num(heightCm) ? bmi(g, heightCm) : null;
    if (gb && gb.value < 18.5) return { refused: true, reason: 'That goal is in the underweight BMI range, so the tool will not plan for it. Please talk with a health care provider.' };
    if (g >= c) return { weeks: 0, ratePerWeekKg: 0, gain: g > c };
    return { weeks: Math.ceil((c - g) / r), ratePerWeekKg: r, capped: (num(ratePerWeekKg) || 0) > MAX_LOSS_KG_WEEK };
  }

  // ------------------------------------------------------------------ reference targets
  // Dietary Reference Intakes (National Academies; NIH Office of Dietary Supplements fact sheets)
  // for adults 19+. 18-year-olds use the 19-30 values here (a simplification; documented).
  function targets(profile, energyKcal) {
    const age = num(profile.age) || 30, sex = profile.sex === 'male' ? 'male' : profile.sex === 'female' ? 'female' : 'unspecified';
    const pick = (m, f) => sex === 'male' ? m : sex === 'female' ? f : Math.max(m, f);
    const kcal = num(energyKcal), w = num(profile.weightKg);
    const T = {
      protein: { min: w ? round(0.8 * w) : null, unit: 'g', kind: 'RDA', basis: '0.8 g per kg body weight' },
      fiber: { min: kcal ? round(14 * kcal / 1000) : (age > 50 ? pick(30, 21) : pick(38, 25)), unit: 'g', kind: 'AI', basis: '14 g per 1,000 kcal' },
      sodium: { max: 2300, unit: 'mg', kind: 'CDRR', basis: 'Reduce intake if above 2,300 mg a day' },
      addedSugars: { max: kcal ? round(kcal * 0.10 / 4) : null, unit: 'g', kind: 'DGA', basis: 'Less than 10% of calories (2020-2025 DGA). The 2025-2030 DGA advise less still: no amount is recommended, under 10 g per meal.' },
      satFat: { max: kcal ? round(kcal * 0.10 / 9) : null, unit: 'g', kind: 'DGA', basis: 'Less than 10% of calories' },
      potassium: { min: pick(3400, 2600), unit: 'mg', kind: 'AI' },
      calcium: { min: sex === 'female' ? (age > 50 ? 1200 : 1000) : (age > 70 ? 1200 : 1000), unit: 'mg', kind: 'RDA' },
      iron: { min: sex === 'female' ? (age > 50 ? 8 : 18) : sex === 'male' ? 8 : (age > 50 ? 8 : 18), unit: 'mg', kind: 'RDA' },
      magnesium: { min: pick(age > 30 ? 420 : 400, age > 30 ? 320 : 310), unit: 'mg', kind: 'RDA' },
      zinc: { min: pick(11, 8), unit: 'mg', kind: 'RDA' },
      vitA: { min: pick(900, 700), unit: 'mcg RAE', kind: 'RDA' },
      vitC: { min: pick(90, 75), unit: 'mg', kind: 'RDA' },
      vitD: { min: age > 70 ? 20 : 15, unit: 'mcg', kind: 'RDA' },
      vitE: { min: 15, unit: 'mg', kind: 'RDA' },
      vitK: { min: pick(120, 90), unit: 'mcg', kind: 'AI' },
      folate: { min: 400, unit: 'mcg DFE', kind: 'RDA' },
      vitB12: { min: 2.4, unit: 'mcg', kind: 'RDA' },
      vitB6: { min: age > 50 ? pick(1.7, 1.5) : 1.3, unit: 'mg', kind: 'RDA' },
      thiamin: { min: pick(1.2, 1.1), unit: 'mg', kind: 'RDA' },
      riboflavin: { min: pick(1.3, 1.1), unit: 'mg', kind: 'RDA' },
      niacin: { min: pick(16, 14), unit: 'mg', kind: 'RDA' }
    };
    if (kcal) T.macros = {
      carbs: { low: round(kcal * 0.45 / 4), high: round(kcal * 0.65 / 4), unit: 'g', basis: '45 to 65% of calories, the AMDR' },
      fat: { low: round(kcal * 0.20 / 9), high: round(kcal * 0.35 / 9), unit: 'g', basis: '20 to 35% of calories, the AMDR' },
      protein: { low: round(kcal * 0.10 / 4), high: round(kcal * 0.35 / 4), unit: 'g', basis: '10 to 35% of calories, the AMDR' }
    };
    // Total water AI includes water from food (about 20%). Beverage estimate shown separately.
    T.water = (profile.considerations && profile.considerations.fluidRestriction)
      ? { disabled: true, reason: SPECIAL.fluidRestriction }
      : { totalMl: pick(3700, 2700), beveragesMl: pick(3000, 2200), kind: 'AI', basis: 'Total water from all drinks and foods; needs rise with heat and activity.' };
    return T;
  }

  // ------------------------------------------------------------------ nutrition math
  const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'addedSugars', 'fat', 'satFat', 'transFat', 'monoFat', 'polyFat', 'cholesterol',
    'sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'zinc', 'phosphorus', 'vitA', 'vitC', 'vitD', 'vitE', 'vitK', 'thiamin', 'riboflavin', 'niacin', 'vitB6', 'folate', 'vitB12', 'water', 'caffeine'];

  // Nutrients for `grams` of a food. null stays null (unknown), it is never turned into 0.
  function scale(per100g, grams) {
    const g = num(grams), out = {};
    for (const k of NUTRIENT_KEYS) { const v = per100g ? per100g[k] : null; out[k] = (v === null || v === undefined || g === null) ? null : v * g / 100; }
    return out;
  }

  // Sum a list of nutrient objects. For each nutrient, `known` counts items with a value; if any item
  // is unknown the total is a lower bound and is reported as partial.
  function sum(list) {
    const total = {}, coverage = {};
    for (const k of NUTRIENT_KEYS) {
      let s = 0, known = 0;
      for (const n of list) { const v = n && n[k]; if (v !== null && v !== undefined && Number.isFinite(v)) { s += v; known++; } }
      total[k] = known ? s : null;
      coverage[k] = { known, of: list.length, partial: known > 0 && known < list.length, unknown: known === 0 && list.length > 0 };
    }
    return { total, coverage };
  }

  // A recipe: [{ food: <food record>, grams }], cooked yield in grams (optional) and servings.
  // Returns totals for the whole pot, per serving and per 100 g of the cooked dish.
  function recipe(items, { yieldGrams = null, servings = 1 } = {}) {
    const parts = items.map(it => scale(it.food && it.food.per100g, it.grams));
    const { total, coverage } = sum(parts);
    const rawGrams = items.reduce((a, it) => a + (num(it.grams) || 0), 0);
    const cooked = num(yieldGrams) || rawGrams; const s = Math.max(1, num(servings) || 1);
    const per = f => Object.fromEntries(NUTRIENT_KEYS.map(k => [k, total[k] === null ? null : total[k] * f]));
    // Water changes with cooking; the other nutrients are assumed retained (no retention factors applied).
    return { total, coverage, rawGrams, cookedGrams: cooked, servings: s, perServing: per(1 / s), per100g: per(100 / cooked), servingGrams: cooked / s,
      assumptions: ['Nutrients are added from each ingredient; vitamin losses during cooking are not modeled.', yieldGrams ? 'Cooked weight entered: ' + round(cooked) + ' g.' : 'No cooked weight entered, so the raw ingredient weight is used.'] };
  }


  // ------------------------------------------------------------------ dishes
  // Resolve the dish library against the food database: nutrients per serving, allergens (union of
  // ingredients), plant-based flag and a flat ingredient list for grocery lists. A dish that names a
  // food missing from the database is marked ingredientsComplete=false, so allergy screening treats
  // it as unknown instead of safe.
  function buildDishes(dishes, foods) {
    const foodByKey = Object.fromEntries(foods.map(f => [f.key, f]));
    const byId = Object.fromEntries(dishes.map(d => [d.id, d]));
    const done = {};
    function resolve(id, stack = []) {
      if (done[id]) return done[id];
      if (stack.includes(id)) throw new Error('Recipe loop: ' + stack.concat(id).join(' > '));
      const d = byId[id]; if (!d) return null;
      const items = [], flat = []; const allergens = new Set(); let plant = true, complete = true;
      for (const ing of d.ingredients) {
        if (ing.dish) {
          const sub = resolve(ing.dish, stack.concat(id));
          if (!sub) { complete = false; continue; }
          items.push({ food: { name: sub.name, per100g: sub.per100g }, grams: ing.grams });
          sub.allergens.forEach(a => allergens.add(a)); plant = plant && sub.plant; complete = complete && sub.ingredientsComplete;
          const f = ing.grams / sub.yieldGrams; sub.flatIngredients.forEach(x => flat.push({ key: x.key, grams: x.grams * f }));
        } else {
          const food = foodByKey[ing.key];
          if (!food) { complete = false; continue; }
          items.push({ food, grams: ing.grams }); food.allergens.forEach(a => allergens.add(a)); plant = plant && food.plant;
          flat.push({ key: ing.key, grams: ing.grams });
        }
      }
      const r = recipe(items, { yieldGrams: d.yieldGrams, servings: d.servings });
      const out = Object.assign({}, d, { per100g: r.per100g, perServing: r.perServing, coverage: r.coverage, servingGrams: r.servingGrams,
        allergens: [...allergens], plant, ingredientsComplete: complete, flatIngredients: flat,
        ingredients: flat, kcalPerServing: r.perServing.kcal, fiberPerServing: r.perServing.fiber, sodiumPerServing: r.perServing.sodium,
        tags: (d.tags || []).concat(
          d.ingredients.some(i => i.key === 'honey') ? ['honey'] : [],
          flat.some(x => /^beef-/.test(x.key)) ? ['red-meat'] : [],
          // e.g. oats: naturally gluten-free but often processed with wheat, so not offered as gluten-free
          flat.some(x => foodByKey[x.key] && /processed with wheat/i.test(foodByKey[x.key].note || '')) ? ['gluten-uncertain'] : []) });
      out.ingredients = flat.map(x => ({ key: x.key, grams: x.grams }));
      done[id] = out; return out;
    }
    return dishes.map(d => resolve(d.id));
  }

  // ------------------------------------------------------------------ allergens
  const MAJOR_ALLERGENS = ['milk', 'egg', 'fish', 'shellfish', 'treenut', 'peanut', 'wheat', 'soy', 'sesame'];
  const ALLERGEN_LABEL = { milk: 'Milk', egg: 'Eggs', fish: 'Fish', shellfish: 'Crustacean shellfish', treenut: 'Tree nuts', peanut: 'Peanuts', wheat: 'Wheat', soy: 'Soybeans', sesame: 'Sesame', gluten: 'Gluten (wheat, barley, rye)' };
  // Words that suggest an allergen in a free-text ingredient list (packaged labels, custom foods).
  const ALLERGEN_WORDS = {
    milk: ['milk', 'butter', 'cream', 'cheese', 'whey', 'casein', 'yogurt', 'yoghurt', 'ghee', 'kibbeh', 'kibe', 'ayib', 'lactose', 'ቅቤ', 'ወተት', 'አይብ', 'እርጎ'],
    egg: ['egg', 'albumin', 'mayonnaise', 'እንቁላል'], fish: ['fish', 'salmon', 'tilapia', 'tuna', 'cod', 'anchovy', 'sardine', 'ዓሣ', 'አሳ'],
    shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'crayfish', 'crawfish'], treenut: ['almond', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut', 'macadamia', 'brazil nut', 'pine nut', 'coconut'],
    peanut: ['peanut', 'groundnut', 'arachis', 'ኦቾሎኒ'], wheat: ['wheat', 'flour', 'semolina', 'durum', 'spelt', 'farina', 'bread', 'ambasha', 'dabo', 'kita', 'ስንዴ', 'ዳቦ'],
    soy: ['soy', 'soya', 'tofu', 'edamame', 'lecithin'], sesame: ['sesame', 'tahini', 'benne', 'ሰሊጥ'],
    gluten: ['wheat', 'barley', 'rye', 'malt', 'kolo', 'beso', 'ገብስ']
  };

  // Screen foods or recipe items against a person's allergy list. Never returns "safe":
  // the best result is "no listed allergen found in the information we have".
  function screen(items, profileAllergens, { crossContact = true } = {}) {
    const wanted = new Set(profileAllergens || []); const contains = new Set(), unknown = [], mayContain = new Set(), notes = [];
    for (const it of items) {
      const f = it.food || it;
      if (!f || !Array.isArray(f.allergens)) { unknown.push(f && f.name || 'An ingredient'); continue; }
      f.allergens.forEach(a => { if (wanted.has(a)) contains.add(a); });
      if (f.note && /check the label|often processed|often contain/i.test(f.note)) notes.push(f.name + ': ' + f.note);
      if (f.mayContain) f.mayContain.forEach(a => { if (wanted.has(a)) mayContain.add(a); });
    }
    const status = contains.size ? 'contains' : unknown.length ? 'unknown' : mayContain.size ? 'may-contain' : 'not-found';
    const message = {
      contains: 'Contains ' + [...contains].map(a => ALLERGEN_LABEL[a] || a).join(', ') + ' from your allergy list.',
      unknown: 'We do not have complete ingredient information for: ' + unknown.join(', ') + '. Treat it as unknown and check with the maker or cook.',
      'may-contain': 'May contain ' + [...mayContain].map(a => ALLERGEN_LABEL[a] || a).join(', ') + ' through shared equipment or ingredients.',
      'not-found': 'No allergen from your list was found in the information we have. This is not a guarantee: recipes, brands and kitchens differ, and cross-contact can happen.'
    }[status];
    if (crossContact && wanted.size) notes.push('Restaurant and home kitchens often share pans, oil, butter and utensils. Ask how the food was prepared.');
    return { status, contains: [...contains], unknown, mayContain: [...mayContain], message, notes };
  }

  // Free-text label screening (ingredient lists from packages or custom foods).
  function screenText(text, profileAllergens) {
    const t = ' ' + String(text || '').toLowerCase() + ' ';
    const found = new Set();
    for (const a of profileAllergens || []) for (const w of (ALLERGEN_WORDS[a] || [a])) if (t.includes(w.toLowerCase())) { found.add(a); break; }
    const warnings = /may contain|processed in a facility|shared equipment|traces? of/i.test(text || '') ? ['The label has a precautionary "may contain" or shared-facility statement.'] : [];
    if (!String(text || '').trim()) return { status: 'unknown', found: [], warnings: ['No ingredient list entered. Treat allergens as unknown.'] };
    return { status: found.size ? 'contains' : 'not-found', found: [...found], warnings: warnings.concat(found.size ? [] : ['Word matching can miss ingredients with unusual names. Read the full label and the "Contains" statement.']) };
  }

  // ------------------------------------------------------------------ meal planner
  // Diet pattern checks on a dish: { tags: [...], allergens: [...], plant: bool }
  const PATTERNS = {
    balanced: () => true,
    vegetarian: d => d.tags.includes('vegetarian') || d.plant,
    vegan: d => d.plant,
    fasting: d => d.plant && !d.tags.includes('honey'),       // Ethiopian Orthodox fasting days: no animal products
    // Simplified, documented rule: no red meat and at most 5 g saturated fat per serving (little butter).
    mediterranean: d => !d.tags.includes('red-meat') && !!d.perServing && d.perServing.satFat !== null && d.perServing.satFat !== undefined && d.perServing.satFat <= 5,
    highFiber: d => (d.fiberPerServing || 0) >= 5,
    lowerSodium: d => d.sodiumPerServing !== null && d.sodiumPerServing <= 600,
    lactoseFree: d => !d.allergens.includes('milk'),
    glutenFree: d => !d.allergens.includes('wheat') && !d.allergens.includes('gluten') && !d.tags.includes('gluten-uncertain'),
    budget: d => d.tags.includes('budget')
  };

  // Deterministic pseudo-random so the same inputs give the same plan (testable).
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

  // dishes: [{ id, name, meal: ['breakfast'|'lunch'|'dinner'|'snack'], kcalPerServing, allergens, plant, tags, ... }]
  function mealPlan({ dishes, days = 7, energyKcal = null, patterns = ['balanced'], allergens = [], avoid = [], seed = 1, profile = {} }) {
    const refusals = [];
    if (profile.considerations && (profile.considerations.eatingDisorder)) refusals.push(SPECIAL.eatingDisorder);
    if (refusals.length) return { ok: false, refusals, days: [] };
    const d = Math.min(Math.max(1, Math.floor(num(days) || 7)), 30);
    const allergenSet = new Set(allergens);
    const excluded = [];
    const pool = dishes.filter(x => {
      if (!Array.isArray(x.allergens)) { excluded.push({ id: x.id, reason: 'ingredients unknown' }); return false; }
      if (allergenSet.size && x.ingredientsComplete === false) { excluded.push({ id: x.id, reason: 'ingredient list incomplete' }); return false; }
      const hit = x.allergens.find(a => allergenSet.has(a));
      if (hit) { excluded.push({ id: x.id, reason: 'contains ' + hit }); return false; }
      if (avoid.includes(x.id)) { excluded.push({ id: x.id, reason: 'you chose to avoid it' }); return false; }
      for (const p of patterns) if (PATTERNS[p] && !PATTERNS[p](x)) { excluded.push({ id: x.id, reason: 'does not fit ' + p }); return false; }
      return true;
    });
    const slots = ['breakfast', 'lunch', 'dinner', 'snack'];
    const share = { breakfast: 0.25, lunch: 0.32, dinner: 0.33, snack: 0.10 };
    const r = rng(seed); const plan = []; const missingSlots = new Set();
    for (let day = 0; day < d; day++) {
      const meals = {};
      for (const s of slots) {
        const options = pool.filter(x => x.meal.includes(s));
        if (!options.length) { missingSlots.add(s); meals[s] = null; continue; }
        // avoid repeating yesterday's choice when there is a choice
        const prev = plan[day - 1] && plan[day - 1].meals[s] && plan[day - 1].meals[s].id;
        const today = Object.values(meals).filter(Boolean).map(m => m.id);
        let choices = options.filter(x => x.id !== prev && !today.includes(x.id));
        if (!choices.length) choices = options.filter(x => !today.includes(x.id));
        if (!choices.length) choices = options;
        // With an energy target, prefer dishes that can reach at least half of this meal's share in 2 servings,
        // so a cup of coffee or tea does not stand in for a snack.
        if (energyKcal) { const filling = choices.filter(x => x.kcalPerServing && x.kcalPerServing * 2 >= energyKcal * share[s] / 2); if (filling.length) choices = filling; }
        const pick = choices[Math.floor(r() * choices.length)];
        let servings = 1;
        if (energyKcal && pick.kcalPerServing) servings = Math.min(2, Math.max(0.5, Math.round((energyKcal * share[s] / pick.kcalPerServing) * 2) / 2));
        meals[s] = { id: pick.id, name: pick.name, servings, kcal: pick.kcalPerServing ? round(pick.kcalPerServing * servings) : null };
      }
      const kcal = Object.values(meals).reduce((a, m) => a + (m && m.kcal ? m.kcal : 0), 0);
      plan.push({ day: day + 1, meals, kcal: round(kcal) });
    }
    const warnings = [];
    if (missingSlots.size) warnings.push('No dish matched your choices for: ' + [...missingSlots].join(', ') + '. Add your own foods or relax a filter.');
    if (energyKcal) {
      const floor = FLOOR[profile.sex] || FLOOR.unspecified;
      const low = plan.filter(p => p.kcal && p.kcal < floor);
      if (low.length) warnings.push((low.length === 1 ? '1 day comes' : low.length + ' days come') + ' out below ' + floor.toLocaleString('en-US') + ' kcal with the available dishes. Add snacks or larger portions; the plan is a starting point, not a prescription.');
    }
    if (patterns.includes('fasting')) warnings.push('Fasting days here mean meals without animal products. The tool never suggests skipping meals or long periods without food. If you have diabetes, are pregnant or take medicines, talk with your clinician and your priest about how to fast safely.');
    return { ok: true, days: plan, excluded, warnings, poolSize: pool.length };
  }

  // Grocery list from a plan: sums ingredient grams across planned servings.
  function groceryList(plan, dishById, foodByKey) {
    const totals = {};
    for (const day of plan.days) for (const m of Object.values(day.meals)) {
      if (!m) continue; const dish = dishById[m.id]; if (!dish || !dish.ingredients) continue;
      const per = m.servings / (dish.servings || 1);
      for (const ing of dish.ingredients) totals[ing.key] = (totals[ing.key] || 0) + ing.grams * per;
    }
    return Object.entries(totals).map(([key, g]) => ({ key, name: foodByKey[key] ? foodByKey[key].name : key, grams: Math.max(1, Math.ceil(g)), group: foodByKey[key] ? foodByKey[key].group : 'other' }))
      .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  }

  // ------------------------------------------------------------------ insights from logged days
  // Plain, non-diagnostic observations from at least 3 logged days.
  function insights(dayTotals, T) {
    const days = dayTotals.filter(d => d && d.total && d.total.kcal !== null);
    if (days.length < 3) return [{ kind: 'info', text: 'Log at least 3 days to see patterns.' }];
    const avg = k => { const v = days.map(d => d.total[k]).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const out = [];
    const fib = avg('fiber'), na = avg('sodium'), sug = avg('addedSugars');
    if (fib !== null && T.fiber.min && fib < T.fiber.min * 0.7) out.push({ kind: 'nudge', text: 'Your recorded fiber averages ' + round(fib) + ' g a day, below the reference of about ' + round(T.fiber.min) + ' g. Lentils, split peas, chickpeas, teff and vegetables are rich sources.' });
    if (na !== null && na > T.sodium.max) out.push({ kind: 'nudge', text: 'Your recorded sodium averages ' + round(na) + ' mg a day, above the 2,300 mg reference. Salt, bouillon, bread and restaurant dishes are common sources.' });
    if (sug !== null && T.addedSugars.max && sug > T.addedSugars.max) out.push({ kind: 'nudge', text: 'Recorded added sugar averages ' + round(sug) + ' g a day. Sweet drinks and sugar in tea and coffee add up quickly.' });
    out.push({ kind: 'info', text: 'These are patterns in what you logged, not a medical finding. Missing foods and unknown nutrient values make totals lower than real intake.' });
    return out;
  }

  // ------------------------------------------------------------------ activity
  // MET values from the Compendium of Physical Activities (Ainsworth et al. 2011; Herrmann et al. 2024).
  // dancing: 5.0 is a mid-range value between the Compendium's slow and fast social dancing entries, not one
  // specific entry. Re-check every value against the 2024 tables before launch (docs/health/CALCULATIONS.md).
  const MET = { walkingModerate: 3.5, walkingBrisk: 4.3, running: 8.0, cyclingLeisure: 5.8, strength: 3.5, stretching: 2.3, dancing: 5.0, soccer: 7.0, basketball: 6.5, housework: 3.3, gardening: 3.8 };
  const kcalFromMet = (met, kg, minutes) => (num(met) === null || num(kg) === null || num(minutes) === null) ? null : round(num(met) * 3.5 * num(kg) / 200 * num(minutes));
  // WHO 2020: 150-300 min moderate or 75-150 min vigorous per week (vigorous counts double), plus strength 2+ days.
  // Strength training is a separate recommendation, so its minutes count as strength days, not aerobic minutes.
  function weeklyActivity(entries) {
    let moderate = 0, strengthDays = new Set();
    for (const e of entries) {
      const m = num(e.minutes) || 0; const met = MET[e.type] || num(e.met) || 0;
      if (e.type === 'strength') { if (m > 0) strengthDays.add(e.date); continue; }
      if (met >= 6) moderate += 2 * m; else if (met >= 3) moderate += m;
    }
    return { moderateEquivalentMin: moderate, metsAerobicGoal: moderate >= 150, strengthDays: strengthDays.size, metsStrengthGoal: strengthDays.size >= 2 };
  }

  // ------------------------------------------------------------------ sleep
  function sleepHours(bed, wake) {
    const p = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
    const b = p(bed), w = p(wake); if (b === null || w === null) return null;
    let mins = w - b; if (mins <= 0) mins += 24 * 60; return round(mins / 60, 2);
  }

  // ------------------------------------------------------------------ progress over time
  // Dates are the person's own calendar days as 'YYYY-MM-DD'. The day math runs on UTC dates, so daylight
  // saving and time zones cannot shift a day. A day with nothing logged is unknown: averages count only the
  // days, nights or weigh-ins that were logged, and nothing missing is ever counted as zero.
  const DAY_MS = 864e5;
  const dayNum = iso => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return null; const t = Date.parse(iso + 'T00:00:00Z'); return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : Math.round(t / DAY_MS); };
  const dayIso = n => new Date(n * DAY_MS).toISOString().slice(0, 10);
  const mean = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  // `count` windows of `size` days, oldest first; the last one ends on `end` (both ends included).
  function dayWindows(end, count, size) {
    const e = dayNum(end); if (e === null) return [];
    return Array.from({ length: count }, (_, i) => { const last = e - (count - 1 - i) * size; return { start: dayIso(last - size + 1), end: dayIso(last) }; });
  }
  // One period's summary from the records the page keeps: diary { date: [entries] }, activity [entries],
  // sleep { date: { bed, wake } }, water { date: ml } and weights [{ date, kg }]. Food averages are per day with
  // food logged; a nutrient that no food reports on a day is left out of that day, and `partial` says so.
  function periodSummary(w, records, keys = ['kcal', 'fiber', 'sodium']) {
    const r = records || {}, s = dayNum(w && w.start), e = dayNum(w && w.end), inside = d => { const n = dayNum(d); return n !== null && n >= s && n <= e; };
    const days = s === null || e === null ? 0 : e - s + 1, dated = o => o && typeof o === 'object' ? Object.keys(o).filter(inside).sort() : [];
    const acts = (Array.isArray(r.activity) ? r.activity : []).filter(a => a && inside(a.date)), wk = weeklyActivity(acts);
    const steps = acts.map(a => num(a.steps)).filter(x => x !== null && x > 0);
    const nights = dated(r.sleep).map(d => r.sleep[d] ? sleepHours(r.sleep[d].bed, r.sleep[d].wake) : null).filter(h => h !== null);
    const drinks = dated(r.water).map(d => num(r.water[d])).filter(x => x !== null && x > 0);
    const totals = dated(r.diary).filter(d => Array.isArray(r.diary[d]) && r.diary[d].length).map(d => sum(r.diary[d].map(x => x && x.nutrients)));
    const food = { days: totals.length, avg: {}, partial: {} };
    for (const k of keys) { food.avg[k] = mean(totals.map(t => t.total[k]).filter(x => x !== null)); food.partial[k] = totals.some(t => t.coverage[k].partial || t.coverage[k].unknown); }
    const wts = (Array.isArray(r.weights) ? r.weights : []).filter(x => x && inside(x.date) && num(x.kg) !== null).sort((a, b) => dayNum(a.date) - dayNum(b.date));
    return { start: w.start, end: w.end, days,
      activity: acts.length ? { minutes: wk.moderateEquivalentMin, perWeek: wk.moderateEquivalentMin * 7 / days, strengthDays: wk.strengthDays, entries: acts.length, steps: steps.length ? steps.reduce((a, b) => a + b, 0) : null } : null,
      sleep: nights.length ? { avgHours: mean(nights), nights: nights.length } : null,
      water: drinks.length ? { avgMl: mean(drinks), days: drinks.length } : null,
      food,
      weight: wts.length ? { count: wts.length, avgKg: mean(wts.map(x => x.kg)), first: wts[0], last: wts[wts.length - 1] } : null };
  }
  // Weigh-ins in a window, with the change from the first to the last. The weekly rate is the least-squares
  // slope of all of them, given only for 3 or more weigh-ins at least 14 days apart, so one heavy or light day
  // cannot set it. `fastLoss` marks loss faster than about 2 lb (0.9 kg) a week, the top of the 1 to 2 lb a week
  // that the CDC describes as gradual, steady loss.
  const FAST_LOSS_KG_WEEK = 2 / LB_PER_KG;
  function weightTrend(weights, w) {
    const s = dayNum(w && w.start), e = dayNum(w && w.end);
    const points = (Array.isArray(weights) ? weights : []).filter(x => { const n = x && dayNum(x.date); return n !== null && n >= s && n <= e && num(x.kg) !== null; })
      .map(x => ({ date: x.date, kg: x.kg })).sort((a, b) => dayNum(a.date) - dayNum(b.date));
    if (!points.length) return null;
    const first = points[0], last = points[points.length - 1], spanDays = dayNum(last.date) - dayNum(first.date);
    let ratePerWeekKg = null;
    if (points.length >= 3 && spanDays >= 14) {
      const xs = points.map(p => dayNum(p.date)), mx = mean(xs), my = mean(points.map(p => p.kg));
      let sxy = 0, sxx = 0; points.forEach((p, i) => { sxy += (xs[i] - mx) * (p.kg - my); sxx += (xs[i] - mx) ** 2; });
      ratePerWeekKg = sxy / sxx * 7;
    }
    return { points, first, last, changeKg: points.length > 1 ? last.kg - first.kg : null, spanDays, ratePerWeekKg, fastLoss: ratePerWeekKg !== null && ratePerWeekKg < -FAST_LOSS_KG_WEEK };
  }

  return { units, validateProfile, SPECIAL, bmi, bmrMifflin, ACTIVITY, tdee, energyGoal, goalTimeline, FLOOR, MAX_DEFICIT, MAX_LOSS_KG_WEEK,
    targets, NUTRIENT_KEYS, scale, sum, recipe, buildDishes, MAJOR_ALLERGENS, ALLERGEN_LABEL, screen, screenText, PATTERNS, mealPlan, groceryList, insights,
    MET, kcalFromMet, weeklyActivity, sleepHours, round, dayWindows, periodSummary, weightTrend, FAST_LOSS_KG_WEEK };
});
