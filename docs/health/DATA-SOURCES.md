# API and data-source inventory

Checked 2026-12-03. "Runtime" means the visitor's browser contacts the service while using My Health.
"Build time" means maintainers use it to generate files in the repository; visitors never contact it.

## 1. Summary

| Source | When | What is sent | License or terms | Status |
|---|---|---|---|---|
| USDA FoodData Central bulk files | Build time | Nothing (files are downloaded by a maintainer) | Public domain, CC0 1.0 | In use (76 foods) |
| Open Food Facts product API | Runtime, only when the person looks up a barcode | The barcode number only | Open Database License (ODbL) 1.0 | In use |
| Google Fonts | Runtime, every page of the site | Normal browser request (IP address, browser details); no My Health data | Fonts under the SIL Open Font License | Site-wide, pre-existing |
| Health information websites (CDC, NIH, FDA, USDA, HRSA, WHO and others) | Only when the person clicks a source link | Normal browser visit; links use `rel="noopener noreferrer"` and the page sends no referrer | Linked and summarized in our own words; nothing copied | In use |
| Supabase | Not used by My Health | Nothing | Commercial service | Designed for account sync only |
| AI model APIs | Not used | Nothing | Commercial services | Phase 4 only, with consent |
| Analytics, advertising, social widgets | Never | Nothing | | Not used on any page |

The page's Content Security Policy enforces this: `connect-src 'self' https://world.openfoodfacts.org`,
`script-src 'self'`, fonts only from `fonts.gstatic.com`, styles only from the site and
`fonts.googleapis.com`. The browser test fails if the page contacts any other host.

## 2. USDA FoodData Central

- **Datasets:** SR Legacy (April 2018; 75 foods) and FNDDS 2021-2023 (released October 2024; 1 food). Download
  links are in the header of `tools/health/build-foods.js`. No API key is needed for the bulk files.
- **License:** FoodData Central data are public domain under CC0 1.0. We credit "Source: USDA FoodData Central"
  on the page anyway.
- **How the build works:** `tools/health/food-list.json` names each food, its FoodData Central ID and its
  expected description. `node tools/health/build-foods.js <SR folder> <FNDDS folder>` reads the CSV files and
  writes `health-foods-data.js`. The build fails if a description does not match the expected one, which
  protects against a wrong ID.
- **Missing values:** a nutrient USDA does not report is written as `null` and shown as "Not reported". All 76
  foods have at least one unknown nutrient (for example, SR Legacy does not report added sugars).
- **Stand-ins:** USDA has no entries for berbere, mitmita, niter kibbeh, ayib or shiro powder. Five foods are
  labeled stand-ins (paprika, cayenne, clarified butter, cottage cheese, chickpea flour) with a note on how the
  real ingredient differs.
- **Confidence labels:** `reference` (70 foods), `survey-recipe` (1), `proxy` (5).
- **Amharic names:** all 76 are drafts (`amStatus: draft-needs-review`).
- **FoodData Central API (not used):** free with an api.data.gov key, about 1,000 requests per hour per IP. If
  it is ever used, calls must go through a server function so the key is not in page code.

## 3. Open Food Facts

- **Request:** `GET https://world.openfoodfacts.org/api/v2/product/<barcode>.json?fields=product_name,brands,nutriments,ingredients_text,allergens_tags,traces_tags`,
  sent with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`, an 8 to 14 digit number only, with a
  timeout.
- **License and attribution:** the database is under the Open Database License (ODbL); the page names Open Food
  Facts and the license on every result. We do not redistribute the database or use product images.
- **Data quality:** entries are added by volunteers and can be incomplete or wrong. The page says so, shows the
  values as "from Open Food Facts", converts sodium from grams to milligrams, keeps missing values unknown, runs
  the allergen screen on the ingredient text, and saves nothing until the person confirms it matches the package.
- **Failure handling:** not found, network failure and timeouts each show a message and offer manual entry from
  the package label. Product text is escaped before display (tested with a hostile product name).
- **Identification:** Open Food Facts asks apps to send a descriptive User-Agent. A browser cannot set that
  header, so requests carry the browser's own User-Agent. If lookups ever move to a server function, it should
  send one (with a generic contact address, not a personal one).
- **Rate limits:** one lookup per button press keeps traffic far below Open Food Facts' published limits for
  product reads. Re-check their terms before any bulk use.

## 4. Google Fonts

Every page of the site, including My Health, loads Plus Jakarta Sans and Noto Sans Ethiopic from Google's
servers, so Google receives the visitor's IP address and browser details for those requests. No health data is
involved. The fonts are under the SIL Open Font License, so they can be self-hosted. Self-hosting is
recommended before launch to remove the third-party request, but it is a site-wide change and is left for the
owner to approve ([PRIVACY-IMPACT.md](PRIVACY-IMPACT.md)).

## 5. Written content

| Content | Origin | Rights |
|---|---|---|
| 10 education articles | Written for this project, in plain language, summarizing the linked public sources | Project content |
| 24 traditional dishes and 9 everyday meals | Illustrative home-style recipes written for this project so nutrition can be estimated; not copied from cookbooks or websites | Project content; needs cultural review |
| Allergy guidance and crisis resources | Written for this project from FDA, MedlinePlus, 988 Lifeline and SAMHSA pages | Project content |
| Images | None. Photos will be added only with documented rights (owner-taken, licensed, or public domain) | |

US federal agency pages (CDC, NIH, FDA, USDA, HRSA, HealthCare.gov) are generally public domain, but we link and
paraphrase rather than copy, which also works for copyrighted sources (WHO, Harvard, National Academies, journal
articles).

## 6. Re-check schedule

See [CONTENT-SOP.md](CONTENT-SOP.md): source links and licenses are re-checked every 6 months and before any
launch; the USDA build is re-run when FoodData Central publishes a dataset the list uses.
