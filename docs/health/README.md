# Habesha Health & Wellness Center ("My Health"): project documents

"Eat Well. Live Well. Stay Healthy." These documents cover the My Health tab of habeshahubusa.com.

**Status on 2026-12-04:** My Health is live on habeshahubusa.com, published from `main` at the owner's request.
The page stays out of search results for now
(`noindex`, not in the sitemap). Nothing in it has been reviewed by a physician, registered dietitian, lawyer, cultural
reviewer or translator yet. The repository is public, so everything in this folder is public on GitHub.

**Correction, 2026-12-04:** until pull request #15 was published that day, the live site served this folder.
The 404 rule for `/docs/health/*` in `_redirects` was never applied, because the build set in the Netlify
dashboard publishes its own `_redirects`; the security headers in `_headers` were not applied either. The rules
now live in `netlify.toml`, published with pull request #15
([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md#1-how-the-site-is-deployed-today)). Nothing private was
exposed: these files hold no personal data. `docs/_config.yml` keeps GitHub Pages from publishing
this folder.

## The 18 requested deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | Comprehensive research report (with the audit of the existing site) | [RESEARCH.md](RESEARCH.md) |
| 2 | Competitor comparison matrix | [RESEARCH.md, section 4](RESEARCH.md#4-competitor-comparison-matrix) |
| 3 | Prioritized feature requirements | [FEATURES.md](FEATURES.md) |
| 4 | Technical architecture diagram | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 5 | Database schema and migrations | [`supabase/health-phase1.sql`](../../supabase/health-phase1.sql) (not applied), described in [ARCHITECTURE.md](ARCHITECTURE.md#5-account-sync-design-not-built-not-applied) |
| 6 | Privacy impact assessment | [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) |
| 7 | Cybersecurity threat model | [THREAT-MODEL.md](THREAT-MODEL.md) |
| 8 | API and data-source inventory | [DATA-SOURCES.md](DATA-SOURCES.md) |
| 9 | Cost and scalability analysis | [COSTS.md](COSTS.md) |
| 10 | Responsive UI/UX designs | [DESIGN.md](DESIGN.md) and the working page `my-health.html` |
| 11 | Functional staging application | `my-health.html` on the feature branch; how to open it: [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md#2-staging) |
| 12 | Automated testing suite | `tools/test-health-engine.mjs`, `tools/test-health-db.mjs`, `tools/test-my-health.mjs` (`npm run test:health`, also in CI); the site's Netlify rules: `tools/test-netlify-config.mjs` |
| 13 | Test results and unresolved issues | [TEST-RESULTS.md](TEST-RESULTS.md) |
| 14 | Administrative user guide | [ADMIN-GUIDE.md](ADMIN-GUIDE.md) |
| 15 | End-user guide | [USER-GUIDE.md](USER-GUIDE.md) |
| 16 | Deployment and rollback procedures | [DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md) |
| 17 | Maintenance and content review SOP | [CONTENT-SOP.md](CONTENT-SOP.md) |
| 18 | Production readiness assessment | [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md) |

Also: [IMPLEMENTATION-LOG.md](IMPLEMENTATION-LOG.md) (work done, decisions, evidence, blockers),
[ROADMAP.md](ROADMAP.md) (six phases), [CALCULATIONS.md](CALCULATIONS.md) (every formula and its source) and
[ACCESSIBILITY.md](ACCESSIBILITY.md) (WCAG 2.2 AA approach and measured contrast).

## Code map

| File | What it is |
|---|---|
| `my-health.html`, `my-health.css`, `my-health.js` | The page, its styles (light and dark) and its logic. Browser only. |
| `health-engine.js` | Pure calculation functions (units, BMI, energy, targets, recipes, allergen screening, meal plans, progress over time). |
| `health-charts.js` | Draws the My progress charts as SVG from numbers the page passes in. No data of its own. |
| `health-foods-data.js` | 76 foods generated from USDA FoodData Central by `tools/health/build-foods.js`. Do not edit by hand. |
| `health-recipes.js` | 33 dishes (24 Ethiopian and Eritrean, 9 everyday) with assumptions, culture notes and steps. |
| `health-content.js` | 10 education articles, allergy guidance and crisis resources, each with sources. |
| `supabase/health-phase1.sql` | Database design for optional account sync. Not applied; needs owner approval. |

## Decisions that need the owner

See [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md#owner-decisions). In short: production launch, any cloud
storage of health data, legal review, clinical and dietitian review, cultural and translation review,
photo rights, and any paid service.
