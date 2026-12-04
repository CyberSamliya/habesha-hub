# Cybersecurity threat model

Written 2026-12-03 for the preview on `feature/health-wellness-center`. Method: STRIDE (spoofing, tampering,
repudiation, information disclosure, denial of service, elevation of privilege) applied to each trust boundary.
This is an internal engineering review, not an independent security assessment or penetration test. An
independent review is recommended before any cloud storage of health data (account sync).

## 1. What we protect

| Asset | Where it lives now | Why it matters |
|---|---|---|
| Personal health entries: profile (including pregnancy, eating disorder, kidney disease, diabetes medicines, allergies), food diary, weight, sleep, activity, mood scores and private notes | The person's browser (`localStorage` key `hh_health_v1`), only after consent; backup files the person downloads | Sensitive health information; exposure could cause embarrassment, discrimination or harm |
| Correctness of safety rules and calculations | `health-engine.js` in the repository, deployed by Netlify | A tampered rule could produce unsafe advice (for example removing the calorie floor) |
| Correctness of food, allergy and crisis content | `health-foods-data.js`, `health-recipes.js`, `health-content.js` | Wrong allergen or crisis information can hurt people |
| Account sync only: the health database, its keys and its sign-in system | Not created | Would hold many people's data in one place |

## 2. Who might cause harm

| Actor | Capability |
|---|---|
| Another person using the same browser profile | Can open the page and see saved entries |
| An attacker who gets a script to run on any page of habeshahubusa.com (cross-site scripting) | Same-origin scripts can read `localStorage`, including My Health's data |
| An attacker who changes code in the repository or the deploy pipeline (compromised maintainer account, malicious dependency in CI) | Could ship a script that reads or sends stored data |
| A person crafting a hostile backup file | Can try to inject code or break the page through restore |
| Open Food Facts contributors (untrusted data) | Product names and ingredient text are written by volunteers and may be wrong or hostile |
| A network attacker (for example public Wi-Fi) | Can watch or alter traffic that is not protected by HTTPS |
| Account sync: other signed-in people, directory admins, anyone holding the service-role key | Could try to read or change other people's rows |
| Phase 4: the AI provider and prompt-injection text | Could receive data or be manipulated into unsafe output |

## 3. Trust boundaries

```mermaid
flowchart LR
  subgraph B1["Boundary 1: the person's browser"]
    P["My Health page"] --- L[("localStorage")]
    P --- O["Other pages of habeshahubusa.com<br>(same origin, same storage)"]
  end
  subgraph B2["Boundary 2: build and hosting"]
    G["GitHub repository and CI"] --> N["Netlify deploy"]
  end
  N -- "HTTPS" --> P
  P -- "barcode number" --> OFF["Open Food Facts (untrusted data)"]
  P -- "font requests" --> GF["Google Fonts"]
  subgraph B3["Boundary 3: account sync only, not built"]
    DB[("Supabase: health schema")]
  end
  P -. "designed, not built" .-> DB
```

## 4. Threats and mitigations in the built preview

Evidence column: tests in `tools/test-my-health.mjs` (browser), `tools/test-health-engine.mjs` (rules) and
`tools/test-health-db.mjs` (database design).

