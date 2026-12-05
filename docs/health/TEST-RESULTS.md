# Test results and unresolved issues

**Run on 2026-12-03** on the branch `feature/health-wellness-center`, in a Linux build container with Node
22.23.5, Playwright 1.63.0 with Chromium 158, axe-core 4.14.0 and PGlite 0.6.1 (an in-memory Postgres).
GitHub Actions runs the same suites with Playwright 1.62.1 on every push. All data used in testing is made up.
On 2026-12-04 one check was added to the site quality suite and two to the My Health page suite (section 3), and
every suite was run again: all pass. Later that day a new suite for the site's Netlify rules was added
(section 1), after the 404 rules and security headers turned out not to be in effect on the live site (issue
10). It had 60 checks; a 61st was added after the owner's look at a Netlify preview showed the 404 page without
its styles (section 3). Every suite was run again after each change: all pass. In the evening the My progress
page was added: 56 checks went into the engine suite, and 59 checks and 4 axe scans into the page suite
(sections 1 and 3). Three more page checks came with a water display fix the owner approved afterwards
(section 3). Every suite was run again: all pass.

**Result: every check passed.** Nothing was skipped. The whole run takes about 90 seconds. The times in section 1
are from the last run, on 2026-12-04.

## 1. Results by suite

| Suite | What it covers | Result | Time |
|---|---|---|---|
| `tools/test-health-engine.mjs` | My Health calculations: units, BMI, energy needs and safety floors, refusals, nutrient targets, unknown values, recipes, allergen screening, meal plans, grocery lists, activity, progress over time (7-day and 30-day periods, averages over logged days only, weight trend) and the chart drawings | **162 passed**, 0 failed | 0.1 s |
| `tools/test-health-db.mjs` | The account sync database design on a local database: consent before storage, cross-account isolation, admin isolation, export, deletion, age and safety checks | **55 passed**, 0 failed | 1.6 s |
| `tools/test-my-health.mjs` | The page in Chromium: every view, consent, saving, allergy wording, barcode lookup (success, not found, network failure, hostile data), reports, backup and restore (including hostile and broken files), deletion, no outside requests, no Content Security Policy violations, phone layouts, keyboard and focus checks, accessibility, and My progress (the cards, the charts and their tables, reading a chart by mouse, touch and keyboard, the fast weight loss notice, and what is hidden for an eating disorder, with weight tracking off or with a fluid limit) | **313 passed**, 0 failed, **34 axe scans** with no violations | 17.6 s |
| `tools/test-quality.js` | Whole-site quality: links, page structure, accessibility of existing pages | 930 passed, 42 axe scans | 12.6 s |
| `tools/test-improvements.js` | Existing Daily Life Tools | 125 passed | 6.0 s |
| `tools/test-resume.js` | Existing resume builder | 134 passed | 23.4 s |
| `npm run test:family` | Existing Family Hub (two database suites and the browser suite) | 52, 26 and 90 passed | 21.6 s |
| `tools/test-netlify-config.mjs` | The site's rules in `netlify.toml`, read with Netlify's own parsers: the 404 page for maintainer files, no public page hidden, the old `/listing?id=` move, the security headers, `_redirects` and `_headers` empty of rules, no page using what the headers turn off, and a 404 page that works at any address. It checks the files, not the live site | **61 passed**, 0 failed | 0.2 s |
| `tools/test-public-data.js` | No private notes or database clients in public files | Passed | 0.1 s |
| `tools/validate-data.js` | Directory data | 0 errors, 3 warnings (existing directory listings, unrelated to My Health) | 0.0 s |
| `node build-pages.js` then `git diff --exit-code` | Generated pages are up to date | No differences | 0.2 s |

## 2. Coverage of the brief's testing list

