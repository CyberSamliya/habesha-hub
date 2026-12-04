# Privacy impact assessment

Prepared 2026-12-03 by the development team for the preview on `feature/health-wellness-center`.
**This is not legal advice.** It organizes the facts a privacy lawyer needs and flags open questions. A
qualified lawyer should review it before public launch, and again before any cloud storage (account sync) or AI
feature (Phase 4). Laws below were checked on 2026-12-03 through official pages and law-firm summaries; they
change often.

## 1. Summary

- **Built preview:** Habesha Hub receives none of the health information people enter. It stays in the
  person's browser, and only if they choose "Save on this device". Nothing is shared, sold, or used for
  advertising or analytics. The only outside request that carries anything the person typed is the optional
  barcode lookup, which sends the barcode number to Open Food Facts.
- **Main risks today:** someone else using the same browser; a script on another page of the same site reading
  the stored data ([THREAT-MODEL.md](THREAT-MODEL.md), T2); backup files left on shared computers; Google Fonts
  receiving visitors' IP addresses; and a site privacy policy that does not yet mention My Health.
- **Recommendation:** suitable for an owner preview now. Before public launch: update the privacy policy
  (draft in section 10), decide whether a separate consumer health data privacy policy is needed (section 7.4),
  close threat T2, and have counsel answer the questions in section 11.

## 2. Data inventory (what the built page handles)

All personal fields are optional. "Device" means the person's browser storage, written only after consent.

| Data | Purpose | Where it is kept | Shared with | Sensitivity |
|---|---|---|---|---|
| Birth year and the 18th-birthday answer | Adults-only gate; energy estimates | Device | No one | Personal |
| Sex, height, weight, activity level | Estimates (BMI, energy, reference values) | Device | No one | Health |
| Goals and diet patterns, including Ethiopian Orthodox fasting | Meal plans and tips | Device | No one | Fasting can reveal religious belief, which several state laws treat as sensitive |
| Allergies, other allergies, intolerances | Allergen screening | Device | No one | Health |
| Health considerations: pregnancy, breastfeeding, eating disorder, kidney disease, diabetes medicines, fluid restriction | Safety rules (switching targets or goals off) | Device | No one | **Highly sensitive**, including reproductive and mental health |
| Food diary, water, activity, steps, sleep, weight | Personal tracking, and the summaries and charts on My progress, which are worked out in the browser each time and not stored | Device | No one | Health |
| Mood scores, mood notes, gratitude notes | Personal wellbeing | Device; never included in reports or on My progress | No one | **Highly sensitive** (mental health) |
| Custom foods, saved recipes, meal plans, reminders, display settings | Convenience | Device | No one | Low to health |
| Barcode number | Product lookup, only when the person asks | Sent to Open Food Facts | Open Food Facts receives the number and, as with any request, the IP address | Low |
| Consent time and policy date | Record of the choice | Device | No one | Low |
| Technical data (IP address, browser details) | Delivering pages | Netlify (hosting) and Google Fonts receive it, as for every page of the site | Hosting and font providers under their own policies | Low |

Not collected at all: names, email addresses, contact details, location, photos, device sensor data, health
records (blood pressure, glucose, labs), and anything about children.

## 3. Data flows

See [ARCHITECTURE.md](ARCHITECTURE.md) section 1. In short: page files come from Netlify; entries stay in the
browser; a barcode number goes to Open Food Facts on request; font files come from Google. The page's Content
Security Policy blocks every other destination, and the browser test checks that no other site is contacted.
My progress (added on 2026-12-04) reads the same entries and draws its charts in the browser: no new data, no
new storage and no requests.

## 4. Consent and transparency

- **Before anything is stored**, a dialog asks: "Save your entries on this device? ... They are not sent to
  Habesha Hub or anyone else, they are not used for ads, and they do not sync to other devices. Anyone who uses
  this browser profile could see them. On a shared or public computer, choose 'Don't save'." The person can
  choose "Don't save (this visit only)", and pressing Escape also means "don't save".
- **My data** explains where the information is, how much the browser holds, and that nothing syncs.
- **Gap:** the site's privacy policy (`privacy.html`, effective September 29, 2026) describes local storage for
  the planner and saved places, but not My Health. Section 10 has draft text for the owner and counsel.

## 5. Individual control

| Right or need | How the page supports it |
|---|---|
| See everything stored | All entries are visible in the page; "Download all my data (JSON)" |
| Take it elsewhere | JSON backup (complete), food diary CSV, printable report |
| Correct | Edit the profile; remove and re-add entries |
| Delete | "Delete all My Health data" (with confirmation); "Stop saving on this device" removes the stored copy |
| Withdraw consent | "Stop saving on this device" |