| # | STRIDE | Threat | Mitigation in place | Evidence | Residual risk |
|---|---|---|---|---|---|
| T1 | Information disclosure | Script injected through data (food names, notes, backups, Open Food Facts text) reads stored data | Content Security Policy allows only the site's own scripts (no inline script, no `eval`); every data value is escaped before display, including chart labels, and chart tooltips are filled with `textContent` | Hostile product name `<img src=x onerror=...>` and hostile backup values render as text; no unexpected network requests | Low on this page |
| T2 | Information disclosure | Cross-site scripting on **another page of the same site** reads `hh_health_v1` | 395 of the 413 tracked pages outside `docs/` have a policy that limits scripts to the site's own files (394 with `script-src 'self'`, one through `default-src 'self'`). The other 18 (for example `app/index.html`, `submit-listing.html`, `events.html`) have no Content Security Policy, and some use inline scripts | Count from the repository on 2026-12-03 | **Medium.** Before launch: add a policy to those pages or a site-wide header, or serve My Health from its own subdomain so its storage is separate (owner decision) |
| T3 | Information disclosure | Someone else on a shared device sees entries | The consent dialog says "Anyone who uses this browser profile could see them. On a shared or public computer, choose 'Don't save'"; "This visit only" mode; delete everything | Consent tests; delete test | Medium. A passcode would give false comfort without encryption, so none is offered |
| T4 | Information disclosure | Backup or CSV file left in a shared Downloads folder | The panel and the file itself say the backup is private; mood notes never go into reports, and mood is never shown on My progress | Backup and report tests | Low to medium; depends on the person |
| T5 | Information disclosure | Data sent to third parties | No analytics, ads or third-party scripts. Open Food Facts receives only the barcode number (and, like any website, the visitor's IP address); no cookies or referrer. Google Fonts requests carry no page address | "only the barcode is sent"; "no requests to any other site" | Low. Self-hosting fonts would remove the Google request |
| T6 | Information disclosure | Search engines index personal data | No personal data exists on any server; the page is `noindex`. The 404 rules for maintainer docs and the SQL file were never applied (the site served `/docs/health/README.md` on 2026-12-04); they live in `netlify.toml` since 2026-12-04 (pull request #15). Those files hold no personal data and are public on GitHub anyway | `tools/test-netlify-config.mjs`; the 404 page shown at `/docs/health/README.md` on the Netlify preview of pull request #15 | Low |
| T7 | Tampering | Hostile backup file (wrong types, huge values, `__proto__` keys, a forged consent field) | `sanitize()` rebuilds every field from allowed values with caps; lookups use objects without a prototype; restore keeps the current consent choice | "hostile values cleaned"; "hostile backup cannot switch off consent rules"; "broken file rejected" | Low |
| T8 | Tampering | Wrong nutrition or allergen data | Food file is generated from USDA files; the build fails if an ID's description does not match; stand-ins and missing values are labeled; allergen screening never says "safe" | Engine tests; build check | Medium until dietitian and cultural review |
| T9 | Tampering | Malicious code change in the repository or CI | Public history, CI tests on every push, no third-party scripts at runtime, no npm packages shipped to browsers | CI workflow | **Medium.** Recommend branch protection with required review, two-factor sign-in for GitHub and Netlify, and GitHub secret scanning |
| T10 | Spoofing | Altered traffic on a public network | HTTPS everywhere: Netlify moves `http://` requests to `https://` (seen in its request logs). HSTS for habeshahubusa.com (not its subdomains), which makes browsers skip the insecure first request, is in `netlify.toml`, published on 2026-12-04 with pull request #15 (the copy in `_headers` was never applied). Open Food Facts is called over HTTPS only | Netlify request logs; `tools/test-netlify-config.mjs` | Low to medium until HSTS is confirmed on the live site, then low |
| T11 | Spoofing | Look-alike site asks for health details | Out of scope for code; the real page never asks for passwords or payment | n/a | Low |
| T12 | Denial of service | Browser storage fills up | Save failures are caught and explained; My data shows the amount stored and warns above 2.5 MB | Storage note test | Low; a compact format is an open item |
| T13 | Denial of service | Open Food Facts is slow or down | 12 second timeout; manual entry always offered | "not found offers manual entry"; network failure test | Low |
| T14 | Repudiation | Disputes about consent | Consent time and policy date are stored with the data on the device | "consent stored with policy date" | Low for local storage |
| T15 | Elevation of privilege | Page features used by under-18s | Birth year and 18th-birthday question; under-18s get general education only | Engine and browser tests | Medium: self-reported age cannot be verified |

## 5. Threats for account sync, if approved

| # | Threat | Mitigation in the design | Still needed before launch |
|---|---|---|---|
| P1 | One person reads or changes another's rows | Row-level security, forced on all 11 tables: own rows only | Keep the "every health table has forced RLS" test for every new table |
| P2 | Directory or Family Hub admins read health data | No admin policy; the existing admin role grants nothing | Separate Supabase project so dashboard access is separate too |
| P3 | Service-role key leaks (it bypasses row-level security) | Never in page code; only in server-side secrets | Separate project, few members, key rotation plan, secret scanning |
| P4 | Writes without consent | Inserts and updates need a current `core_storage` consent; consent rows only through `set_consent()` | Page flow for withdrawing consent and deleting data |
| P5 | Hijacked `security definer` functions | Every function sets `search_path = ''` and uses qualified names | Supabase security advisor check after applying |
| P6 | Account takeover | Supabase Auth | Choose sign-in method (email one-time code or passkeys), rate limits, session length, optional multi-factor sign-in |
| P7 | Oversized or malformed rows | Check constraints on every field; JSON size limits | Load test on a staging project |
| P8 | Breach of the hosted database | Provider security | Data processing agreement, breach-notice plan under the FTC Health Breach Notification Rule and state laws ([PRIVACY-IMPACT.md](PRIVACY-IMPACT.md)) |
| P9 | Deleted data lingering in backups | `delete_my_data()` removes live rows at once | State the backup retention window in the privacy notice |
| P10 | The existing site's keys reused | The publishable key in this public repository belongs to the directory and Family Hub project | Do not reuse it; a new project has its own keys |

## 6. Threats for Phase 4 (AI assistant), if approved

| # | Threat | Mitigation in the design ([ARCHITECTURE.md](ARCHITECTURE.md) section 6) |
|---|---|---|
| A1 | Personal data sent to the AI provider without consent | Separate `ai_assistant` consent; nothing personal sent by default; the request shows what will be sent |
| A2 | Prompt injection through product names or notes | Untrusted text is not included in prompts; answers are escaped before display |
| A3 | Unsafe advice (diagnosis, medicines, extreme diets) | Fixed safety instructions, refusal tests, "AI-generated, not checked by a professional" label |
| A4 | Crisis handled badly | Emergency words get fixed 911, 988 and SAMHSA text, never generated text |
| A5 | Cost abuse | Per-person rate limits and a monthly spending cap |
| A6 | API key exposure | Key only in server-side secrets |

## 7. Residual risks and recommended actions

| Priority | Action | Owner decision? |
|---|---|---|
| High, before launch | Close T2: add a Content Security Policy to the 18 pages without one, or serve My Health from its own subdomain (separate storage) | Yes (site-wide change) |
| High, before launch | Branch protection, required reviews and two-factor sign-in on GitHub and Netlify (T9) | Yes (account settings) |
| Medium | Self-host the two Google fonts (T5) | Yes (site-wide change) |
| Medium | Independent security review before account sync | Yes (may cost money) |
| Medium | Compact storage format (T12) | No; engineering task |
| Low | Periodic manual test with a screen reader and on a shared-device scenario | No |

## 8. Review triggers

Update this model when any of these change: a new outside request, a new stored field, sign-in or sync, AI,
health records, camera or device access, a new third-party script anywhere on the site, or a new admin tool.
