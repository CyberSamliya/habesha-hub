# Roadmap: six phases

The six phases are the ones in the project brief. Status on 2026-12-03. **Built** means it works in the
staging version and passes automated tests with made-up data. On 2026-12-04 the owner approved publishing
the built features (Phase 6), before the professional reviews were done. Features that are not ready are listed as "Not available yet" on the page instead of being
switched on half-finished.

## Summary

| Phase | Status |
|---|---|
| 1. Research and architecture | Done. Documents written; the professional reviews they call for have not happened yet. |
| 2. Minimum viable product | Built, except sign-in and sync, which is designed and tested on a local database but held back for the owner's approval and legal review. |
| 3. Advanced wellness tools | Mostly built early. Not built: camera barcode scanning, and Amharic and Tigrinya versions. |
| 4. Intelligent capabilities | Not built. The AI assistant is designed (consent first, costs estimated). |
| 5. Sensitive health functionality | Not built. Health records stay switched off. |
| 6. Validation and launch | Automated testing done. The owner approved publishing on 2026-12-04. Manual, real-device and cross-browser testing, professional reviews and community testing remain. |

The other documents call the held-back part of Phase 2 **"account sync"** (sign-in plus a secure copy of a
person's entries on a server).

## Phase 1: Research and architecture (done)

| Item | Where |
|---|---|
| Research report | [RESEARCH.md](RESEARCH.md) |
| Competitor analysis | [RESEARCH.md](RESEARCH.md), section 4 |
| Existing website audit | [RESEARCH.md](RESEARCH.md), section 5 |
| Feature prioritization | [FEATURES.md](FEATURES.md) |
| Privacy impact assessment | [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) (preliminary; needs counsel) |
| Threat model | [THREAT-MODEL.md](THREAT-MODEL.md) |
| Database design | `supabase/health-phase1.sql` and [ARCHITECTURE.md](ARCHITECTURE.md), section 5 (not applied) |
| UI/UX prototypes | [DESIGN.md](DESIGN.md) and the working page `my-health.html` |
| Cost analysis | [COSTS.md](COSTS.md) |

## Phase 2: Minimum viable product

| Item | Status | Notes |
|---|---|---|
| My Health navigation tab | Built | In the menu of every page that uses the shared header. |
| Secure authentication | Designed, held back | See below. |
| Adult wellness profile | Built | Every field optional; adults 18 and older; imperial and metric. |
| Food database | Built | 76 foods from USDA FoodData Central with source, date and confidence; missing values stay unknown. |
| Traditional food library | Built | 24 Ethiopian and Eritrean dishes and drinks, plus 9 everyday meals; estimates labeled; no photos yet (no cleared images). |
| Food diary | Built | Includes favorites, recent foods, copying the previous day, and custom foods. |
| Nutrition calculator | Built | Daily totals and reference ranges, BMI with its limits, energy estimates with safety floors ([CALCULATIONS.md](CALCULATIONS.md)). |
| Allergy-awareness system | Built | The 9 major U.S. allergens and gluten are checked automatically; other allergies a person adds are listed with a reminder to check recipes themselves; never says "safe"; incomplete data gets a warning. |
| Personalized meal planner | Built | 1, 7, 14 or 30 days; eating patterns including Ethiopian fasting; refuses or warns where plans would be unsafe. |
| Basic progress dashboard | Built | Day, week, month and year; calories and weight can be hidden; no scores or streaks. |

**Why sign-in and sync are held back.** Keeping health information on a server is a decision the brief
reserves for the owner, and it brings in Washington's My Health My Data Act consent rules and possibly the
FTC Health Breach Notification Rule ([PRIVACY-IMPACT.md](PRIVACY-IMPACT.md), section 7). Until the owner and
counsel approve it, the built version keeps entries only in the person's browser and offers backup files to
move between devices. This means two goals in the brief are **not met yet**: entries do not follow a person
across devices, and the browser is the only place they are kept. The database design, with row-level
security and consent checks, is ready for that decision and passes 55 isolation tests on a local database.

## Phase 3: Advanced wellness tools

| Item | Status | Notes |
|---|---|---|
| Grocery list generator | Built | Part of every meal plan, sorted by food group, printable. |
| Recipe calculator | Built | Nutrition per serving and per 100 g; saved recipes can be logged. |
| Barcode scanning | Partly built | Typing the barcode number looks the product up in Open Food Facts and asks the person to confirm before saving; values can always be entered by hand. Camera scanning is not built: the site's intended Permissions-Policy (in `netlify.toml`) turns the camera off, and a scanner needs a privacy review. |
| Activity tracking | Built | Minutes or steps; weekly minutes against the WHO 150 to 300 guidance; strength days. |
| Hydration tracking | Built | A reference amount marked "not a rule", hidden for anyone whose clinician limits fluids. |
| Sleep tracking | Built | Bedtime, wake time and quality; the CDC's 7 hours or more for adults. |
| Reports and exports | Built | Printable report (save as PDF from the print window), diary CSV, full JSON backup and restore. |
| Multilingual support | Not built | English only for now. Amharic names are shown as drafts. Health text needs professional translation and a second review ([CONTENT-SOP.md](CONTENT-SOP.md), section 7). |

## Phase 4: Intelligent capabilities (not built)

| Item | Status | Condition before building |
|---|---|---|
| AI wellness assistant | Designed ([ARCHITECTURE.md](ARCHITECTURE.md), section 6; costs in [COSTS.md](COSTS.md), section 4) | Explicit opt-in consent, a provider privacy review, safety testing, spending limits. No personal data sent without consent. |
| Nutrition label recognition, food photo estimation | Not built | A photo cannot reliably show ingredients, allergens, portions or nutrients. Any estimate must be confirmed by the person; manual entry stays available. |
| Voice logging | Not built | Browser speech recognition can send audio to the browser maker's servers; needs a privacy review. |
| Advanced personalized insights | Not built | A few plain observations (fiber, sodium, added sugar) already appear after 3 logged days. |
| Optional device integrations | Not built | Apple Health has no web interface, and Android's Health Connect works through apps installed on the phone; both need native apps. A website alone cannot read them. |

## Phase 5: Sensitive health functionality (not built)

| Item | Status |
|---|---|
| Optional personal health records | Switched off; not in the database design. |
| Health measurement tracking | Only weight, which is optional and can be hidden. Blood pressure, blood sugar and lab results are not built. |
| Healthcare resource integration | A link to the directory's healthcare listings and an article on finding affordable care. No connection to clinics or records systems. |
| Additional privacy controls | The built version has consent, "stop saving", export and delete-all. More controls are needed with accounts. |
| Independent security and clinical-safety review | Not done; the owner arranges it ([PRODUCTION-READINESS.md](PRODUCTION-READINESS.md)). |

## Phase 6: Validation and launch

| Item | Status |
|---|---|
| Functional testing | Automated suites pass ([TEST-RESULTS.md](TEST-RESULTS.md)). |
| Security testing | Automated checks for code injection, outside requests, the Content Security Policy and cross-account isolation pass. No independent test yet. |
| Nutrition calculation verification | Engine tests check formulas against hand-worked values. A dietitian has not verified them yet. |
| Accessibility testing | 30 automated scans and keyboard checks pass. Screen-reader testing with real users is not done. |
| Mobile testing | Emulated phone sizes in Chromium pass. Real iPhone and Android testing is not done. |
| Cross-browser testing | Only Chromium is automated. Firefox, Safari and Edge are not tested yet. |
| Performance | Measured: about 100 KB on a first visit; a 30-day plan builds in under 1 ms. |
| User acceptance testing | Not done; should include community members, older adults and people who fast. |
| Documentation | Done (this folder). |
| Production deployment approval | Given by the owner on 2026-12-04, before the reviews above. |

## Recommended order for what remains

1. Check the live page with made-up data ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 5).
2. Quick technical fixes: a Content Security Policy for the 18 pages that lack one (or a separate My Health
   subdomain), self-hosted fonts, the Netlify redirect check, and branch protection with two-step sign-in.
3. Professional reviews: counsel, a registered dietitian, a clinician, cultural reviewers, and screen-reader
   testing. Then real-device and cross-browser testing and community testing.
4. Amharic and Tigrinya versions (rest of Phase 3).
5. Account sync (rest of Phase 2), only after counsel's advice and the owner's approval.
7. Phase 4 features, one at a time, each with its own consent and review.
8. Phase 5 last, after independent security and clinical-safety reviews.
