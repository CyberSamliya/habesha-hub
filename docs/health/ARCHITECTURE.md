# Technical architecture

Status on 2026-12-03: sections 1 to 4 describe what is built on the branch `feature/health-wellness-center`.
Sections 5 and 6 are designs only. Nothing in them is switched on, and the database design has not been
applied to any real database.

## 1. The built system: static pages, data stays in the browser

My Health is a static page on the existing Netlify site. There is no server code, no database and no account.
The visitor's browser downloads the page and its scripts, does every calculation itself and, only if the person
agrees, keeps their entries in the browser's `localStorage`.

```mermaid
flowchart LR
  subgraph Device["Visitor's browser"]
    Page["My Health page<br>(HTML, CSS, JavaScript)"]
    LS[("localStorage key hh_health_v1<br>written only after consent")]
    Page <--> LS
  end
  Netlify["Netlify CDN<br>static files only"] -- "HTTPS: page, scripts, styles" --> Page
  Page -- "barcode number only,<br>when the person presses Look up" --> OFF["Open Food Facts API"]
  Page -- "font files (every page of the site)" --> GF["Google Fonts"]
  Page -. "never contacted" .-> None["Habesha Hub servers, analytics,<br>advertising, AI services"]
```

What leaves the device:

| Request | When | Contains |
|---|---|---|
| Page files from Netlify | Every visit (cached afterwards) | Normal browser request; no health data |
| Open Food Facts product lookup | Only when the person types a barcode and presses Look up | The 8 to 14 digit number; no cookies (`credentials: 'omit'`), no referrer |
| Google Fonts | Every page of the site, not only My Health | Normal browser request; no health data |

The Content Security Policy in `my-health.html` allows exactly these destinations, and the browser test fails if
the page contacts any other host.

## 2. Module map

```mermaid
flowchart TB
  subgraph BuildTime["Build time (maintainers only)"]
    USDA["USDA FoodData Central<br>bulk CSV files"] --> BF["tools/health/build-foods.js<br>with tools/health/food-list.json"]
    BF --> FD["health-foods-data.js<br>76 foods, generated"]
    BP["build-pages.js with<br>tools/build-shell.js"] --> NAV["My Health link in the shared<br>header of every page, sitemap"]
  end
  subgraph InBrowser["In the browser, loaded in this order"]
    F2["health-foods-data.js<br>HH_HEALTH_FOODS"] --> UI
    R["health-recipes.js<br>HH_HEALTH_DISHES, 33 dishes"] --> UI
    E["health-engine.js<br>HHHealth: pure functions"] --> UI
    G["health-charts.js<br>HHCharts: SVG charts"] --> UI
    C["health-content.js<br>HH_HEALTH_CONTENT: articles,<br>allergy guidance, crisis lines"] --> UI
    UI["my-health.js<br>views, consent, storage,<br>reports, barcode lookup"] --> S["site-shell.js, quality-i18n.js,<br>bilingual.js (shared site scripts)"]
  end
```

