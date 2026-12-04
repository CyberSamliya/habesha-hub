# Calculations and their sources

Every formula below lives in `health-engine.js` (pure functions, no storage or network) and is covered by
`tools/test-health-engine.mjs`. All results are estimates for adults 18 and older, never clinical
measurements. If a formula changes, update this file, the on-page "How this is calculated" text and the tests
in the same change.

## 1. Units

| Conversion | Factor |
|---|---|
| pounds to kilograms | divide by 2.2046226218 |
| feet and inches to centimeters | (feet x 12 + inches) x 2.54 |
| US fluid ounces to milliliters | x 29.5735 |
| ounces (weight) to grams | x 28.3495 |

## 2. Body mass index (BMI)

`BMI = weight (kg) / height (m)^2`, rounded to one decimal. The category is taken from the rounded value, the
way CDC's adult calculator shows it (so 24.96 shows as 25.0, Overweight).

| BMI | CDC adult category |
|---|---|
| below 18.5 | Underweight |
| 18.5 to below 25 | Healthy weight |
| 25 to below 30 | Overweight |
| 30 and above | Obesity |

Shown with its limits: BMI does not measure body fat and is less accurate for athletes, older adults and some
ethnic groups. Hidden when the person turns weight features off. Source: CDC, "About Adult BMI" and "Adult BMI
Categories" (cdc.gov/bmi).

## 3. Resting energy (Mifflin-St Jeor)

- Male: `10 x kg + 6.25 x cm - 5 x age + 5`
- Female: `10 x kg + 6.25 x cm - 5 x age - 161`
- Sex not given: the average of the two, and the page says so.

Sources: Mifflin MD, St Jeor ST, et al. "A new predictive equation for resting energy expenditure in healthy
individuals." Am J Clin Nutr 1990;51(2):241-247. Frankenfield D, Roth-Yousey L, Compher C. "Comparison of
predictive equations for resting metabolic rate in healthy nonobese and obese adults: a systematic review."
J Am Diet Assoc 2005;105(5):775-789 (Mifflin-St Jeor was most often within 10% of measured values). The page
warns that individual results can be off by 10% or more.

## 4. Daily energy estimate

`resting energy x activity factor`, shown with a range of 10% either side. The range is a display choice to
signal uncertainty, not a statistical interval.

| Activity level | Factor |
|---|---|
| Mostly sitting, little exercise | 1.2 |
| Light activity 1 to 3 days a week | 1.375 |
| Moderate activity 3 to 5 days a week | 1.55 |
| Hard activity 6 to 7 days a week | 1.725 |
| Physical job plus hard training | 1.9 |

These are the conventional multipliers used by many dietetics calculators; they are approximate.

## 5. Energy goals and safety limits

| Rule | Value | Reason |
|---|---|---|
| Maintenance | the daily estimate | |
| Gradual weight management | estimate minus 500 kcal, never below the floor | At most about 0.5 kg (1 lb) a week |
| Floor | 1,200 kcal (female), 1,500 kcal (male or not given) | Lower end of the 2013 AHA/ACC/TOS obesity guideline ranges (1,200 to 1,500 kcal for women, 1,500 to 1,800 for men); below this, nutrient needs are hard to meet without supervision |
| No weight-loss goal | BMI under 18.5, or estimate already at or below the floor | Refers the person to a professional |
| No energy targets at all | pregnancy, breastfeeding, eating disorder, kidney disease | These need individual plans |
| No weight-loss goal | taking insulin or other diabetes medicines | Risk of low blood sugar |
| Goal timeline | weeks = (current - goal) / rate, rate capped at 0.5 kg a week | No plan for a goal weight in the underweight range; weight gain is out of scope |

Source for the energy ranges: Jensen MD, Ryan DH, et al. "2013 AHA/ACC/TOS Guideline for the Management of
Overweight and Obesity in Adults." Circulation 2014;129(25 Suppl 2):S102-S138. The 500 kcal cap is stricter
than that guideline allows; that is deliberate.

## 6. Daily reference values

Dietary Reference Intakes from the National Academies, as summarized in NIH Office of Dietary Supplements fact
sheets, for adults 19 and older. 18-year-olds use the 19 to 30 values (a documented simplification). When sex
is not given, the higher of the two values is shown.

