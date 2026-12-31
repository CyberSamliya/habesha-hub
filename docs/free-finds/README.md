# Habesha Free Finds: how it works and how to look after it

## Parts

| Part | Where |
| --- | --- |
| Offers used to build the pages | `data/free-finds/offers.json` |
| Rules shared by the pages, tools and tests (labels, costs, links, expiry, ZIP codes) | `free-finds-core.js` |
| Page builder, called by `build-pages.js` | `tools/build-free-finds.js` |
| Visitor script, styles, Amharic | `free-finds.js`, `free-finds.css`, `free-finds-i18n.js` |
| Management page (staff only, not indexed) | `free-finds-manage.html` |
| Database switch | `free-finds-config.js` |
| Database tables and rules, and how to undo them | `supabase/free-finds.sql`, `supabase/free-finds-rollback.sql` |
| Daily and weekly checks | `tools/free-finds/monitor.mjs`, `discover.mjs`, `.github/workflows/free-finds-check.yml` |

The pages are built ahead of time and work without JavaScript or a database. While `enabled` is `false` in `free-finds-config.js`, visitors see the built-in offers and the forms prepare an email. When it is `true`, the published offers in the database replace the built-in list, and forms, issue reports and anonymous counts are stored in the database.

## Database

| Table | Holds | Who can read it |
| --- | --- | --- |
| `ff_offers` | Offers and their status | Anyone, only if published and not ended. Staff see all |
| `ff_offer_notes` | Private notes and source | Staff |
| `ff_sources` | Where offers come from, permission, reliability | Staff |
| `ff_verifications` | Each check of an offer | Staff |
| `ff_submissions`, `ff_partner_requests`, `ff_reports` | What visitors send | Staff |
| `ff_daily` | Counts per day, no visitor data | Staff |
| `ff_audit` | Every staff change | Staff, nobody can edit it |
| `ff_staff` | Who may use the management page (`editor` or `admin`) | Staff |

Family Hub admins do not get access automatically later on. The first installation adds the people who are active admins that day; review the list straight away.

## Labels

100% Free, Free Sample, Free With Shipping, Product Testing, Community Assistance, Giveaway, Conditional Offer. An offer that needs a purchase, subscription or payment card can only be "Conditional Offer". The importer, the build and the database each refuse anything else. Assistance can never be sponsored or an affiliate link.

## Adding or changing an offer

1. Open the provider's official page. Read the real cost, eligibility, end date and what information it asks for.
2. With the database on: add it on the management page and publish it. Without it: put it in a JSON or CSV file and run `node tools/free-finds/import-offers.js <file>`.
3. Leave a field empty when the page does not say. Empty shows as "not stated", never as "no".
4. When using the file, or after `node tools/free-finds/sync-from-database.mjs`, run `node build-pages.js` and open a pull request.

The database refuses to publish an offer nobody has checked in the last 90 days.

## Routine

| When | Who | What |
| --- | --- | --- |
| Daily | GitHub Actions | Checks end dates, links and wording. Opens or updates one issue, "Free Finds: offers to check", when a person must look. It never publishes or removes anything. |
| Daily, 5 minutes | Staff | New submissions, issue reports, that issue. Archive offers that have ended or now cost money. |
| Monday | Staff | The full report. Recheck offers older than 30 days (90 days for assistance) and record the result. |
| Monthly | Staff | Partner requests, staff list, sponsored labels, spam. Export a CSV backup. Delete submissions and partner requests that are no longer needed. |
| Quarterly | Staff | Read the terms of each source again. Ask a fluent speaker to read new Amharic text. |

Offers disappear for visitors the day after their end date (Eastern time), without a rebuild.

Discovery reads only feeds in `data/free-finds/feeds.json` that have `"approved": true` and a link to the terms that allow it. The list is empty until such feeds are confirmed. The scheduled job runs only from the `main` branch, so it starts after release.

## If something goes wrong

- **A harmful or false offer:** archive it on the management page. If the database is off, remove it from the data file and rebuild.
- **Spam or a database problem:** set `enabled: false` and deploy. Pages keep working with the built-in offers.
- **A staff account may be compromised:** an admin removes the person from `ff_staff`, then changes the password in Supabase. Read `ff_audit`.
