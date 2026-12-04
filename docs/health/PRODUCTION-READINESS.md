# Production readiness assessment

Assessed 2026-12-03 for the staging version on the branch `feature/health-wellness-center`.

## Verdict

**Ready for the owner's staging review. Not ready for public launch yet.**

**Update, 2026-12-04:** the owner decided to merge and publish My Health before the checklist in section 2 was
finished. The open items still apply, and the page keeps saying its content has not been reviewed yet.

The built features work and pass every automated test ([TEST-RESULTS.md](TEST-RESULTS.md)). They keep health
information on the person's own device, so launching them adds no server-side health data and no new cost.
What is missing before a public launch is mostly outside code: the professional reviews the brief asks for
(legal, clinical, dietitian, cultural), testing on real phones, other browsers and screen readers, and a few
site-wide security fixes.

## 1. Scorecard

| Area | State | Evidence | Before launch |
|---|---|---|---|
| Features | Built and working in staging | [ROADMAP.md](ROADMAP.md), [TEST-RESULTS.md](TEST-RESULTS.md) | Owner review |
| Safety rules (energy floors, refusals, fasting, crisis lines) | Built and tested | Engine and browser tests | Clinician review |
| Nutrition data | USDA-based; unknown values stay unknown; dishes are labeled estimates | [DATA-SOURCES.md](DATA-SOURCES.md), [CALCULATIONS.md](CALCULATIONS.md) | Dietitian review |
| Allergy features | Never says "safe"; incomplete data warns; emergency steps shown first | Tests in both suites | Clinician and dietitian review of the wording |
| Privacy | Nothing stored without consent; nothing leaves the device except a barcode number on request; no analytics or ads | [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) | Counsel review; privacy policy update |
| Security of the page | Strict Content Security Policy on My Health; no outside requests; injection tests pass | [THREAT-MODEL.md](THREAT-MODEL.md) | Site-wide fixes in section 2 |
| Accessibility | 34 automated scans and keyboard checks pass | [ACCESSIBILITY.md](ACCESSIBILITY.md) | Screen-reader testing |
| Browsers and devices | Chromium, including emulated phones | [TEST-RESULTS.md](TEST-RESULTS.md) | Safari, Firefox, Edge, real iPhone and Android |
| Content | 10 articles with sources, each marked "Not yet reviewed" | `health-content.js`, [CONTENT-SOP.md](CONTENT-SOP.md) | Reviews, then update the status labels |
| Culture and language | 24 dishes and drinks with culture notes; Amharic names marked as drafts; Tigrinya hidden; English only; no photos | [CONTENT-SOP.md](CONTENT-SOP.md) | Cultural review; translations can follow launch |
| Operations | Admin guide, deployment and rollback steps, content procedure | [ADMIN-GUIDE.md](ADMIN-GUIDE.md), [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md) | Name the reviewers; start the private review log |
| Cost | No new cost for the on-device version | [COSTS.md](COSTS.md) | Quotes for the professional reviews |

## 2. Launch checklist

Everything here should be done, or knowingly accepted in writing by the owner, before merging.

**Reviews**
- [ ] The owner has tried the staging version on a computer and a phone (gate G1).
- [ ] Counsel has answered the questions in [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md), section 11, and approved
      the privacy text.
- [ ] A registered dietitian has reviewed the dish estimates, food choices, planner rules and nutrition
      articles.
- [ ] A clinician has reviewed the safety rules, the allergy and diabetes text and the crisis information.
- [ ] Ethiopian and Eritrean community reviewers have checked dish names, recipes, culture notes and fasting
      guidance.

**Testing**
- [ ] Real-device testing: Safari on iPhone, Chrome on Android, and Firefox, Safari and Edge on computers.
- [ ] Screen-reader passes (NVDA, JAWS, VoiceOver, TalkBack) and a Windows high-contrast check.
- [ ] Community testing with made-up data, including older adults and people who fast.

**Content checks**
- [ ] Crisis lines and emergency steps checked against the official pages within the last 3 months.
- [ ] Every source link opened and still supports its summary.
- [ ] Activity MET values re-checked against the 2024 Compendium tables.

**Site and security**
- [ ] The rules in `netlify.toml` checked on the live site in a browser: the 404 page at
      `/docs/health/README.md` and the security headers. They were confirmed on a Netlify preview and published
      on 2026-12-04 (pull request #15: 22 redirect rules, 2 header rules). The copies in `_redirects` and
      `_headers` were never applied ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 1).
