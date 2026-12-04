# Research report

Written 2026-12-03. Desk research only: no interviews, surveys or usability sessions with community members
have been done yet, and nothing here is clinical validation. Where a fact could not be confirmed it says so.

## 1. Questions this research answers

1. What should a culturally grounded wellness tool for Ethiopian and Eritrean Americans do, and not do?
2. Which public, legally usable evidence and data can it be built on?
3. What does the existing Habesha Hub site already provide, and what constraints does it set?
4. How do existing nutrition apps compare, and where is the gap?

## 2. Audience and needs

- **Who:** adults (18+) in Ethiopian and Eritrean communities across the United States, many of whom read
  Amharic or Tigrinya as well as, or better than, English. Families get general education only; the personal
  tools do not collect information about children.
- **Food culture:** meals center on injera (traditionally teff, often a teff and wheat or barley blend in the
  US), legume stews (shiro, misir wat, kik alicha), vegetables (gomen, atakilt wat), and for many families
  meat dishes on holidays (doro wat, tibs, kitfo). Spiced butter (niter kibbeh), berbere and mitmita are
  central flavors.
- **Religious fasting:** Ethiopian and Eritrean Orthodox fasting days, including Wednesdays, Fridays and
  long seasons such as the 55-day Lent (Abiy Tsom), mean meals without animal products. A tool that assumes
  "fasting" means "skipping meals" would be wrong and unsafe. My Health treats a fasting day as plant-based
  meals and never suggests long periods without food.
- **What generic apps get wrong for this audience:** no traditional dishes, or user-entered entries of unknown
  quality; no understanding of fasting; English only; calorie-first framing. (This is a design hypothesis from
  desk research and the site owner's brief, not a survey finding. Phase 6 includes testing it with community
  members.)
- **Health statistics:** we did not find reliable, recent US data on diet-related conditions specific to
  Ethiopian and Eritrean Americans. The platform therefore makes no population-specific health claims.

## 3. Evidence base

| Topic | Source used | How it is used |
|---|---|---|
| Healthy eating pattern | Dietary Guidelines for Americans (odphp.health.gov); Harvard Nutrition Source summary of the 2025-2030 guidelines (January 2026) | Balanced-plate article, added-sugar note in targets |
| Nutrient reference values | National Academies Dietary Reference Intakes; NIH Office of Dietary Supplements fact sheets | `targets()` in `health-engine.js` ([CALCULATIONS.md](CALCULATIONS.md)) |
| Sodium and potassium | National Academies DRI for Sodium and Potassium (2019); ODS potassium fact sheet | Sodium article, 2,300 mg reference |
| Resting energy | Mifflin et al. 1990; Frankenfield et al. 2005 systematic review | `bmrMifflin()` and its on-page explanation |
| BMI | CDC adult BMI pages | `bmi()` categories and limitations |
| Physical activity | WHO 2020 guidelines and fact sheet; Compendium of Physical Activities | Weekly minutes, vigorous counts double, MET values |
| Sleep | CDC sleep pages | 7+ hours reference |
| Diabetes awareness | CDC "Type 2 Diabetes"; NIDDK "Healthy Living with Diabetes" | Diabetes article; low blood sugar caution for fasting with diabetes medicines |
| Food allergies | FDA (9 major allergens, FASTER Act adding sesame); MedlinePlus | Allergy center, screening rules |
| Food safety | USDA FSIS safe temperature chart and ground beef guidance | Food-safety article; kitfo raw-meat caution |
| Iron and plant-based eating | NIH ODS iron consumer fact sheet | Fasting article |
| Crisis support | 988 Suicide & Crisis Lifeline; SAMHSA National Helpline | Mind and mood section |
| Access to care | HRSA Find a Health Center; HealthCare.gov | Care article and "Find care" panel |
| Food composition | USDA FoodData Central (SR Legacy 2018, FNDDS 2021-2023) | 76-food database ([DATA-SOURCES.md](DATA-SOURCES.md)) |
| Packaged foods | Open Food Facts (ODbL) | Optional barcode lookup by typed number |

All article sources were confirmed to exist on 2026-12-03 (by direct visits earlier in the work, or by search
results where the sites could not be reached from the build environment). Exact wording of each page was not
re-read on that date for every source. The content SOP requires a full re-check before publication.

## 4. Competitor comparison matrix

Based on public product pages and press posts, not hands-on testing. Prices and tiers change often; nothing
here should be quoted publicly without re-checking. "Not assessed" means we did not verify it.

