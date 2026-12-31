# Free Finds: test report, December 31, 2026

Run on the development machine against a local web server and a local copy of the database (PGlite). The live website and database were not touched.

| Suite | Result |
| --- | --- |
| Free Finds database: access, limits, labels, audit, rollback (`test-free-finds-db.mjs`) | 90 passed, 0 failed |
| Free Finds rules, monitoring, browser and management page (`test-free-finds.mjs`) | 123 passed, 0 failed |
| Site quality and accessibility | 991 passed, 43 accessibility scans |
| Directory improvements, recheck, resume builder, newsletter | 131, 53, 134 and 51 passed |
| My Health: engine, database, browser | 162, 55 and 313 passed |
| Family Hub: database, live sessions, browser | 52, 26 and 90 passed |
| Netlify rules | 61 passed |
| Directory data | 0 errors, 3 warnings that were there before |

Browser tests cover search, ZIP and category filters, saving, sharing (links, copy, QR, picture), reporting, both forms, Amharic, no JavaScript, 360, 390 and 1280 pixel widths, automated WCAG 2.2 A and AA scans, and the full path from submission to published offer.

**Found and fixed:** links in the light blue help boxes had too little contrast (4.47 to 1, now above 4.5 to 1).

**Not tested yet:** the live Supabase project, real phones, other browsers than Chromium, a screen reader used by a person, the scheduled job on GitHub, link checks against the providers' real websites, and a fluent reader's review of the Amharic.