| Nutrient | Value | Kind |
|---|---|---|
| Protein | 0.8 g per kg body weight | RDA |
| Fiber | 14 g per 1,000 kcal (without an energy estimate: 38 or 25 g, or 30 or 21 g over 50) | AI |
| Sodium | reduce if above 2,300 mg | CDRR (2019) |
| Added sugars | under 10% of calories (2020-2025 guidelines); the 2025-2030 guidelines advise less still | Dietary Guidelines |
| Saturated fat | under 10% of calories | Dietary Guidelines |
| Potassium | 3,400 mg (male), 2,600 mg (female) | AI (2019) |
| Calcium | 1,000 mg; 1,200 mg for women over 50 and men over 70 | RDA |
| Iron | 8 mg (male; female over 50), 18 mg (female 19 to 50) | RDA |
| Magnesium | 400 or 420 mg (male), 310 or 320 mg (female); higher value from age 31 | RDA |
| Zinc | 11 mg (male), 8 mg (female) | RDA |
| Vitamin A | 900 mcg RAE (male), 700 mcg RAE (female) | RDA |
| Vitamin C | 90 mg (male), 75 mg (female) | RDA |
| Vitamin D | 15 mcg; 20 mcg over 70 | RDA |
| Vitamin E | 15 mg | RDA |
| Vitamin K | 120 mcg (male), 90 mcg (female) | AI |
| Folate | 400 mcg DFE | RDA |
| Vitamin B12 | 2.4 mcg | RDA |
| Vitamin B6 | 1.3 mg; over 50: 1.7 mg (male), 1.5 mg (female) | RDA |
| Thiamin, riboflavin, niacin | 1.2/1.1 mg, 1.3/1.1 mg, 16/14 mg (male/female) | RDA |
| Carbohydrate, fat, protein ranges | 45 to 65%, 20 to 35%, 10 to 35% of calories | AMDR |
| Water | 3.7 L (male) or 2.7 L (female) total from drinks and food; drinks about 3.0 L or 2.2 L | AI |

Water targets are switched off when the person reports a fluid limit from a clinician. The page never
presents water as a universal prescription.

## 7. Nutrition math

- **Scaling:** `nutrient for a portion = value per 100 g x grams / 100`. A missing value (`null`) stays
  missing; it is never turned into 0.
- **Totals:** each nutrient's total counts only known values and records how many items were known. If any item
  is unknown, the total is a lower bound and the page marks it as partial.
- **Recipe calculator:** totals for the pot, then per serving (`total / servings`) and per 100 g of cooked
  dish (`total x 100 / cooked weight`; the raw ingredient weight is used when no cooked weight is entered).
  Vitamin losses during cooking are not modeled, and the page says so.
- **Dishes:** a dish's nutrition comes from its ingredients in the food database; its allergens are the union
  of its ingredients' allergens; if any ingredient is missing from the database, the dish is marked
  "ingredients incomplete" and allergy screening treats it as unknown.

## 8. Allergen screening

`screen()` returns one status, checked in this order:

1. **contains**: an item lists an allergen from the person's list.
2. **unknown**: an item has no allergen information. Shown as "treat it as unknown and check with the maker or cook".
3. **may contain**: a precautionary label statement matches the person's list.
4. **not found**: "No allergen from your list was found in the information we have. This is not a guarantee."

There is no "safe" status. A cross-contact reminder is always added when the person has allergies.
`screenText()` matches typed label text against a word list per allergen (English, plus some Amharic words and
Ethiopian ingredient names such as kibbeh, ayib, kita and kolo) and flags "may contain", "shared equipment" and
"traces of" statements. Word matching can miss unusual names, and the page says so.

## 9. Meal planner

- **Diet patterns:** balanced (all); vegetarian; vegan (plant-based); Ethiopian fasting (plant-based and no
  honey); Mediterranean-style (no red meat and at most 5 g saturated fat per serving: a simplified, documented
  rule); high-fiber (5 g or more per serving); lower-sodium (600 mg or less per serving, and the sodium must be
  known); lactose-free (no milk); gluten-free (no wheat or gluten, and not oats, which are often processed with
  wheat); budget (tagged dishes).