| Requested | Covered | How, or why not |
|---|---|---|
| Unit tests | Yes | Engine suite. |
| Integration tests | Yes | The browser suite runs the real page with the real engine, data files and storage. |
| End-to-end tests | Yes, in Chromium | Consent, profile, diary, plans, allergy center, reports, backup, restore and deletion, as a person would do them. |
| Authentication tests | Partly | There is no sign-in yet. The database suite tests signed-out and signed-in roles at the database level. |
| Cross-account isolation | Yes, on a local database | Person B cannot read, change or delete person A's rows in any table; a directory admin sees nothing. |
| Nutrition calculations | Yes | Formulas checked against hand-worked values, including BMI boundaries and energy floors. A dietitian has not verified them. |
| Allergen filtering | Yes | Major allergens and gluten in dishes and typed labels, "may contain" statements, other allergies shown as not checked automatically, and plans that exclude declared allergens. |
| Unknown ingredient handling | Yes | Missing nutrients stay unknown and totals say they are partial; unknown ingredients make allergy results "incomplete", never "safe". On My progress, days, nights and weigh-ins that were not logged are left out of averages, never counted as zero. |
| Unsafe recommendation prevention | Yes | Energy floors, the 1 pound a week cap, refusal of underweight goals, no energy targets in pregnancy, breastfeeding, kidney disease or an eating disorder, and no skipped meals in fasting plans. On My progress: no weight or calorie figures with an eating disorder noted, no weight chart with weight tracking off, no general water reference with a fluid limit, and a notice to talk with a doctor when weigh-ins show a loss faster than 2 lb (about 0.9 kg) a week. |
| Outside service failure | Yes | Barcode lookup with a network failure, a "not found" reply and hostile data (code injection attempts are shown as plain text). |
| Data deletion and export | Yes | Page: JSON backup, diary CSV, report, restore, stop saving, delete all. Database: export and deletion functions. |
| Accessibility | Automated only | 34 axe scans (WCAG 2.0 to 2.2 A and AA), keyboard checks, focus not hidden under the header, 24 px targets, chart values readable by keyboard and as a table. No screen-reader testing yet. |
| Mobile responsiveness | Emulated | 320 px wide and a Pixel 7 profile, all views, no sideways scrolling. No real phones yet. |
| Cross-browser compatibility | **No** | Only Chromium is available in the build environment. Firefox, Safari, Edge, iPhone and Android are untested. |
| Performance | Measured | About 100 KB on a first visit (measured on 2026-12-03); the My progress code adds about 12 KB, compressed. Building all dishes takes about 1.3 ms and a 30-day plan about 0.4 ms. |
| Existing site regression tests | Yes | All existing suites pass (section 1). |
| Data follows the person across devices | **No** | Not built: needs account sync, which is waiting for the owner's decision ([ROADMAP.md](ROADMAP.md)). |

## 3. Problems the tests found, and what was done

| Problem | Found by | Fix | Guard now in place |
|---|---|---|---|
| A small older adult whose maintenance energy is already below the safety floor got a "gradual loss" target above maintenance | Engine test | No weight-loss goal when maintenance is at or below the floor | Engine test |
| BMI could show "25.0" with the label for 24.96 ("Healthy weight") | Browser test | The label now follows the value shown | BMI boundary tests |
| Small grocery amounts could round down to 0 g, and a plan could repeat a dish within one day | Engine test and plan review | Amounts round up to at least 1 g; no dish twice in one day | Engine tests |
| After a download, a hidden download link stayed in the page with no name, reachable by keyboard | axe scan | The link is removed after use | axe scans |
| Checkboxes were smaller than 24 px on phones | Browser test (target size) | 24 px boxes | Target-size test |
| Focus could hide under the sticky header when tabbing backwards (up to 12 controls in one view) | Browser test written for WCAG 2.2, 2.4.11 | Scroll padding set from the header's measured height | Focus tests on desktop and two phone sizes; 0 hidden now |
| A planner checkbox sat above its label | Screenshot review | Form label style no longer applies to checkboxes | Layout test (fails without the fix) |
| A dish page showed the serving weight twice | Screenshot review | Weight added only when the label lacks one | Browser test |
| Meal plans with a calorie target used a cup of coffee or tea, doubled, as a snack | Screenshot review | With a target, only dishes that supply a real share of the meal are chosen | Two engine tests |
| "day(s)", "item(s)", "(10-35% of calories (AMDR))", "1500 kcal" | Screenshot review | Proper singular and plural, "10 to 35% of calories, the AMDR", "1,500" | Engine test for the number format |
| The database design did not hold everything the page stores (the 18th-birthday answer, other allergies, "may contain" on custom foods, saved recipes) and allowed two water totals for one day | Comparing the design with the page's data | Columns, a saved-recipes table and checks added, including the rule that an eating-disorder answer turns calorie and weight tracking off | New database tests |
| The homepage menu overflowed at 1280 px (already failing on `main` before this work; the new menu link made it slightly worse) | Existing quality suite | Header layout fixed in `redesign.css` | Existing quality suite |
| Daily Life Tools buttons had too little contrast while the mouse was over them: 4.29:1, under the 4.5:1 minimum. The shared site styles make their text `#0e7c57`, which is too light for that page's hover color. Already the case on `main` | The existing site quality suite, which caught it only now and then (section 6) | Darker text while hovered (`#0a5e42`, 6.35:1) in `daily-tools.css`; red buttons and the selected tool keep their colors | A new scan hovers a tool button on purpose |
| The skip link changed the address to `#mh-main`. The page reads the address to pick the view, so it switched to Today, dropped anything typed but not saved, and moved focus to the Today heading a moment later | The page suite on GitHub after the merge, which saw the late focus move only sometimes (section 6) | The skip link moves focus itself and leaves the address alone | Two checks: the address stays the same, and from the Food diary the view and the typed text stay |
| The site's 404 rules and security headers were never applied: the build set in the Netlify dashboard publishes its own `_redirects` and `_headers`. The live site served `/docs/health/README.md`, and old `/listing?id=` links moved only through the browser script | A check after the second release: the owner opened `/docs/health/README.md` on the live site and the document showed. Netlify's deploy summaries and request logs then confirmed it (issue 10) | The same rules moved to `netlify.toml`, which Netlify reads at the start of every build; `_redirects` and `_headers` hold only a note. Published on 2026-12-04 with pull request #15, after its Netlify preview showed the rules in effect | `tools/test-netlify-config.mjs`, run in CI on every push |
| The 404 page lost its styles, menu script and working links at nested addresses such as `/docs/health/README.md` or `/places/<unknown>`: it used relative addresses, which the browser looked up inside the missing folder. Already the case on the live site for any nested missing address; the new 404 rules make such addresses more common | The owner's check of `/docs/health/README.md` on the Netlify preview of pull request #15: the 404 page showed, unstyled | Every address on the 404 page now starts at the site root. The page build writes them that way for this page only, because Netlify shows it at any address | A check in `tools/test-netlify-config.mjs` (fails without the fix). The fix was also checked once in a local browser at three nested addresses: 14 failures before, none after |
| On Today, a week or a month of water was averaged over every day, so days with nothing logged counted as 0: a week with 1,500 ml and 2,500 ml logged on two days showed 19 fl oz a day instead of 68 | Comparing Today with My progress, which averages only the days logged | Today averages water over the days with water logged and says how many | A browser check (failed before the fix) |
| Chart tooltips near the right edge wrapped onto extra lines on a 320 px screen | Screenshot review | Tooltips take the width of their text | A browser check at 320 px (failed before the fix) |
| Reading a week with nothing logged left no mark on the chart, so it was unclear which week the tooltip meant | Screenshot review | A light band marks the week being read, logged or not | An engine check and a browser check (both failed before the fix) |
| An open tooltip could cover the number printed above the newest week | Screenshot review | That number steps aside while a tooltip is open and comes back when it closes | Two browser checks (the first failed before the fix) |
| The band for the week being read was hard to see in dark mode | Screenshot review | The band uses the page's line color | Screenshot review only |
| A chart tooltip opened by hovering could be closed with Escape only while the chart had keyboard focus. WCAG 1.4.13 asks for a way to close it without moving the pointer or the focus | Accessibility review while writing these documents | Escape closes any open chart reading | A browser check (failed before the fix) |
| The 7-day water line on Move, water & sleep and the water part of reports showed "0 fl oz" for days with nothing logged | Noticed while fixing the Today average; fixed after the owner agreed | The 7-day line says "not logged" for those days; reports list only the days with water logged, or "No entries." | Three browser checks (all failed before the fix) |

