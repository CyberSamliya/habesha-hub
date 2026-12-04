# Cost and scalability analysis

Prepared 2026-12-03. Prices were taken from the providers' pricing pages and, where noted, third-party
summaries during November and December 2026. **Prices and free tiers change; nothing here is a quote.** No paid
service has been bought or switched on for this project, and none will be without the owner's approval.

"Users" below means monthly active users of My Health.

## 1. Summary

| Monthly users | Built preview (static page) | Account sync (if approved) | Phase 4 AI assistant (if approved) |
|---|---|---|---|
| 100 | About 4 Netlify credits; no new cost | $25 a month recommended (paid database plan for backups) | About $0.15 to $6 a month |
| 1,000 | About 39 credits | About $25 a month | About $1.40 to $56 a month |
| 10,000 | About 390 credits (more than the free plan's 300 on its own) | About $26 a month, plus a possible larger database server | About $14 to $560 a month, plus server-function time |
| 100,000 | About 3,900 credits (roughly $26 a month at credit-pack prices) | About $39 a month plus a larger database server (quote needed) | About $140 to $5,600 a month, plus server-function time |

One-time professional reviews (legal, clinical, dietitian, cultural, translation, accessibility, security) are
likely to cost more than the infrastructure for the first year. They need quotes (section 6).

## 2. The built static page (Netlify)

### Usage assumptions

| Item | Estimate | Basis |
|---|---|---|
| First visit | About 100 KB compressed (page, five health scripts, styles, shared site scripts) | Measured file sizes after gzip |
| Repeat visit | About 6 KB, mostly the page itself and "not modified" replies | Browser cache with revalidation |
| Requests per visit | About 12 | Files loaded by `my-health.html` |
| Visits per user per month | 15 | Assumption |
| Per user per month | About 176 requests and 0.2 MB | From the rows above |

Fonts come from Google, not Netlify. Food data, calculations and storage all run in the browser, so server
load grows only with page delivery.

### Netlify credit prices (credit-based plans)

| Item | Credits |
|---|---|
| Bandwidth | 20 per GB |
| Web requests | 2 per 10,000 |
| Server functions (not used by the built page) | 10 per GB-hour |
| Production deploy | 15 per deploy |
| Free plan allowance | 300 per month |
| Extra credits | $10 per 1,500 credits |

Paid plans were listed at $9 (Personal) and $20 (Pro) a month in third-party summaries; confirm on Netlify's
pricing page and in the owner's account, which already serves the rest of the site.

### My Health's share

| Monthly users | Requests | Bandwidth | Credits a month | Approximate cost |
|---|---|---|---|---|
| 100 | 17,600 | 0.02 GB | About 4 | Within any plan |
| 1,000 | 176,000 | 0.2 GB | About 39 | Within any plan, alongside the rest of the site |
| 10,000 | 1.76 million | 2 GB | About 392 | Above the free allowance by itself; a paid plan or credit packs |
| 100,000 | 17.6 million | 20 GB | About 3,920 | About $26 a month at credit-pack prices, or a plan with more credits |

Requests, not bandwidth, drive the cost. Serving the health scripts with versioned file names and a long cache
rule in `netlify.toml` would cut repeat-visit requests by about two thirds. That is a small, reversible change
for later. (A 30-day cache rule for `/assets/*` was written in `_headers` but never took effect, and it was left
out of `netlify.toml`: images there keep their names when they are replaced, so visitors could see an old
image for a month.)

## 3. Account sync (designed, not built)

### Supabase prices

| Plan | Price | Includes |
|---|---|---|
| Free | $0 | 500 MB database, up to 2 active projects, pauses after a week without activity, no daily backups. Monthly active user limits differ between sources (50,000 or 10,000) |
| Pro | $25 a month per organization | 8 GB disk, 100,000 monthly active users, 250 GB egress, daily backups kept 7 days, $10 compute credit (covers one small project) |
| Overage | | $0.00325 per extra monthly active user; $0.125 per extra GB-month of disk |
| Extra project | About $10 a month for a small server | Relevant if health data gets its own project, as recommended in [ARCHITECTURE.md](ARCHITECTURE.md) |

### Storage assumption

About 1.2 MB a year for an average active user (about 4 diary items a day at roughly 0.8 KB per stored row with
indexes, plus small logs). Heavy daily loggers could use about three times that.

| Monthly users | Database after one year | Plan | Approximate monthly cost |
|---|---|---|---|
| 100 | About 0.1 GB | Free would fit, but has no backups and pauses; Pro advised for real health data | $25 |
| 1,000 | About 1.2 GB | Pro | $25 |
| 10,000 | About 12 GB | Pro plus about 4 GB extra disk | About $26, plus a larger server if needed |
| 100,000 | About 120 GB | Pro plus about 112 GB extra disk; a larger server is likely | About $39 plus server size (quote needed) |

If the health project is a second project in an organization that already pays for Pro, add about $10 a month
for its server. Egress at 100,000 users (about 2 MB of syncing per user a month, about 200 GB) would stay inside
the 250 GB included.

## 4. Phase 4: AI assistant (designed, not built)

### Assumptions

- 20% of monthly users opt in, and each asks 10 questions a month.
- Each question uses about 3,000 input tokens (fixed safety instructions, the question, a short reviewed article
  excerpt) and 800 output tokens.
- Anthropic list prices checked 2026-11-03, per million tokens: largest current model $4 input and $20 output;
  mid-size model $2 and $10; smallest model $0.10 and $0.50. Other providers exist; the choice of provider and
  model is the owner's.

| | Per question | 100 users (200 questions) | 1,000 (2,000) | 10,000 (20,000) | 100,000 (200,000) |
|---|---|---|---|---|---|
| Largest model | About $0.028 | $5.60 | $56 | $560 | $5,600 |
| Mid-size model | About $0.014 | $2.80 | $28 | $280 | $2,800 |
| Smallest model | About $0.0007 | $0.14 | $1.40 | $14 | $140 |

Server-function time is extra. On Netlify's credit prices, a 10-second call at 1 GB of memory is about 0.03
credits, so 200,000 questions would add about 5,600 credits (about $37). Caching the fixed instructions can
lower input costs. A per-person monthly question limit and a hard monthly spending cap are required in the
design.

## 5. Scalability limits to watch

| Limit | When it matters | Response |
|---|---|---|
| Browser storage (about 5 MiB per site) | Heavy loggers after roughly one to two years | Compact storage format; the page already shows usage and warns |
| Food list size (one file) | Beyond a few hundred foods | Split into an on-demand search index |
| Netlify request credits | Around 10,000 users and up | Cache scripts under `/assets/`; a paid plan |
| Database server size | Tens of thousands of users | Larger server; archive old diary rows |
| AI spend | Any scale | Per-person limits, spending cap, smaller model for simple questions |

## 6. People costs (quotes needed)

| Review | Scope | Notes |
|---|---|---|
| Privacy lawyer | [PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) section 11 | Before launch; again before account sync |
| Registered dietitian | 33 dishes, 76 foods, planner rules, 10 articles | Before launch |
| Physician or nurse educator | Safety rules, articles, crisis text | Before launch |
| Cultural reviewers (Ethiopian and Eritrean) | Dishes, names, fasting guidance | Before launch |
| Translators (Amharic, Tigrinya) with a second reviewer | About 10,000 English words (rough count: 1,700 in articles and guidance, 2,350 in dish text, about 6,000 in interface and calculation messages), plus 76 food names | Phase 3 |
| Accessibility audit with screen-reader users | Whole page | Before launch |
| Security review | Before account sync | Optional before the first launch |
| Food photography | Dish images with clear rights | Optional |

## 7. Ground rules

- Free tiers may shrink or end. Each phase's launch checklist re-checks prices.
- No paid plan, credit pack or AI account will be created without the owner's approval.
- Health data is never sold or used to pay for the service.
