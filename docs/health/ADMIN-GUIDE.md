# My Health: administrator guide

For the site owner and anyone who maintains Habesha Hub. Written 2026-12-03 for the preview on the branch
`feature/health-wellness-center`. Read it together with [CONTENT-SOP.md](CONTENT-SOP.md) (how content is
reviewed) and [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md) (how changes go live and come back out).

## 1. What administrators can and cannot see

**Administrators cannot see anyone's health information, by design.** In the built version, everything a
person enters stays in their own browser:

- There is no server copy, no admin screen, no user list and no way to export or delete someone else's data.
- My Health has no analytics, ads, pixels, chat widgets or social embeds. Its Content Security Policy blocks
  scripts from other sites, and the browser test fails if the page breaks that policy.
- The sections of the page are `#` addresses (for example `#diary`). Browsers never send that part of an
  address to the server, and nothing a person types is posted anywhere. The one outside request is the
  optional barcode lookup, which goes from the person's browser straight to Open Food Facts with only the
  barcode number.
- Netlify keeps ordinary request logs for page loads (time, address, browser, IP address). They contain no
  health entries.

**Being the site owner or a directory admin gives no access to health data now or later.** The account sync
design (not built) has no administrator rule at all (see [ARCHITECTURE.md](ARCHITECTURE.md), section 5).

## 2. Everyday tasks

| Task | How |
|---|---|
| Fix or update an article, dish, food or safety message | Follow [CONTENT-SOP.md](CONTENT-SOP.md) section 4: a branch, the tests, the right reviewer, your approval. Articles and crisis text are in `health-content.js`, dishes in `health-recipes.js`, safety rules and formulas in `health-engine.js`, page text in `my-health.js`. |
| Update USDA food values | [CONTENT-SOP.md](CONTENT-SOP.md) section 5 ("Rebuilding the USDA food file"). Never edit `health-foods-data.js` by hand. |
| Change the shared site header or menu | Edit `tools/build-shell.js` and `site-shell.js`, then run `node build-pages.js` and commit every regenerated page. The automated checks reject pages that are out of date. |
| Hide the My Health tab quickly | [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md) section 6. |
| Change a redirect, a 404 rule or a security header | Edit `netlify.toml`, never `_redirects` or `_headers`: this site's Netlify build ignores those two files ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 1). Then run `npm run test:netlify` and check the change on the pull request's Netlify preview. |
| Edit the 404 page | Start every address in `404.html` with `/` (for example `/styles.css` or `/#directory`): Netlify shows that page at any address, such as `/places/<unknown>`, where a relative address would point inside the missing folder. The page build already writes the shared header that way. `npm run test:netlify` checks it. |
| Someone says their entries are gone | Entries live only in that browser. Clearing browser data, private windows, "Don't save (this visit only)" or a different device or browser all explain it. If they downloaded a backup, **My data**, **Restore from a backup** brings it back. Nobody at Habesha Hub can recover it. |
| Someone asks you to delete or send them their data | Habesha Hub holds no copy. Explain that **My data** shows, downloads and deletes everything, and that clearing the browser's site data also deletes it. Keep a record of the request and your reply, without any health details. Counsel should confirm this reply before launch ([PRIVACY-IMPACT.md](PRIVACY-IMPACT.md), sections 10 and 11). |
| Someone reports a wrong allergen, a wrong crisis number or a safety problem | Treat it as an incident (section 4). |
| Someone sends health details by email or the contact form | Reply without repeating them, delete the message once answered, and point them to [USER-GUIDE.md](USER-GUIDE.md). Never ask anyone for health details, screenshots of their diary or backup files. |

## 3. Running the checks

Run these from the repository folder before every change goes to review. They use made-up (synthetic) data
only.

```bash
npm install --ignore-scripts
npx playwright install chromium     # once, for the browser tests
node tools/validate-data.js
npm run test:netlify                # the site's Netlify rules: 404 pages, redirects, security headers
node build-pages.js && git diff --exit-code -- '*.html' sitemap.xml   # pages must already be up to date
npm run test:health                 # My Health: calculations, database isolation, browser and accessibility
npm test && npm run test:quality && npm run test:resume && npm run test:family
node tools/test-public-data.js
```