## 6. Retention

- **Device:** kept until the person deletes it, stops saving, or clears browser data. Habesha Hub cannot
  delete or read it remotely.
- **Backup files:** wherever the person saves them; the file and the page warn that it is private.
- **Account sync (if approved):** `purge_inactive()` in the database design removes data of people inactive for a set
  period (730 days in the draft). The period is an owner and counsel decision, and backup retention must be
  stated in the privacy notice.

## 7. Legal analysis (preliminary; needs counsel)

### 7.1 HIPAA

HIPAA applies to covered entities (health plans, health care clearinghouses, and health care providers that
conduct certain electronic transactions) and their business associates. Habesha Hub is none of these and does
not offer My Health on behalf of one, so HIPAA most likely does not apply. HHS Office for Civil Rights guidance
on health apps describes consumer-chosen apps that are not offered for a covered entity as outside HIPAA. This
conclusion would change if a clinic, hospital or health plan offered My Health to its patients or members.
**The site must not claim to be "HIPAA compliant"**; no such claim appears anywhere in the page or docs.

### 7.2 FTC Act, Section 5

Privacy and security statements must be true. The FTC has acted against health apps whose practices did not
match their promises, including its 2023 actions against GoodRx and against Easy Healthcare (the Premom app)
under the Health Breach Notification Rule. Every statement in the page ("not sent to Habesha Hub", "no
analytics or ad trackers") is accurate for the built code and is checked by the browser test; any future change
that adds a request or a tracker must update those statements first.

### 7.3 FTC Health Breach Notification Rule (16 CFR Part 318)

The amended rule was announced April 26, 2024, published in the Federal Register May 30, 2024, and took effect
July 29, 2024. It makes clear that most health apps are covered and that an unauthorized **disclosure**, not
only a hack, counts as a breach. Breaches require notice to affected people, the FTC and, for larger breaches,
the media, with deadlines counted from discovery (counsel should confirm the exact thresholds and timing in the
rule text).

- **Built preview:** Habesha Hub holds no personal health records, and the page sends nothing to third parties
  besides the barcode lookup. Whether offering software that keeps a record only on the person's device makes
  Habesha Hub a "vendor of personal health records" is a question for counsel.
- **Account sync:** cloud storage would very likely bring Habesha Hub under the rule. A written breach-response plan
  is a launch condition.

### 7.4 State consumer health data laws

| Law | Status | Key duties if it applies |
|---|---|---|
| Washington My Health My Data Act | Core duties in effect since March 31, 2024 (June 30, 2024 for small businesses) | Opt-in consent to collect and separate consent to share; a consumer health data privacy policy linked from the homepage; rights to access and delete; **private right of action** through the Consumer Protection Act |
| Nevada (SB 370) | In effect since March 31, 2024 | Similar consent and policy duties; enforced by the Attorney General |
| Connecticut (consumer health data provisions of its privacy law) | In effect since July 1, 2023 | Consent for processing, limits on sale and geofencing |
| Vermont Data Privacy and Online Surveillance Act (S.71, Act 145) | Signed June 16, 2026; takes effect January 1, 2028 | Health-data rules apply to anyone doing business in Vermont or targeting Vermont residents; no sale of consumer health data without consent; geofencing limits; Attorney General enforcement |
| New York Health Information Privacy Act | Vetoed December 19, 2025; a revised bill (A.10357/S.9269) was pending in July 2026; current status unknown | Would be among the strictest; monitor |

These laws regulate businesses that **collect** consumer health data, and some define "collect" very broadly
(Washington's includes accessing, deriving or otherwise processing). Whether code that processes data only on
the person's device counts is unsettled and is the most important question for counsel, because Washington's
law can be enforced by individuals. The page already gets opt-in consent before storing anything, shares
nothing, and offers access and deletion. If counsel concludes the law applies, a separate consumer health data
privacy policy and a homepage link are needed.

### 7.5 Comprehensive state privacy laws

California, Virginia, Colorado, Connecticut, Texas, Oregon, Maryland and many other states treat health data,
and often religious beliefs, as sensitive data needing opt-in consent. Most apply only above size thresholds
(numbers of residents or revenue from data sales); counsel should confirm whether any apply to Habesha Hub.
Maryland's Online Data Privacy Act limits collecting sensitive data to what is strictly necessary and bans its
sale.

### 7.6 California Confidentiality of Medical Information Act (AB 2089, 2022)

A business offering a "mental health digital service" (an app or website that collects mental health
information and markets itself as facilitating mental health services) is treated as a health care provider
under the CMIA. My Health's mood check-in is a small wellbeing feature, is not marketed as a mental health
service, and keeps its data on the device. To stay clear of this law: do not market My Health as a mental health
service, and keep mood data out of any cloud sync (the account sync design already does). Counsel should confirm.

### 7.7 Reproductive health information

The optional pregnancy and breastfeeding answers exist only to switch energy targets off for safety. Kept on
the device, Habesha Hub cannot be asked to produce them. If account sync is approved, counsel should advise whether
to sync them at all. A safer design is to sync only a neutral "energy targets off" setting, so the safety rule
still applies on every device without storing the reason.

### 7.8 Children (COPPA)

My Health is not directed to children, collects nothing for the operator, and limits personal tools to adults
through a birth-year question. Family content is general education. Risk is low; keep the age question and
never add child profiles.

### 7.9 FDA general wellness policy

The FDA's revised "General Wellness: Policy for Low Risk Devices" guidance (January 6, 2026, replacing the 2019
version) keeps low-risk products that promote a healthy lifestyle outside device regulation, as long as they
do not diagnose or treat disease. My Health is built to stay inside that policy: it gives general information,
refuses plans for medical conditions, never interprets lab results or suggests medicine changes, and keeps the
health-records module off. Counsel should confirm before Phase 4 (AI) or Phase 5 (health records).

### 7.10 Data licenses

USDA FoodData Central is public domain (CC0 1.0). Open Food Facts data is under the Open Database License; the
page credits it on every result and does not redistribute the database ([DATA-SOURCES.md](DATA-SOURCES.md)).

## 8. Privacy risks

| Risk | Likelihood | Impact | Mitigation | Residual |
|---|---|---|---|---|
| Family member or coworker sees entries on a shared browser | Medium | High | Consent text warns; "This visit only"; delete everything | Medium |
| Script on another page of the site reads stored entries | Low | High | Site pages limit scripts to their own files; 18 pages still lack a policy | Medium until fixed |
| Backup file found by someone else | Low | High | Warnings in the page and the file | Low to medium |
| IP address visible to Google Fonts and Open Food Facts | High (fonts on every page) | Low | No health data in these requests; no referrer from My Health | Low; self-hosting fonts removes the Google part |
| People believe data is backed up when it is not | Medium | Medium | Page says it does not sync and that clearing browser data deletes it; storage note recommends backups | Medium |
| Privacy policy does not mention My Health | Certain until fixed | Medium (FTC Act, state laws) | Draft text in section 10 | Closed once published |
| Future feature quietly adds a tracker or request | Low | High | Content Security Policy and the "no other site" browser test fail the build | Low |

## 9. Conditions for later phases

**Account sync:** counsel's answers to section 11; a privacy policy update and, if needed, a consumer
health data privacy policy; per-purpose consent (already in the design); a separate Supabase project in a US
region with a data processing agreement; a breach-response plan; a decided retention period; mood, gratitude and
(preferably) pregnancy answers kept on the device; account deletion that also erases health data; an
independent security review.

**Phase 4 (AI assistant):** a provider review covering data retention, use for training, location and breach
terms; zero data retention confirmed in writing where available; separate opt-in consent; nothing personal
sent by default; the safety rules in [ARCHITECTURE.md](ARCHITECTURE.md) section 6.

## 10. Draft privacy policy text (for owner and counsel review; not published)

> **My Health.** My Health is an optional wellness tool for adults. What you enter (for example your profile,
> food diary, activity, sleep and mood notes) stays in your browser on your device. It is not sent to Habesha
> Hub, and we cannot see it. We save it in your browser only if you choose "Save on this device"; otherwise it
> disappears when you close the page. Anyone who uses the same browser profile could see saved entries, and
> clearing your browser data deletes them. You can download or delete everything at any time under "My data".
> If you look up a barcode, your browser sends only the barcode number to Open Food Facts, which has its own
> privacy policy. My Health does not use analytics or advertising and we do not sell or share health
> information. My Health gives general information, not medical advice.

## 11. Questions for counsel

1. Does processing that happens only in the visitor's browser make Habesha Hub a business that "collects"
   consumer health data under Washington's My Health My Data Act, Nevada SB 370 or Connecticut's law?
2. Is a separate consumer health data privacy policy, linked from the homepage, required now or only with
   account sync?
3. Is Habesha Hub a "vendor of personal health records" under the FTC rule in the local-only design?
4. Do any comprehensive state privacy laws apply, given Habesha Hub's size?
5. Should pregnancy and breastfeeding answers ever be stored on servers?
6. Is the draft text in section 10 accurate and sufficient?
7. Before Phase 4: which AI provider terms are acceptable, and what notice is needed?
