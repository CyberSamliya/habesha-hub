# Free Finds: security and privacy

| Risk | Control | Tested |
| --- | --- | --- |
| Someone reads drafts, contact details or notes | Row-level security on every table, no table rights for visitors except reading published offers | Yes, as visitor, member, editor, admin |
| A visitor or member changes offers or makes themselves staff | Only `ff_staff` members can write, only its admins can change it or delete | Yes |
| Script or HTML in a submission | Refused by the database, and all text is escaped when shown | Yes |
| Dangerous links (scripts, IP addresses, link shorteners, look-alike domains, logins inside links) | Refused in the browser, the importer, the build and the database. Only `https` | Yes |
| Spam and floods | Limits per connection and hour: 5 submissions, 3 partner requests, 10 reports, 300 counts, plus overall limits. A hidden trap field | Yes |
| A paid offer labelled as free | Refused by the importer, build and database | Yes |
| Scam offers | High-risk wording is flagged, high-risk offers cannot be published, visitors can report | Yes |
| Formula attack through CSV export | Cells that start like a formula are neutralised | Yes |
| Staff misuse | Every change is logged. Nobody can edit the log through the website. Private notes and contact details are not copied into it | Yes |
| Injected scripts on the page | Content-Security-Policy allows only this website's own scripts | Yes |
| The provider learns which page a visitor came from | Provider links use `noopener noreferrer` | Yes |

## Personal information

- Browsing needs no account. Saved offers stay in the visitor's browser.
- Submissions ask for an email address only if the person wants an answer. The partner form asks for a business contact. Neither asks for a child's information, identity documents, income or health.
- Counts are daily totals with no visitor identifier. Visitors whose browser sends Do Not Track or Global Privacy Control are not counted.
- To limit spam, the connection address is turned into a one-way code with a secret that changes daily. Codes are cleared after about a day of further activity.
- Free Finds never hosts another organisation's application form. It links to the official page.

## What remains

- **Old submissions are not deleted automatically.** Staff delete them (see the routine in `README.md`).
- **Staff sign in with a password only.** Turn on leaked-password protection in Supabase, and consider two-step sign-in.
- **The public key in `free-finds-config.js` is meant to be public.** The database rules above are the protection. The secret service key must never be put in this repository.
- **Limits are per connection.** A determined attacker with many connections is slowed by the overall limit, which can also turn real visitors away for up to an hour.
- **The tests use a local copy of the database.** Repeat the access checks on the real project after installation.
- This is a self-assessment, not an independent penetration test or legal advice.
