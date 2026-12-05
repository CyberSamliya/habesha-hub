# Implementation log

Work on the Habesha Health & Wellness Center ("My Health") on the branch `feature/health-wellness-center`.
All times are UTC, on 2026-12-03 unless another date is given. On 2026-12-04 the owner asked for the branch
to be merged into `main`, which publishes it (entries for 2026-12-04 below).

## Status

**Completed:** research and architecture documents; the My Health page (on-device storage) with profile,
dashboard, food diary, food search, traditional foods, recipe calculator, meal planner with grocery lists,
allergy center, barcode lookup by number, activity, water, sleep, mood, education, reports, backup and
deletion; the account sync database design (not applied); automated tests; all 18 requested deliverables.
On 2026-12-04, at the owner's request: a My progress page with charts, published with pull request #16.

**Pending:** a look at the live site's response headers in a browser, now that the `netlify.toml` rules are
published (Netlify's records do not show headers); the remaining decisions in
[PRODUCTION-READINESS.md](PRODUCTION-READINESS.md#owner-decisions); professional reviews; real-device,
cross-browser and screen-reader testing; translations; account sync and later phases.

## 1. Chronological log

| Time | Work | Evidence |
|---|---|---|
| 20:17 | Request received. Repository attached; work branched from `main` at `fee9a3c`. | Branch history |
| 20:18 | Asked for network access to USDA FoodData Central and Open Food Facts through a personal cloud environment for this session (shown to the owner for approval at the prompt). Access worked from 21:24. | Hosts reachable |
| 21:24 to 21:28 | Food data: chose USDA's bulk downloads (public domain) over the rate-limited API, wrote `tools/health/build-foods.js`, kept missing nutrients unknown and recorded each food's USDA ID and dataset date. 71 foods at first, 76 after adding dish ingredients. | Commit `2461561` |
| 21:28 | Checked the 2025 to 2030 Dietary Guidelines for added sugar and sodium, which the targets use. | [CALCULATIONS.md](CALCULATIONS.md) |
| 21:30 to 21:34 | Calculation engine and dish library (24 Ethiopian and Eritrean dishes and drinks, 9 everyday meals), computed from ingredients and labeled as estimates. Tests found and fixed: a loss target above maintenance for people already below the energy floor, grocery rounding, and repeated dishes within a day. | Commit `7fceea7`, 90 tests then |
| 21:35 | Database design in a separate `health` schema, tested on a local database (44 tests then). A deliberately weakened copy was caught by 6 failing tests, proving the tests can fail. | Commit `620ef01` |
| 21:36 | Checked how the site's language toggle works; confirmed official source pages; wrote 10 education articles, each with sources, the date written and "not yet reviewed". | `health-content.js` |
| 21:50 to 22:20 | Page script, markup and styles, including a weight-goal timeline that refuses unsafe goals. | `my-health.html`, `.css`, `.js` |
| 22:20 to 22:33 | Page build stable; existing suites run. Found the homepage menu overflowing at 1280 px (it was already failing the checks on `main`) and fixed it in `redesign.css`. | Existing quality suite |
| 22:36 to 22:41 | Browser test written (240 checks, 30 accessibility scans). Fixed: BMI label versus shown value, a leftover download link, checkbox size on phones, and mistakes in the test itself. | `tools/test-my-health.mjs` |
| 22:45 to 22:46 | Status messages no longer say "saved" when saving is off. Added `npm run test:health` and the CI step. | `.github/workflows/validate.yml` |
| 22:47 | Some official sites were blocked from the build environment, so the remaining sources were confirmed through search results. Added CDC and NIDDK sources to the diabetes article and softened one unsourced legal statement. | `health-content.js` |
| 22:48 to 23:12 | Research, features, calculations, data sources, architecture, threat model, privacy impact and cost documents. Added a storage-use note to My data, with a test. While documenting the database, closed gaps between it and the page's data (18th-birthday answer, other allergies, "may contain" on custom foods, saved recipes, one water total per day, the eating-disorder rule); 55 database tests. | `docs/health/`, `supabase/health-phase1.sql` |
| 23:12 to 23:22 | Screenshot review found six display problems (doubled serving weight, a misplaced checkbox, nested brackets, "(s)" plurals, a number without a comma, coffee or tea as a doubled snack); all fixed with tests. Found and fixed a WCAG 2.2 focus problem under the sticky header (12 hidden controls before, 0 after). Design and accessibility documents. | [DESIGN.md](DESIGN.md), [ACCESSIBILITY.md](ACCESSIBILITY.md); 249 browser checks |
| 23:26 to 23:45 | User guide, admin guide, deployment and rollback, roadmap, test results, readiness assessment and this log. Reran every suite: all pass. Aligned all phase numbers with the brief's six phases. Corrected four documents that said custom allergies were screened automatically (they are listed with a reminder instead). Confirmed from GitHub that `main` fails "Validate website" on the 1280 px overflow. | [TEST-RESULTS.md](TEST-RESULTS.md) |
| 2026-12-04, 03:10 | Restored the original line endings of three unrelated lines in `_redirects` that an edit had changed, so the file's only change is the three new lines. Committed the work in four commits and pushed the branch. No pull request, merge or deploy. | Branch history |
| 2026-12-04, 03:13 to 03:25 | GitHub Actions on the pushed branch: "Public data security" passed; "Validate website" was cancelled once by a stalled package mirror on the runner, then passed on a re-run with the same counts as the local run. | [TEST-RESULTS.md](TEST-RESULTS.md), section 6 |
| 2026-12-04, 03:26 to 03:31 | The next push (documents only) failed one existing Daily Life Tools accessibility scan on GitHub; the re-run passed. | [TEST-RESULTS.md](TEST-RESULTS.md), section 6 |
| 2026-12-04, 03:32 to 03:50 | Reproduced that failure locally (8 in 240 scans; 2 in 240 on `main`, so it predates this work) and found the cause: Daily Life Tools buttons had 4.29:1 contrast while hovered, which the scan saw only when a click's scroll left a button under the pointer. Darkened the hover text, added a scan that hovers a button on purpose (it failed before the fix), and reran every suite: all pass, and the 240 scans show no failures. | [TEST-RESULTS.md](TEST-RESULTS.md), sections 3 and 6 |
| 2026-12-04, 03:59 | The owner asked for the work to be merged into `main`, which publishes it, before the professional reviews in the readiness checklist. Opened a pull request to merge it once the checks pass. The page stays out of search results for now (`noindex`). | The pull request on GitHub |
| 2026-12-04, 04:02 | Pull request #13 merged into `main` after every check passed on it. Netlify published it to habeshahubusa.com at 04:02 (production deploy of the merge commit `d006611`). | Pull request #13; Netlify deploy log |
| 2026-12-04, 04:03 to 04:15 | The first check run on `main` stalled on the package mirror again; the re-run failed one My Health check. Found a real bug behind it: the skip link changed the address, which switched the view to Today and dropped typed text. Fixed it with two new checks, on the branch restarted from `main`. | [TEST-RESULTS.md](TEST-RESULTS.md), section 3 |
| 2026-12-04, 16:35 to 16:37 | The owner approved merging the skip link fix. Pull request #14 merged into `main` after every check passed on it, and Netlify published the merge commit `526070e` at 16:37. | Pull request #14; Netlify deploy log |
| 2026-12-04, 16:40 to 17:20 | A check after that release failed: the owner opened `/docs/health/README.md` on the live site, and the document showed instead of the 404 page. The cause: the build set in the Netlify dashboard publishes its own `_redirects` and `_headers` (a commit of 2026-11-16, `5953b89`, had already noted this), so the repository's rules were never applied, for the whole site. Every deploy checked since 2026-11-03 reported the same 4 redirect rules and 1 header rule; the request logs showed the README served with status 200 and every old `/listing?id=` address answering 200. The description of pull request #13 had said the website returns 404 for these files; that was wrong. Moved the rules to `netlify.toml`, added a check with Netlify's own parsers to CI (60 checks; it caught all eight deliberate breakages), corrected the documents that said the rules worked, and replaced the emergency step that relied on `_redirects`. The session's network access was widened to habeshahubusa.com (the owner approved it at the prompt), but direct requests to the live site from the build environment were still not permitted, so the live response headers were not checked from here. No pull request, merge or deploy for this yet. | [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 1; [TEST-RESULTS.md](TEST-RESULTS.md), issue 10 |
| 2026-12-04, 17:21 | The owner asked for a pull request; opened #15. Its Netlify preview reported 22 redirect rules and 2 header rules, where every deploy checked before reported 4 and 1, so Netlify reads `netlify.toml`. | Pull request #15 |
| 2026-12-04, 17:34 to 17:44 | The owner opened `/docs/health/README.md` on the preview: the 404 page showed, but without its styles or menu. Cause: the page used relative addresses, which point inside the missing folder at nested addresses (already the case on the live site for any nested missing address). The page build now writes root addresses on the 404 page only, with a new check (61 in the Netlify suite) that fails without the fix. Also changed, as recommended to the owner: HSTS now covers habeshahubusa.com without its subdomains, and Permissions-Policy no longer lists the retired `interest-cohort`. Reran every suite: all pass. Not merged: the owner decides. | [TEST-RESULTS.md](TEST-RESULTS.md), section 3 |
| 2026-12-04, 17:53 | The owner checked the preview again (the 404 page now had its styles and menu) and approved the merge. Pull request #15 merged into `main` (merge commit `f981fac`) after every check passed on it. Netlify published it at 17:53, and the production deploy reported 22 redirect rules and 2 header rules; both GitHub workflows passed on `main`. The branch was restarted from `main`. | Pull request #15; Netlify deploy log |
| 2026-12-04, 18:02 to 18:08 | The owner asked how a person can follow their own health progress each time they come back. Recommended a My progress page with simple charts, built only from what the page already keeps on the device, so it needs no new data, costs nothing and keeps working once sign-in is added, and asked whether to build it on the branch for a preview first. The owner said yes. | This conversation |
| 2026-12-04, 18:08 to 22:01 | Built My progress: three progress functions in `health-engine.js`, a new chart file `health-charts.js` (SVG, no library), the view, styles for light, dark, high contrast and print, and the tests (56 engine checks; 59 page checks and 4 axe scans). Each check was written before its code and seen failing. Screenshot reviews at 320 px, 390 px and desktop, in light and dark, found four problems, and an accessibility review found that Escape did not close a tooltip opened by hovering; all are fixed (section 3 of the test results). Comparing Today with the new page found that Today counted days with no water logged as 0 in its week, month and year averages; fixed. The work paused for a while when the session hit its usage limit. Every suite was run again: all pass. Pushed for a preview pull request; not merged: the owner decides. | [TEST-RESULTS.md](TEST-RESULTS.md), sections 1 and 3 |
| 2026-12-04, 22:02 to 22:04 | Pull request #16 opened for the preview. Both GitHub workflows passed on it, and Netlify's preview deploy was ready with 22 redirect rules and 2 header rules. | Pull request #16 |
| 2026-12-04, 22:27 to 22:31 | The owner agreed to fix the remaining water display: the 7-day line on Move, water & sleep and the water part of reports showed "0 fl oz" for days with nothing logged. They now say "not logged" or list only the days logged. Three new page checks, each seen failing first. Every suite was run again: all pass. | [TEST-RESULTS.md](TEST-RESULTS.md), section 3 |
| 2026-12-04, 22:38 to 22:41 | The owner approved the merge. Pull request #16 merged into `main` (merge commit `6465c5a`) after every check passed on it. Netlify published it at 22:39: the production deploy used the same files as the preview, reported 22 redirect rules and 2 header rules, and its secret scan found nothing. Every GitHub workflow passed on `main`. The branch was restarted from `main`. | Pull request #16; Netlify deploy log |

## 2. Decisions made during the work

All are reversible. Decisions the brief reserves for the owner were not made; they are listed in
[PRODUCTION-READINESS.md](PRODUCTION-READINESS.md#owner-decisions).

| Decision | Reason |
|---|---|
| Keep entries only in the person's browser for now | Storing health data on a server is an owner decision that needs legal review. The account sync design is ready for that decision. |
| USDA bulk files, built into a generated file | Public domain, no key, repeatable; every value traces to a USDA ID and date. |
| Unknown nutrient values stay unknown | The brief forbids treating missing values as zero or inventing them. Totals say when they are partial. |
| Dish nutrition from illustrative home recipes written for this project | No copying from cookbooks; each dish shows its assumptions and a confidence level. |
| Allergy results never say "safe"; custom allergies are listed, not screened | Free-text names cannot be matched reliably, so the page tells the person to check those themselves. |
| Energy floors (1,200 and 1,500 kcal), at most about 1 pound a week, no energy targets in pregnancy, breastfeeding, kidney disease or an eating disorder, no weight-loss goal with diabetes medicines | Prevents unsafe restriction, as the brief requires. |
| Barcode lookup by typed number, confirmed before saving; no camera | The site's Permissions-Policy blocks the camera, and a scanner needs a privacy review. Manual entry always works. |
| Separate `health` schema with forced row-level security and no admin rule; a separate Supabase project recommended | Keeps health data apart from the directory and its admins. Not applied. |
| Strict Content Security Policy on My Health, no analytics, `noindex` during staging | Keeps health entries away from outside scripts and search engines. |
| English only; Amharic names marked as drafts; Tigrinya names hidden | Health translations must be reviewed before publication. |
| Fix the homepage overflow on this branch | It was failing the checks for the whole site; the fix is small and in one stylesheet. |
| Fix the Daily Life Tools hover contrast on this branch | A real contrast failure on the live site that also made the checks fail at random; one CSS rule on one page, with a test. |
| "Account sync" as the name for the held-back part of Phase 2 | Avoids confusion with the brief's phase numbers. |
| Merge with a merge commit and keep `noindex` | Keeps the separate commits, including the two site-wide fixes, and matches the rollback steps. Search listing is still the owner's open decision. |
| Redirect, 404 and header rules in `netlify.toml` (2026-12-04) | The build set in the Netlify dashboard publishes its own `_redirects` and `_headers`, while Netlify reads `netlify.toml` at the start of every build. The file has no `[build]` section, so the dashboard's build settings stay as they are. The earlier decision rows that say the site's Permissions-Policy blocks the camera describe the policy published with pull request #15 on 2026-12-04; before that it was not in effect. |
| `_redirects` and `_headers` kept, holding only a note | In case the dashboard build copies them, and so that anyone who opens them learns where the rules went. A check makes sure they hold no rules. |
| The 30-day cache rule for `/assets/*` left out of `netlify.toml` | It never took effect, and images there keep their names when they are replaced, so visitors could see an old image for a month. |
| Netlify's own parsers (`@netlify/redirect-parser` and `@netlify/headers-parser`, MIT licensed) as development tools | The check reads the rules the way Netlify does. They run only in tests and are never sent to browsers. |
| HSTS for habeshahubusa.com without `includeSubDomains` (2026-12-04) | Browsers keep the rule for a year, so with subdomains included, a future subdomain without https would stay unreachable that long. It can be added once every subdomain uses https. Recommended to the owner; the merge is their decision. |
| `interest-cohort=()` left out of Permissions-Policy | Browsers dropped that feature, and Chrome logs an error for it on every page. |
| Root addresses on the 404 page only | Netlify shows that page at any address. Other pages are served only at their own address, so their relative addresses work. A `<base href="/">` was not used: it would send the skip link (`#main`) to the homepage. |
| My progress compares the last 30 days with the 30 days before, and charts 12 weeks of 7 days ending today (2026-12-04) | Calendar months differ in length, and early in a month the current one has only a few days, so comparisons would be unfair. Rolling periods always compare the same number of days. |
| Averages over the days, nights and weigh-ins logged; activity as a weekly total | The brief forbids treating missing values as zero. Activity minutes add up, so the 30-day total is shown per week (times 7, divided by 30) to match the World Health Organization's 150 to 300 minutes a week. |
| A notice for weight loss faster than 2 lb (about 0.9 kg) a week | The CDC describes 1 to 2 lb a week as gradual, steady loss. The rate is the trend line through all weigh-ins of the 12 weeks, only with 3 or more weigh-ins at least 14 days apart, so one unusual day cannot set it off. The notice suggests a doctor; it sets no goal and gives no advice on eating. |
| No weight or calorie figures on My progress when an eating disorder is noted, no weight with weight tracking off, no general water reference with a fluid limit | The same rules as the rest of My Health. |
| Mood and gratitude notes left out of My progress | A chart of mood scores could read as a judgment of the person's mental health, which the brief rules out. Mood stays private in Mind & mood. |
| Charts drawn as SVG by a small file written for the project, not a chart library | No outside code, nothing loaded from another site, and it works with the page's strict Content Security Policy (no inline styles). Each chart has a keyboard reading, a spoken summary and a table view. |
| Today's water average, the 7-day water line on Move and the water part of reports count only the days with water logged | The same rule as everywhere else: a day with no water logged is not a day with no water. Today's own running total still starts at 0, because the person adds to it as they drink. |

## 3. Evidence

- Test numbers, problems found and limits: [TEST-RESULTS.md](TEST-RESULTS.md).
- Screenshots taken with made-up data: `docs/health/screenshots/`.
- Sources for every food, formula and article: [DATA-SOURCES.md](DATA-SOURCES.md),
  [CALCULATIONS.md](CALCULATIONS.md) and the source lists in `health-content.js`.
- Commits on the branch, and the GitHub Actions run for each push.

## 4. Blockers and limits of the build environment

| Blocker | Effect | What would remove it |
|---|---|---|
| Owner approvals not yet given (staging, launch, account sync, paid services) | Nothing can go live | The owner's decisions |
| No professional reviewers engaged | Content stays marked "not yet reviewed" | The owner engages reviewers |
| Direct requests to the live site were not permitted from the build environment, even after its network access included habeshahubusa.com | Production headers could not be checked directly; the 404 problem was found through the owner's own check and Netlify's records | A check from any normal browser, or the Netlify preview of a pull request ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 1) |
| Only Chromium is installed in the build environment | No Firefox, Safari or Edge testing | Real devices, or a CI browser matrix |
| Some official health sites were blocked from the build environment | A few sources were confirmed through search results rather than opened directly | The link check before launch in [CONTENT-SOP.md](CONTENT-SOP.md), section 5 |
| Google Fonts unreachable from the build environment | Screenshots show a fallback font | None needed; self-hosting fonts would also fix it |