Test mistakes that were fixed (not product problems): a database test expected 12 tables instead of 11, two
browser tests waited for a view without opening it first, and an accessibility-scanner option itself
requested a font that the page's security policy correctly blocked.

**Proof that the tests can fail:** a deliberately weakened copy of the database design (everyone can read
every row) failed 6 isolation tests; the layout test fails without the checkbox fix; the focus test finds up
to 12 hidden controls without the scroll-padding fix; the new hover scan fails without the Daily Life Tools fix; the two new skip link checks fail without the skip link fix.
The My progress checks were written before the code they test. Before the page code existed, 37 of the 53 page
checks written then failed; the other 16 check what must hold with or without the page, such as mood never
showing and no sideways scrolling. The engine checks for the progress functions also failed first. Each fix in section 3 for My progress, apart from the dark mode band,
was preceded by a check that failed without it.
The Netlify suite was run on a scratch copy broken in ten ways: with the old `_redirects` restored (1 check
failed), without the `/docs/health/*` rule (21 failed), with a 404 rule for `/places/*` (1), with an `<iframe>`
added to a page (1), with `X-Frame-Options` weakened to `SAMEORIGIN` (1), with a `[build]` section added (1),
with broken TOML (48), with an emergency 404 rule for My Health but without the step that marks it as
deliberate (1), with one relative address put back in the 404 page (1), and with the page build from before the
404 fix (1). With the full emergency steps in [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 6,
all 61 checks pass.

## 4. Unresolved issues and limits

| # | Issue | Impact | Next step |
|---|---|---|---|
| 1 | Not tested in Firefox, Safari, Edge or on real iPhone and Android devices | Browser differences could break layout or storage | Test on real devices before launch |
| 2 | No screen-reader testing (NVDA, JAWS, VoiceOver, TalkBack) | Automated scans find only part of the problems | Accessibility reviewer with screen-reader users |
| 3 | No professional review of any content (dietitian, clinician, lawyer, cultural reviewers, translators) | The page says "not yet reviewed"; numbers and safety rules are unverified by experts | [CONTENT-SOP.md](CONTENT-SOP.md) |
| 4 | Entries live only in the browser; no sync across devices | Can be lost by clearing browser data; the brief asks not to rely on browser storage alone | Owner decision on account sync |
| 5 | Browser storage is limited (about 5 MiB per site) | Heavy daily loggers could fill it after roughly one to two years; the page shows usage and warns early | A more compact storage format |
| 6 | 18 pages of the site have no Content Security Policy | A script problem on one of them could read My Health entries, which share the same website storage | A policy on those pages, or My Health on its own subdomain ([THREAT-MODEL.md](THREAT-MODEL.md), T2) |
| 7 | Fonts load from Google Fonts | Visitors' IP addresses reach Google; the tests replace the font files | Self-host the fonts |
| 8 | The "dancing" activity uses a mid-range MET value (5.0), not one Compendium entry | Small error in activity calorie estimates | Re-check all MET values against the 2024 Compendium tables |
| 9 | No Amharic or Tigrinya version; Amharic names are drafts; Tigrinya names hidden | Not yet usable in those languages | Phase 3 translation and review |
| 10 | Confirmed on 2026-12-04: none of the rules in `_redirects` and `_headers` were applied, because the build set in the Netlify dashboard publishes its own copies. Every deploy checked since 2026-11-03 reported 4 redirect rules and 1 header rule, whatever the files held | Maintainer files such as `/docs/health/README.md` could be downloaded from the site (no personal data, and public on GitHub anyway); old `/listing?id=` links moved only through the browser script; the security headers are probably missing on every page (not checked directly) | Rules moved to `netlify.toml` and published on 2026-12-04 (pull request #15). Its preview and the production deploy both reported 22 redirect rules and 2 header rules, and the preview showed the 404 page at `/docs/health/README.md`. Still to do: look at the live site's response headers in a browser ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 5) |
| 11 | No independent security test | Automated checks cannot replace one | Before account sync at the latest |
| 12 | Reminders show only while the page is open | By design (nothing leaves the device) | None needed; explained in the user guide |

## 5. How to reproduce

The commands are in [ADMIN-GUIDE.md](ADMIN-GUIDE.md), section 3. With `HH_OUTPUT_DIR=<folder>` set, the
browser suites also save screenshots and the axe results. Logs from this run are not committed; the numbers
above are copied from it.

## 6. GitHub Actions on the pushed branch

The branch was pushed on 2026-12-04 (latest commit `2c703ce` at the time), and both workflows ran on it:

| Workflow | Result |
|---|---|
| Public data security | Passed. |
| Validate website, first attempt | Cancelled by the job's 10-minute limit before any test ran. The runner's Ubuntu package mirror stalled while installing the browser's system packages; the same step took 15 seconds on `main` the day before. No code was involved. |
| Validate website, re-run | Passed in about 80 seconds, with the same counts as the local run at the time: engine 106, database 55, browser 249 with 30 axe scans, site quality 929 with 41 scans (one scan was added later, see below), Daily Life Tools 125, resume builder 134. |

If the stall happens again, re-run the job. If it keeps happening, raise `timeout-minutes` in
`.github/workflows/validate.yml`.

The next push (`87bbb34`, two documents only) failed once in a different way: the existing site quality suite
reported a color-contrast problem on a Daily Life Tools button (`button[data-key="requests"]`), and the re-run
passed. Repeating the suite's steps locally reproduced it: 8 failures in 240 scans on this branch and 2 in 240 on
`main`, so this work did not cause it. The cause was a real accessibility problem that the scan saw only some of
the time. Daily Life Tools buttons had 4.29:1 contrast while hovered, and clicking a tool moves focus to the
workspace and scrolls the page, which can leave another button under the mouse pointer while the scan runs. After
the fix in section 3, the same 240 scans showed no failures and the suite passed 5 times in a row.

After the merge into `main` on 2026-12-04, the first "Validate website" run stalled on the package mirror again and
was cancelled. The re-run failed one My Health check, "skip link lands on main", which had passed in every earlier
run. The cause was the skip link bug in section 3: the check looked at the focus before or after the late focus
move, depending on timing.

Both workflows passed on the first run for every commit of pull request #15 (`e8c8f8b` and `cae55fd`, as pushes
and as a pull request) and for its merge commit `f981fac` on `main`, with the same counts as the local run,
including 61 Netlify checks.

The same held for pull request #16, My progress (`8eb6e15` and `109f2be`, as pushes and as a pull request), and for
its merge commit `6465c5a` on `main`: engine 162, database 55, page 313 with 34 axe scans, Netlify 61, site quality
930 with 42 scans, Daily Life Tools 125 and resume builder 134.
