# Prioritized feature requirements

Status as of 2026-12-04 on the branch `feature/health-wellness-center`.

**Priority:** P0 = needed for the preview, P1 = needed before public launch, P2 = later phase, P3 = only after
specialist review. **Status:** Built (works in the preview, tested with synthetic data), Designed (written
down or schema-only, nothing a visitor can use), Not built.

Every built feature runs in the visitor's browser. Nothing is stored unless the person agrees, and then only
in that browser.

## 1. Built in the preview

| # | Feature | Priority | What it does | Key safety rules |
|---|---|---|---|---|
| 1 | Profile (optional) | P0 | Birth year, sex, height, weight, activity, imperial or metric units, 12 goals including "Follow a traditional Ethiopian fasting diet", diet patterns, allergies, intolerances and health considerations. Every field can be skipped. | Adults 18+ only (birth year plus an 18th-birthday question in the boundary year). Pregnancy, breastfeeding, eating disorder and kidney disease turn energy targets off; diabetes medicines turn weight-loss goals off; fluid restriction turns water goals off. "Show calories" and "Show weight features" can be switched off. |
| 2 | Today dashboard | P0 | Day, week, month and year views of logged food, water, activity, sleep and mood, with plain observations after 3 logged days. | Estimates are labeled; empty values say "None logged"; no health scores, streak pressure or shaming language. |
| 3 | Food diary | P0 | Search in English or by draft Amharic names, choose portions, log to meals, add custom foods, copy the previous day, remove entries. | Unknown nutrients stay unknown and totals say when they are partial. Two identical entries are both kept. |
| 4 | Food search | P0 | 76 foods from USDA FoodData Central with source, dataset date, confidence and portions. | No invented values; 5 foods that stand in for Ethiopian ingredients (berbere, mitmita, niter kibbeh, ayib, shiro powder) say so. |
| 5 | Traditional foods library | P0 | 24 Ethiopian and Eritrean dishes (plus 9 everyday meals) with ingredients, estimated nutrition, allergens, variations, healthier options, culture notes, steps and a confidence label. | Amharic names are marked as drafts; Tigrinya names are hidden until verified; no images until rights are cleared. |
| 6 | Recipe calculator | P0 | Ingredients by weight, cooked yield and servings give totals per serving and per 100 g; recipes can be saved to "my recipes". | Partial totals are flagged; cooking losses are not modeled and the page says so. |
| 7 | Meal planner | P0 | 1, 7, 14 or 30-day plans for 10 diet patterns, allergy-aware, with a grocery list and print. | Energy floors (1,200 or 1,500 kcal), at most 500 kcal below maintenance, fasting days are plant-based meals and never skipped meals, dishes with incomplete ingredient lists are left out when allergies are set, refused for eating disorders. |
| 8 | Allergy center | P0 | The 9 FDA major allergens and gluten are checked automatically in dishes and typed ingredient labels; other allergies a person adds are listed with a reminder to check recipes themselves, because free-text names cannot be matched reliably; emergency guidance. | Never says a food is safe; incomplete information shows an explicit warning; cross-contact reminder; does not diagnose allergies; 911 for severe reactions. |
| 9 | Barcode lookup | P0 | Type a barcode number; the browser asks Open Food Facts; the result shows source and attribution and must be confirmed before it is saved. | Only the barcode number is sent. Manual entry is always offered. Camera scanning is not built. |
| 10 | Move, water and sleep | P0 | Manual activity with WHO weekly minutes (vigorous counts double) and strength days, steps, water, sleep hours and quality, optional weight log. | No claims of device integration. No universal water rule; water goals are off with a fluid restriction. |
| 11 | Mind and mood | P0 | Mood check-in (1 to 5) with a private note, gratitude note, guided breathing (respects reduced motion). | 988, SAMHSA and 911 always visible; a very low mood brings them to the top; no diagnosis. |
| 12 | Learn | P0 | 10 articles, each with sources, limitations, date written and an honest review status ("not yet reviewed"). | No "medically reviewed" claims. |
| 13 | Reports | P1 | Print or "Save as PDF" (browser print) for one section; food diary CSV; full JSON backup and restore. | Mood notes are left out of printed reports; CSV cells that could run as spreadsheet formulas are neutralized; restore cleans every value. |
| 14 | My data | P0 | Shows where data is, start or stop saving on this device, backup, restore, delete everything, display settings (light, dark or system theme; large text). | Delete asks for confirmation. |
| 15 | Reminders | P1 | Time-based reminders shown while the page is open. | No push notifications or email (nothing leaves the device). |
| 16 | Accessibility and themes | P0 | WCAG 2.2 AA target: keyboard use, skip link, focus outlines, 24 px minimum targets, light and dark themes with measured contrast. | See [ACCESSIBILITY.md](ACCESSIBILITY.md). |
| 17 | Healthcare directory link | P1 | Links to the existing directory's Healthcare category. | Searches there never use My Health entries; no endorsement or license checks are implied. |
| 18 | My progress | P1 | The last 30 days next to the 30 days before (days with food logged, calories, fiber, sodium, activity, sleep, water, weight), and charts of the last 12 weeks for activity, sleep, water and weight, drawn in the browser from the person's own entries. Each chart can be read by mouse, touch or keyboard and has a table view. Built at the owner's request and published on 2026-12-04 (pull request #16). | Averages count only what was logged; nothing unlogged is treated as zero. No weight or calorie figures when an eating disorder is noted, no weight with weight tracking off, no general water reference with a fluid limit, mood and gratitude notes never shown. A notice to talk with a doctor when weigh-ins show a loss faster than 2 lb a week. Sets no goals or targets. |

## 2. Designed or planned, not available to visitors

| Feature | Priority | Status | Why it is not on |
|---|---|---|---|
| Sign-in and sync across devices | P2 (Phase 2 item, deferred) | Designed: `supabase/health-phase1.sql` with row-level security, tested on a local database. No page code. | Needs owner approval, legal review of state health-data laws and the FTC Health Breach Notification Rule, and a security review. |
| Amharic and Tigrinya versions | P1 (Phase 3) | Not built | Health text must be translated and reviewed by qualified translators first. |
| Content admin screen | P2 | Not built | Content is managed through reviewed Git changes. Any admin screen must never read health tables ([ADMIN-GUIDE.md](ADMIN-GUIDE.md)). |
| Camera barcode scanning | P2 | Not built | The site's Permissions-Policy (in `netlify.toml`) turns the camera off; scanning would need that changed, a vetted scanner and a privacy review. |
| AI wellness assistant | P2 (Phase 4) | Not built | Needs explicit opt-in consent, a vendor privacy review and safety testing; personal data would never be sent without consent. |
| Food photo and label photo estimates | P3 (Phase 4) | Not built | A photo cannot reliably show ingredients, allergens, portions or nutrients; any estimate would need the person's confirmation and a manual fallback. |
| Phone and watch health apps, voice logging | P3 (Phase 4) | Not built | These need native apps and platform permissions; a website alone cannot do them. |
| Health records (blood pressure, glucose, lab results) | P3 (Phase 5) | Disabled; not in the schema | Needs privacy, security, legal and clinical-safety review. Must never interpret results or suggest medication changes. |
| Email or push reminders | P2 | Not built | Would send data off the device; needs consent and a provider review. |

## 3. Requirements kept everywhere

- Missing nutrient values are never treated as zero, and no values are invented.
- Estimates are labeled as estimates.
- No diagnosis, no medication advice, no extreme restriction, no rapid weight-loss targets, no supplement
  recommendations.
- No advertising, analytics or selling of data.
- No feature is shown as working before it works.