| Test file | What it proves |
|---|---|
| `tools/test-health-engine.mjs` | Formulas, unit conversions, energy floors, refusals for pregnancy, kidney disease and eating disorders, "missing is not zero", allergen screening that never says "safe", meal plans that respect patterns and allergies, progress periods and averages that leave out what was not logged, and the chart drawings. |
| `tools/test-health-db.mjs` | The account sync database design in a local in-memory Postgres (PGlite): one person cannot read or change another's rows, admins get nothing, nothing is saved without consent, export and deletion work. Nothing is sent to Supabase. |
| `tools/test-my-health.mjs` | The real page in Chromium: consent, saving, every view, allergy wording, the barcode lookup (with the network call replaced by a test reply), reports, backup and restore, deletion, no outside requests, no Content Security Policy violations, layouts at phone sizes, keyboard checks, the My progress charts (read by mouse, touch and keyboard), and 34 axe accessibility scans. Set `HH_OUTPUT_DIR=<folder>` to keep screenshots. |
| `tools/test-netlify-config.mjs` | The rules in `netlify.toml`, read with Netlify's own parsers: maintainer files such as `/docs/health/*` and `/supabase/health-phase1.sql` get the 404 page, no public page is hidden, old `/listing?id=` addresses move to the place pages, every page gets the security headers, no page uses what those headers turn off (camera, microphone, location, payments, frames), and every address in the 404 page starts at the site root. `_redirects` and `_headers` must hold no rules, because Netlify does not apply them on this site. It checks the file, not the live site: a Netlify preview confirms the rules. |

The same commands run in GitHub Actions on every push (`.github/workflows/validate.yml`).

## 4. Incidents

| Level | Examples | What to do |
|---|---|---|
| 1, same day | A wrong or missing allergen, a wrong crisis or emergency number, a safety rule that fails (for example a plan that suggests very low calories), any script or change that sends health entries off the device, a security hole such as code injection | Hide the feature or roll back at once ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md)), then fix, test and record it in the private review log. If personal health information may have left anyone's device, call counsel the same day: some laws set notice deadlines (for example 60 days under the FTC Health Breach Notification Rule, where it applies). |
| 2, within 2 business days | A wrong nutrient value, a source link that no longer says what we claim, a layout that hides a control | Fix in the next change, with the matching reviewer. |
| 3, next regular change | Typos, wording, small display issues | Normal workflow. |

Security reports go to the owner. Never discuss an open security problem in a public GitHub issue: the
repository is public.

## 5. Rules for account sync, if it is approved

Nothing here exists yet. These rules are conditions for building it.

1. **A separate Supabase project for health data**, with as few members as possible, each with two-step sign-in.
   Directory and Family Hub admins are not members.
2. **Dashboard access means access to all health data.** Supabase's dashboard, its SQL editor and the
   service-role key all bypass the row rules. Membership is therefore the real control.
3. **The service-role key never goes in page code, the repository or build logs.** Keep it only in server-side
   secret settings, rotate it on any doubt, and list who can see it.
4. **No routine access.** Support questions are answered without opening anyone's records; people export and
   delete their own data with the built-in functions.
5. **Emergency access only** for a legal demand or a security investigation, with your written approval, a
   stated reason, a second person present, and an entry in a private access log. The draft table
   `health.audit_events` records only a person's own consent, export and deletion events, so an administrator
   access log must be added before account sync launches.
6. **Backups:** deleted data stays in backups until they expire (7 days on Supabase Pro). The privacy notice
   must say so.
7. **Inactive accounts:** `health.purge_inactive` is not callable by signed-in users; schedule it only after
   the retention period is decided with counsel.

## 6. Things that must never happen

- Adding analytics, advertising, tracking pixels, chat, social media embeds or any other outside script to
  `my-health.html`.
- Selling, sharing or using health information for advertising, or using it to pay for the service.
- Marking content "reviewed" without a real, recorded review.
- Turning on a feature listed as "Not available yet" (health records, AI assistant, photo estimates, device
  connections) before the reviews in [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md).
- Putting keys or passwords in the repository.
- Publishing a translation of health text that a qualified translator and a second reviewer have not checked.
