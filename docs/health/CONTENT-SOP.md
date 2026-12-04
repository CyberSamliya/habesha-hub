# Maintenance and content review SOP

Standard operating procedure for keeping My Health's information accurate, safe, culturally right and legally
usable. Written 2026-12-03. Applies to the food data, dishes, articles, allergy and crisis text, translations,
images, and the safety rules in code.

## 1. Rules that never change

1. Never mark content "medically reviewed" (or similar) unless a named, qualified professional reviewed **that
   version**. The browser test fails if the page contains "medically reviewed by", "clinically proven",
   "HIPAA compliant", "FDA approved" or "guaranteed safe"; when a real review happens, the test's wording rule is
   updated in the same change that records the reviewer.
2. Never invent nutrient values. Unknown stays `null` and shows as "Not reported".
3. Never say a food is allergy-safe.
4. Never publish a health translation that a qualified translator and a second reviewer have not checked.
5. Never add an image without a recorded right to use it.
6. Never copy text, recipes or databases that are not openly licensed; link and summarize instead.

## 2. Roles

| Role | Who (to be named by the owner) | Signs off on |
|---|---|---|
| Content owner | Site owner | Final approval of every published change |
| Registered dietitian | Licensed RD | Food data choices, dish estimates, planner rules, nutrition articles |
| Clinician (physician or nurse educator) | Licensed clinician | Safety rules (energy floors, refusals), diabetes, allergy and crisis text |
| Cultural reviewers | At least two Ethiopian and Eritrean community members, including someone familiar with Orthodox fasting practice | Dish names, recipes, culture notes, fasting guidance |
| Translators | Professional Amharic and Tigrinya translators, each with a second reviewer | Translations and draft names |
| Accessibility reviewer | Someone experienced with screen readers | Each release with visible changes |
| Maintainer | Developer | Tests, builds, data rebuilds, this SOP |

Reviewers are named publicly only with their permission. Until then, the record stays in the private review log
kept by the owner (section 8), and the page keeps the "Not yet reviewed" wording.

## 3. Status labels and where they live

| Content | Field | Current value | After review |
|---|---|---|---|
| Articles | `review.status` and `review.written` in `health-content.js` | "Not yet reviewed by a physician or registered dietitian", 2026-12-03 | "Reviewed by [name, credential] on [date]" only with the reviewer's permission; otherwise "Reviewed by a registered dietitian on [date]" |
| Dishes | `confidence` in `health-recipes.js` | `estimate-medium` (26) or `estimate-low` (7) | Stays an estimate; a dietitian may change the level and the assumptions |
| Amharic food and dish names | `amStatus` (foods), page note (dishes) | `draft-needs-review` | `reviewed` with reviewer and date in the log |
| Tigrinya names | Not shown | | Added only after review |
| Food data | `source` on each food | USDA dataset, ID, date | Rebuilt from new USDA releases (section 5) |

## 4. Change workflow

1. Make the change on a branch (never directly on the main branch).
2. Run `npm run test:health` (and the full checks in [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md)).
3. Ask the right reviewer (section 2) to review the exact text or data in the pull request.
4. Record the review in the private log: what, which version (commit), who, credential, date, outcome.
5. Update the status fields (section 3) in the same change, if the review allows it.
6. The owner approves and merges; the deployment steps follow.

Small fixes (typos, broken links) need only the owner's approval. Anything touching a safety rule, an allergen,
a crisis line or a number needs the matching specialist.

## 5. Recurring tasks

| How often | Task | Who |
|---|---|---|
| Every 3 months | Check every crisis line and emergency instruction (911, 988 call, text and chat, Veterans Crisis Line option, SAMHSA helpline) against the official pages | Maintainer, then clinician if anything changed |
| Every 6 months, and before any launch | Open every source link; confirm it still says what the summary claims; update or replace | Maintainer, then the matching reviewer |
| Every 6 months | Re-check Open Food Facts terms and attribution, USDA data terms, Google Fonts terms | Maintainer |
| Every 6 months | Re-check the laws in [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) section 7 | Owner with counsel |
| Every year | Full review of articles, dishes and planner rules | Dietitian, clinician, cultural reviewers |
| Every year | Manual accessibility pass with screen readers | Accessibility reviewer |
| When USDA publishes a new FoodData Central release used by the list | Rebuild the food file (below) | Maintainer, then dietitian |
| When guidance changes (new Dietary Guidelines, Dietary Reference Intakes, FDA allergen list, WHO activity guidance, Compendium of Physical Activities) | Update `health-engine.js`, [CALCULATIONS.md](CALCULATIONS.md), the page text and the tests together | Maintainer, then clinician or dietitian |

### Rebuilding the USDA food file

1. Download the SR Legacy and FNDDS CSV releases named in `tools/health/build-foods.js`.
2. Run `node tools/health/build-foods.js <SR folder> <FNDDS folder>`. The build stops if any FoodData Central ID
   no longer matches the expected description in `tools/health/food-list.json`.
3. Review the change to `health-foods-data.js` (values, dates, missing nutrients).
4. Run `npm run test:health`.
5. Dietitian review if values changed noticeably.

## 6. Adding or changing a dish

- Write the recipe in our own words (no copying from cookbooks or websites), with every ingredient in grams that
  exists in the food file, the servings, the cooked yield, the steps, the assumptions and an honest confidence
  level.
- Allergens come from the ingredients automatically; if an ingredient is missing from the food file, the dish
  is marked incomplete and allergy screening treats it as unknown.
- Culture notes and variations are checked by the cultural reviewers; nutrition estimates by the dietitian.
- Raw or undercooked foods (for example kitfo) must carry the food-safety caution.

## 7. Translations (Phase 3)

1. Freeze the English text for the release.
2. Build a glossary of health terms in Amharic and Tigrinya with the translators and a clinician.
3. Professional translation, then an independent second review, then a check by a clinician who reads the
   language where possible.
4. Mark translated sections with the right `lang` attribute and test the layouts (Ethiopic text runs longer).
5. Never machine-translate health text for publication.

## 8. Review log (kept privately by the owner)

| Date | Item and version | Reviewer (role, credential) | Outcome | Follow-up |
|---|---|---|---|---|
| | | | | |

## 9. Reports of errors from users

- Allergen, crisis line or safety-rule errors: look at them within 2 business days; if confirmed, fix or hide the
  item at once and record it in the log.
- Other errors (a nutrient value, a name, a broken link): fix in the next regular change.
- Thank the reporter if they left a way to reach them; never ask them for health details.

## 10. Images

Dish photos are welcome only with: who took it, the license or written permission, the date, permission from
any person shown, and alt text. Keep this record next to the image in the repository.