- **Exclusions:** dishes with an allergen from the person's list; dishes with unknown or incomplete ingredient
  lists when the person has allergies; dishes the person chose to avoid.
- **Portions:** with an energy estimate, each meal aims at a share of the day (breakfast 25%, lunch 32%,
  dinner 33%, snack 10%); servings are rounded to the nearest half and kept between 0.5 and 2. When dishes
  exist that could supply at least half of a meal's share in 2 servings, only those are chosen, so a cup of
  coffee or tea does not stand in for a snack.
- **Warnings:** days that come out under the energy floor, meals with no matching dish, and a fasting note
  ("never skip meals; people with diabetes, pregnancy or medicines should talk with their clinician and priest").
- **Repeatable:** a seeded generator gives the same plan for the same inputs (needed for testing).
- **Grocery list:** ingredient grams summed over planned servings, rounded up to whole grams.

## 10. Dashboard observations

Need at least 3 logged days. Average fiber below 70% of the reference, sodium above 2,300 mg, or added sugar
above the 10% reference each produce one plain sentence with food ideas. Every set ends with: "These are
patterns in what you logged, not a medical finding."

## 11. Activity and sleep

- **MET values** (Compendium of Physical Activities: Ainsworth BE et al., Med Sci Sports Exerc 2011;43(8):1575-81;
  Herrmann SD et al., J Sport Health Sci 2024;13(1):6-12): walking 3.5, brisk walking 4.3, running 8.0, cycling
  5.8, strength training 3.5, stretching 2.3, dancing 5.0, soccer 7.0, basketball 6.5, active housework 3.3,
  gardening 3.8. Dancing is a mid-range value between the Compendium's slow and fast social dancing entries,
  not a single entry. All values should be re-checked against the 2024 tables before launch.
- **Energy for an activity:** `MET x 3.5 x kg / 200 x minutes`, labeled "a rough estimate".
- **Weekly minutes (WHO 2020):** activities at 6 METs or more count double, 3 to under 6 count once; the goal is
  150 moderate-equivalent minutes a week. Strength training counts as strength days (goal: 2 or more), not as
  aerobic minutes.
- **Sleep:** hours between bedtime and wake time, crossing midnight when needed. Reference: 7 or more hours
  (CDC).

## 12. Progress over time (My progress)

Code: `dayWindows`, `periodSummary` and `weightTrend` in `health-engine.js`; the page only draws the results.

- **Periods:** the last 30 days (today and the 29 days before) against the 30 days before those, and 12 weeks of
  7 days each, the last one ending today. Days follow the device's own calendar. Rolling periods are used because
  calendar months differ in length and a new month has only a few days.
- **Food:** "days with food logged" are days with at least one diary entry. Calories, fiber and sodium are
  averaged over those days only. A nutrient that no food on a day reports is left out of that day, and the card
  says the average is partial (section 7).
- **Activity:** moderate-equivalent minutes (section 11) added up over the period. For a 7-day week the chart
  shows the total; for 30 days the card shows it per week, `total x 7 / 30`. Strength days are counted per week.
- **Sleep:** average hours over the nights logged. **Water:** average over the days with water logged.
- **Weight:** the 30-day cards show the average weigh-in of each period. The chart shows every weigh-in of the
  12 weeks; "since" is the last weigh-in minus the first one in those weeks.
- **Differences** on the cards are taken between the two rounded values shown, so the numbers on screen agree.
- **Nothing logged is never zero:** a day, night or week with no entry is left out of every average and is shown
  as "nothing logged".
- **Fast loss notice:** the weekly rate is the least-squares slope of all weigh-ins in the 12 weeks (kg a day,
  times 7), given only for 3 or more weigh-ins at least 14 days apart, so one unusual day cannot set it. A loss
  faster than 2 lb (0.907 kg) a week shows a notice to talk with a doctor. Source:
  [CDC, Steps for Losing Weight](https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html), which
  describes 1 to 2 pounds a week as gradual, steady weight loss. The notice sets no goal.
- **Reference lines:** 150 minutes of activity a week (WHO 2020, section 11), 7 hours of sleep (CDC, section 11)
  and the general drinks reference for water (section 6), which is left out when a fluid limit is noted.
- **Not shown:** mood scores and gratitude notes; weight and calories when an eating disorder is noted; weight
  when weight tracking is off.