| File | Responsibility | Has side effects? |
|---|---|---|
| `health-engine.js` | Units, BMI, resting and daily energy, safe goals, reference values, nutrient scaling and sums, recipe math, dish building, allergen screening, meal plans, grocery lists, observations, activity minutes, sleep hours, progress over time (rolling 7-day and 30-day periods, weight trend) | No. No storage, network or page access. Runs in Node for tests |
| `health-charts.js` | Column and line charts for My progress: numbers and labels in, SVG markup out. Only classes and geometry, no inline styles (the page's Content Security Policy blocks them); colors come from `my-health.css` | No. Runs in Node for tests |
| `health-foods-data.js` | Food records with source, dataset date, confidence, portions and per-100 g nutrients (`null` when unknown) | No. Generated; never edited by hand |
| `health-recipes.js` | Dish definitions: ingredients by weight, servings, culture notes, steps, assumptions, confidence | No |
| `health-content.js` | Articles with sources and review status; allergy and crisis text | No |
| `my-health.js` | Hash routing (`#today`, `#progress`, `#diary`, `#traditional/<id>` and so on), rendering, forms, consent dialog, storage, backup and restore, CSV and print, reminders, barcode lookup, drawing the charts at the width they get and reading their values by pointer, touch or keyboard | Yes. The only file that touches storage, the network or the page |

Keeping every calculation in `health-engine.js` means the safety rules (energy floors, refusals, allergen
statuses) are tested directly in `tools/test-health-engine.mjs`, without a browser. The same suite checks the
chart markup from `health-charts.js`.

My progress (`#progress`) reads only what the page already stores (diary, activity, sleep, water and, when weight
tracking is on, weights). It stores nothing new, sends nothing anywhere and never reads mood or gratitude notes.

## 3. Data kept in the browser

### 3.1 Consent states

```mermaid
stateDiagram-v2
  [*] --> NotAsked: first visit
  NotAsked --> VisitOnly: first save, person chooses "Not now" or presses Escape
  NotAsked --> OnDevice: first save, person chooses "Save on this device"
  VisitOnly --> OnDevice: "Save on this device" in My data
  OnDevice --> VisitOnly: "Stop saving on this device" (stored copy removed)
  OnDevice --> NotAsked: "Delete all My Health data"
  VisitOnly --> NotAsked: "Delete all My Health data"
```

- **Not asked** (`consent: null`): nothing is written. The first action that would save opens the consent
  dialog.
- **This visit only** (`consent: 'session'`): entries live in page memory and vanish when the tab closes.
  Messages about changes end "(This visit only: nothing is stored on this device.)", so they never read as saved.
- **On this device** (`consent: 'device'`): the whole state is written to `localStorage` under `hh_health_v1`
  with the time of consent and the policy date (`2026-12-03`).

### 3.2 What the stored object holds

| Field | Contents | Limits applied by `sanitize()` |
|---|---|---|
| `profile` | Units, birth year, 18th-birthday answer, sex, height, weight, activity, goals, diet patterns, allergens, other allergies (free text), intolerances, health considerations, show-calories and show-weight switches | Every field checked against its allowed values; an eating-disorder answer forces both switches off |
| `diary` | By date: entries with meal, kind, reference, label, grams, 32 nutrient values (unknown = `null`) and a data-quality label | 200 entries a day; grams 0 to 5,000 |
| `water`, `sleep`, `mood`, `gratitude` | By date: a daily water total in ml; bedtime, wake time and quality; mood score 1 to 5 with a note; a gratitude note | Water 0 to 20,000 ml; notes 500 and 600 characters |
| `activity`, `weights` | Lists of manual entries | Known activity types only; weights 30 to 300 kg |
| `custom`, `customDishes` | The person's own foods (including confirmed barcode products) and saved recipes | 500 and 200 items |
| `favorites`, `recent`, `reminders`, `plan`, `ui` | Shortcuts, reminder times, the current meal plan, display settings | 50, 12, 20 items; plans 30 days |

### 3.3 How data moves

- **Load:** read the key, parse it, pass it through `sanitize()`. If anything fails, start empty for this visit.
- **Save:** the whole object is written after each change (only in the On this device state). If the browser
  refuses (storage full or blocked), the page says so and keeps the entries until the tab is closed.
- **Restore from a backup:** the file goes through the same `sanitize()`; the current consent choice is kept, so
  a backup file cannot switch saving on or off.
- **Delete:** removes the key and resets the page.

### 3.4 Limits of browser storage (read this before launch)

- **Capacity.** Browsers give each website about 5 MiB of `localStorage` (MDN, "Storage quotas and eviction
  criteria"), shared by every page of habeshahubusa.com. A diary entry takes about 560 characters (measured with
  a USDA food). At about 10 entries a day, that is about 2 MB a year, so heavy daily logging could reach the
  limit in roughly one to two years depending on how each browser counts. The My data panel shows how much is
  stored and warns above 2.5 MB. A more compact storage format (for example nutrient values stored as a list
  instead of named fields) is listed as an open item in [TEST-RESULTS.md](TEST-RESULTS.md).
- **Not a safe place on its own.** The brief asks not to rely only on browser storage for sensitive health
  information. The built version handles this by storing nothing without consent, telling the person that clearing browser
  data deletes everything and that anyone using the same browser profile can see it, and offering a backup file
  the person keeps. Encrypted account sync (section 5) is the long-term answer and waits for approval.
- **Same-site scripts can read it.** Any script running on any page of the site could read `hh_health_v1`. The
  site's pages allow only their own scripts (`script-src 'self'`), so the main risk is a malicious change to a
  script file in the repository. See [THREAT-MODEL.md](THREAT-MODEL.md).

## 4. Security controls in the page

| Control | Where | Protects against |
|---|---|---|
| Content Security Policy: `default-src 'self'`, `script-src 'self'`, `connect-src 'self' https://world.openfoodfacts.org`, `img-src 'self' data:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | `my-health.html` meta tag | Injected scripts, data sent to other hosts |
| `X-Frame-Options: DENY`, HSTS (habeshahubusa.com, not its subdomains), `nosniff`, Referrer-Policy, Permissions-Policy (camera, microphone, location, payments and USB off), `Cross-Origin-Opener-Policy: same-origin` | `netlify.toml` (site-wide), published on 2026-12-04 with pull request #15; the same headers in `_headers` had never been applied. The response headers have not been looked at on the live site yet ([DEPLOYMENT-ROLLBACK.md](DEPLOYMENT-ROLLBACK.md), section 1) | Clickjacking, downgrade, MIME confusion, device access, other windows reaching this one |
| Every value from storage, backups, the food list or Open Food Facts is escaped (`esc()`) before it is placed in the page | `my-health.js` | Cross-site scripting from data |
| Chart labels are escaped in `health-charts.js`; chart tooltips are filled with `textContent` and placed through the CSSOM, never with inline style markup | `health-charts.js`, `my-health.js` | Cross-site scripting through chart text; Content Security Policy violations |
| `sanitize()` on load and restore; lookup tables created with `Object.create(null)` | `my-health.js` | Malformed or hostile backups, prototype pollution (`__proto__` keys) |
| CSV cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return get a leading apostrophe | Diary CSV export | Formula injection when the file is opened in a spreadsheet |
| Open Food Facts requests: digits only (8 to 14), no cookies, no referrer, 12 second timeout | Barcode lookup | Leaking more than the barcode; hanging requests |
| `robots: noindex, nofollow`, referrer `no-referrer` | `my-health.html` | Search indexing, leaking the page address |
| The 404 page for `/docs/health/*`, `/supabase/health-phase1.sql` and `/tools/*` | `netlify.toml`, published on 2026-12-04 with pull request #15. Before that, the same rules in `_redirects` were never applied, and the site served `/docs/health/README.md` | Serving maintainer files as web pages |
| No analytics, advertising or third-party scripts | Whole site | Tracking of health activity |

## 5. Account sync design (not built, not applied)

**Purpose:** optional sign-in so a person's entries survive a cleared browser and sync between their devices.
**Status:** a database design in `supabase/health-phase1.sql`, tested against a local Postgres (PGlite) with a
stand-in for Supabase's `auth` schema (`tools/test-health-db.mjs`, 55 checks). There is no page code for sign-in
or sync. Applying the design needs the owner's approval after the legal and security reviews in
[PRIVACY-IMPACT.md](PRIVACY-IMPACT.md) and [THREAT-MODEL.md](THREAT-MODEL.md).

### 5.1 Tables (schema `health`)

| Table | One row per | Notes |
|---|---|---|
| `consents` | consent decision | Purposes: `core_storage`, `reminders_email`, `ai_assistant`, `health_records`. Latest decision wins. Written only through `set_consent()` |
| `profiles` | person | Adults only: birth year at least 18 years ago, and in the boundary year only with `had_18`. Height 120 to 230 cm, weight 30 to 300 kg. An eating-disorder answer requires calorie and weight features off |
| `diary_entries` | food logged | Meal, kind, reference, label, grams (above 0, at most 5,000), nutrients as JSON (unknown values left out or `null`), data-quality label |
| `water_logs` | person and day | Daily total, 1 to 20,000 ml |
| `activity_logs` | activity | `source` can only be `manual`: no device data |
| `sleep_logs`, `weight_logs` | person and day | One row per night or day |
| `custom_foods` | own food or confirmed barcode product | Allergens, may-contain list, `allergens_known` (false means unknown), source (`user` or `open_food_facts`), portions |
| `saved_recipes` | saved recipe | From the recipe calculator |
| `meal_plans` | plan | 1 to 30 days, plan stored as JSON |
| `audit_events` | event | Only `consent_granted`, `consent_withdrawn`, `data_exported`, `data_deleted` and a time. Never health values |

Deliberately missing: mood scores, mood notes, gratitude notes, reminders and display settings stay in the
browser even with sync. Blood pressure, glucose, lab results and other health records are not in the schema at
all.

### 5.2 Access rules

- Signed-out visitors (`anon`) have no access to the schema.
- Signed-in people (`authenticated`) can read and delete only their own rows. Inserting or updating needs the
  row to be their own **and** a current `core_storage` consent. Row-level security is enabled and forced on
  every table.
- There is **no administrator policy**. The directory's admin role (`app_private.is_admin()`) grants nothing in
  this schema; the tests prove an admin account sees no one else's rows.
- `export_my_data()` returns everything the person has stored; `delete_my_data()` erases it and leaves one
  anonymous `data_deleted` event; deleting the login cascades to every health row.
- `purge_inactive(days)` removes data of people inactive for a set period. It cannot be called through the API;
  the retention period is an owner decision (the default in the file is 730 days).
- **Important limit:** Supabase's service-role key and its dashboard bypass row-level security. Anyone who has
  them can read every row. That is why the next section recommends a separate project.

### 5.3 Same project or a separate project

| | Separate schema in the existing Supabase project | Separate Supabase project (recommended) |
|---|---|---|
| Who can read health data outside the rules | Everyone with dashboard or service-role access to the directory and Family Hub project, and any server function there that uses the service role | Only the people added to the new project |
| Sign-in | One login for Family Hub and My Health | A separate login (or extra work to link them) |
| Backups and retention | Mixed with directory data | Set for health data alone |
| Incident scope | A leaked service-role key exposes both | Exposure is contained to one project |
| Cost | No new project | An extra project; the free plan has no backups and pauses after a week without activity, so a paid plan is advised before real health data (see [COSTS.md](COSTS.md)) |

The file's header was written for the first option. If the owner chooses a separate project, the only change is
where it is applied; the `health` schema and tests stay the same.

### 5.4 Mapping the page's data to the tables

The sync code (not written) must follow these rules, which the tests and constraints already reflect:

| Page data | Table | Rule for the sync code |
|---|---|---|
| `profile` | `profiles` | Send height or weight outside 120 to 230 cm or 30 to 300 kg as empty; the page warns about these but the database rejects them |
| `diary` entries | `diary_entries` | Skip entries with 0 grams |
| `water` daily totals | `water_logs` | One row per day |
| `activity` | `activity_logs` | Skip entries with neither minutes nor steps above 0 |
| `custom` | `custom_foods` | Map `mayContain`, `allergensKnown`, `source: 'off'` to the matching columns |
| `customDishes` | `saved_recipes` | |
| `plan` | `meal_plans` | |
| `mood`, `gratitude`, `reminders`, `favorites`, `recent`, `ui` | none | Stay in the browser |

Conflict handling (two devices editing the same day) is not designed yet; the simplest safe rule is "keep both
entries", because two identical diary entries are both real.

## 6. Phase 4 design: AI wellness assistant (not built)

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as Server function (proxy)
  participant M as AI model provider
  B->>F: question, plus only the context the person ticked, with their sign-in token
  F->>F: check ai_assistant consent, rate limit, check for emergency words
  alt emergency words found
    F-->>B: fixed text: 911, 988 and SAMHSA (never generated)
  else
    F->>M: question with fixed safety instructions (API key kept on the server)
    M-->>F: draft answer
    F-->>B: answer labeled "AI-generated, not checked by a professional" with links to reviewed articles
  end
```

Rules for the design:

- Off by default. It needs its own consent (`ai_assistant`), separate from storage consent.
- The API key lives only in the server function's secrets, never in page code.
- By default nothing personal is sent. The person can tick which context to include for a single question (for
  example "fasting" or "vegetarian"), and the request shows exactly what will be sent. Diary history, notes and
  mood are never sent.
- The provider must be reviewed for data retention, training use and breach terms before launch. Zero data
  retention and any business associate agreement must be confirmed in writing for the specific product used
  (some hosted agent products are not eligible).
- The assistant must refuse diagnosis, medication advice, lab interpretation and diet plans for the conditions the
  page already blocks. Crisis replies are fixed text, not model output.
- Logs keep timing and errors, not questions or answers.
- Model choice and spending limits are owner decisions ([COSTS.md](COSTS.md)).

## 7. Scalability

| Part | How it scales | Watch for |
|---|---|---|
| Static files | Served from Netlify's CDN; about 100 KB compressed on the first visit (scripts and styles), then cached | Netlify plan credits for requests and bandwidth ([COSTS.md](COSTS.md)) |
| Calculations | Run on each visitor's device, so server load does not grow with use | The 30-day planner, the heaviest task, took about 0.4 ms in Node on the build machine (average of 50 runs), so even a much slower phone finishes in a few milliseconds |
| Food list | Shipped as one 13.8 KB (compressed) file | Beyond a few hundred foods, split it into a search index loaded on demand |
| Browser storage | Per person, per browser | The 5 MiB limit (section 3.4) |
| Account sync database | Indexed by person and date; row-level security filters use `(select auth.uid())` so the check runs once per query | Plan limits on database size and monthly active users |
| Phase 4 AI | Cost grows with each question | Per-person rate limits and a monthly spending cap |