| | MyFitnessPal | Cronometer | Start Simple with MyPlate (USDA) | **My Health (this project)** |
|---|---|---|---|---|
| Cost model | Free tier plus paid Premium | Free tier plus paid Gold | Free, no in-app purchases | Free; no ads |
| Food data | Large database including user entries (not assessed in detail) | USDA and NCCDB lab-analyzed data, plus branded items | Food-group goals, not nutrient tracking | USDA FoodData Central reference data; missing values stay unknown |
| Barcode scanning | Moved to Premium for new accounts in 2022 (official blog) | Reported as free (third-party sources only) | No | Typed barcode looked up in Open Food Facts; camera scanning not built |
| Ethiopian and Eritrean dishes | Not assessed | Not assessed | No | 24 dishes with culture notes, variations and healthier options |
| Amharic or Tigrinya | Not assessed | Not assessed | Not assessed | English now; reviewed Amharic and Tigrinya planned |
| Religious fasting support | Not assessed | Fasting timer is a paid feature (third-party source); not the same as plant-based fasting days | No | Plant-based fasting plans that never skip meals |
| Allergy approach | Not assessed | Not assessed | No | Screens against the person's list and never says "safe" |
| Where personal data lives | Company servers (account required) | Company servers (account required) | Optional account for sync | Only in the person's browser, and only after they agree |
| Eating-disorder safeguards | Not assessed | Not assessed | Not applicable | One answer turns calorie and weight features off everywhere |

Sources: MyFitnessPal blog "Barcode Scan moving to MyFitnessPal Premium" (blog.myfitnesspal.com);
Cronometer support "Data sources" (support.cronometer.com); App Store listing and myplate.gov page for Start
Simple with MyPlate. Third-party claims are marked as such.

**Gap this project fills:** a free, private, culturally specific tool that understands fasting, treats
missing nutrition data honestly and puts safety limits first. **Where competitors are stronger:** far larger
food databases, native apps with camera scanning and device integrations, and account sync. My Health does not
try to match those in its first release.

## 5. Audit of the existing site (habeshahubusa.com, as of 2026-12-03)

| Area | Finding | Effect on My Health |
|---|---|---|
| Stack | Static HTML, CSS and JavaScript; no framework; pages generated by `build-pages.js` with a shared header (`tools/build-shell.js`) | My Health is a static page using the same shell |
| Hosting | Netlify (custom domain); old GitHub Pages address redirects via `docs/404.html`. A build set in the Netlify dashboard publishes its own `_redirects` and `_headers`, so the repository's copies were never applied (found 2026-12-04, after this audit) | No server code is needed for the first release. The site's rules moved to `netlify.toml` |
| Security headers | Written in `_headers`: HSTS, `X-Frame-Options: DENY`, `nosniff`, strict Referrer-Policy and a Permissions-Policy that blocks camera, microphone and location. They were never applied (see Hosting); they moved to `netlify.toml`, published on 2026-12-04. The per-page CSP meta tags with `script-src 'self'` do work, because they are part of the pages | My Health keeps the same policy and adds only `connect-src https://world.openfoodfacts.org`. Camera barcode scanning would need a Permissions-Policy change, so it is not built |
| Tracking | No analytics, advertising or social tracking scripts were found in any page | My Health adds none |
| Fonts | Google Fonts (Plus Jakarta Sans, Noto Sans Ethiopic) on every page | The visitor's browser contacts Google when pages load; noted in [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) |
| Languages | English and Amharic via `data-en`/`data-am` attributes and `bilingual.js` | My Health content stays in English until translations are reviewed. Its sections are marked `lang="en"`, so the site's translator skips them and screen readers use English pronunciation. In Amharic mode the shared header and a one-line availability notice switch to Amharic (that notice is a draft translation and also needs review) |
| Accounts and database | Supabase is used by Family Hub (with an edge function); a scheduled workflow keeps a free-tier project awake | Health data must not share access paths with the directory or Family Hub ([ARCHITECTURE.md](ARCHITECTURE.md)) |
| Directory | Community-submitted listings, including a Healthcare category | My Health links to it but searches stay separate from health entries |
| Quality checks | CI runs data validation, a stale-page check, Playwright and axe tests | My Health tests were added to the same workflow |
| Pre-existing CI failure | The latest `main` run failed the homepage "no sideways scrolling at 1280px" check (language button past the right edge). Adding a menu link made it worse | Fixed on this branch: the menu wraps to a second row from 1140px up (`redesign.css`) |
| Public files | The repository is public, and the website serves its files: on 2026-12-04 it served `/docs/health/README.md`, because the 404 rules in `_redirects` were never applied. Maintainer files such as `security/RELEASE-RISKS.md`, which no rule ever covered, can most likely be downloaded from the site too | My Health's maintainer files get 404 rules in `netlify.toml` (published on 2026-12-04). The owner may want the same for `security/` |

## 6. Conclusions that shaped the build

1. **Local-first, consent-first:** a static site can deliver real value without collecting health data at all.
   Cloud sync is designed but waits for legal, security and owner approval.
2. **Honest data over big data:** a small USDA-sourced food list with visible sources beats a large list of
   unverified entries. Unknown stays unknown.
3. **Culture is content, not decoration:** dishes carry recipes, variations, healthier options and
   culture notes, written as editable estimates awaiting community and dietitian review.
4. **Safety rules live in code, not just in text:** energy floors, a maximum deficit, refusals for pregnancy,
   eating disorders and kidney disease, and allergen screening that cannot output "safe".
5. **No unverified features:** photo recognition, device integrations, AI and health records are listed as
   "not available yet" rather than shown half-working.