- [ ] A Content Security Policy on the 18 pages that lack one, or My Health on its own subdomain.
- [ ] Fonts self-hosted, or the privacy text mentions Google Fonts.
- [ ] Branch protection on `main` that requires the checks to pass, and two-step sign-in on the GitHub and
      Netlify accounts.
- [ ] Search listing decided (the page is currently `noindex` and not in the sitemap).
- [ ] The owner's written approval to merge (gate G3).

## 3. Can follow the launch

- Amharic and Tigrinya versions (Phase 3), after professional translation and review.
- A more compact storage format, before heavy users approach the browser's storage limit.
- Dish photos with recorded rights.
- Serving the health scripts from `/assets/` with versioned names to cut repeat requests.

## 4. Must not be switched on without new reviews

Account sync, the AI assistant, photo and label estimates, voice logging, device connections and health
records. Each has its own conditions in [ROADMAP.md](ROADMAP.md) and [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md),
section 9.

## 5. Notes about the rest of the site

- **`main` was failing its checks (fixed 2026-12-04).** The "Validate website" workflow failed on the last two
  commits of `main` before this work (2026-12-02 and 2026-12-03) because the homepage menu overflowed at
  1280 px. The fix in `redesign.css` was released with My Health (pull request #13). The checks on `main` have
  passed since the skip link fix (pull request #14); the release of #13 itself failed one My Health check
  because of that bug ([TEST-RESULTS.md](TEST-RESULTS.md), section 6).
- **Daily Life Tools buttons had low contrast while hovered (fixed 2026-12-04, pull request #13).** The shared
  site styles made their text too light for that page's hover color (4.29:1, under the 4.5:1 minimum). This was
  on the live site until then, and it made the site checks fail at random. The fix is one rule in `daily-tools.css`, with a new test.
- **None of the site's 404 rules or security headers were in effect (found 2026-12-04).** The build set in
  the Netlify dashboard publishes its own `_redirects` and `_headers`, so the repository's copies were ignored
  for the whole site, not only My Health. Maintainer files could be downloaded from the website, old
  `/listing?id=` links moved only through the browser script in `places.js`, and the security headers were
  probably missing. Nothing private was exposed: those files hold no personal data and are public on GitHub.
  The fix moved the same rules to `netlify.toml`, with a check on every push, and was published on 2026-12-04
  (pull request #15) after its Netlify preview showed the rules in effect.
- **The `security/` folder has no 404 rule.** It holds an October release-risk note and a read-only database
  inventory script. Both are already public on GitHub, so serving them on the website adds little exposure,
  but a `[[redirects]]` block for `/security/*` in `netlify.toml` would match how `/tools/*` is handled. This
  is outside My Health and was left unchanged.

## Owner decisions

These are yours because they involve money, production, sensitive health data, sharing data with outside
services or legal uncertainty. Nothing below has been started.

| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | Approve the staging version | Approve, or ask for changes | Try it first ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 2) |
| 2 | When to launch | After the checklist in section 2, or earlier with written acceptance of open items | After the checklist |
| 3 | Store health data on a server (account sync) | Stay on-device only; a separate Supabase project for health data (about $25 a month on the Pro plan in its own organization, which also keeps its members separate; about $10 a month more inside an organization that already pays for Pro); or the existing project | Launch on-device only; decide after counsel. If approved, use a separate project |
| 4 | Engage counsel | A privacy lawyer familiar with state consumer health data laws | Before launch, and again before account sync |
| 5 | Engage reviewers | Dietitian, clinician, cultural reviewers, translators, accessibility reviewer | Get quotes ([COSTS.md](COSTS.md), section 6) |
| 6 | Site-wide security hardening | A Content Security Policy on the 18 pages without one, or a My Health subdomain (a DNS change and a separate Netlify site) | The policy on the 18 pages: smaller change, protects the whole site |
| 7 | Fonts | Self-host (free) or keep Google Fonts | Self-host |
| 8 | Account protection | Branch protection and two-step sign-in | Turn both on |
| 9 | Search listing | List the page in search engines, or keep it unlisted | List it at launch; the page holds no personal data |
| 10 | Dish photos | Commission, community photos with written permission, or none for now | Launch without; add with recorded rights |
| 11 | AI assistant (Phase 4) | Pursue later or not at all; provider choice; monthly spending cap | Decide after launch, with counsel |
| 12 | Merge to `main` (publishes to production) | Your approval only | After decisions 1 and 2 |
