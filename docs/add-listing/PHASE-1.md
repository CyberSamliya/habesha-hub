# Add a listing, phase 1

- Date: December 10, 2026
- Branch: `feature/health-wellness-center`
- Status: on the branch only. **Not merged and not deployed.** Merging needs the owner's approval.
- Source: "Habesha Hub: Add a listing simplification strategy" (December 10, 2026), phase 1 (week 1)

## What phase 1 fixes

Before, the homepage section "Help grow Habesha Hub" showed 9 cards. Each opened the submission page, which asked for a
request type, a name, a state, a city and a free text box, then showed a summary to copy and paste into the Google Form,
where the visitor answered the same questions again.

Now the homepage shows 4 choices. The submission page asks 3 short questions and opens the Google Form with those
answers already filled in. Nothing is copied, pasted or typed twice.

## What changed

### Homepage

Files: `index.html`, `app.js`, `i18n.js`, `styles.css`, `redesign.css`.

- The section is now "Add a listing", with the line "Pick what you want to add."
- 4 tiles, each with one plain line under it:

  | Tile | Opens |
  |---|---|
  | Business or service | `submission.html?type=add` |
  | Church or organization | `submission.html?type=church` |
  | Room or rental | `submission.html?type=housing` |
  | Event | `submission.html?type=event` |

- Removed from this section: "Add a professional" (now a box to tick under Business or service), "Add an organization"
  (now part of Church or organization), "Report incorrect information", "Claim this business" and "GitHub".
- A "What happens next" note replaces the old review note:
  1. We review every new listing within 7 days. Nothing is published before review.
  2. New businesses, churches and organizations first appear as "Needs verification". They are marked "Verified" after
     we confirm the details with a public source.
- The section never mentions payment. A test checks this.
- Footer: "Report a problem" (after Contact) and "GitHub" (after Accessibility).
- Resources menu: "Report a correction" now reads "Report a problem".

### Other pages

File: `site-shell.js`. The shared footer on the other pages gains "Report a problem" after Contact. The header's
"Add a listing" button already opened the submission page and is unchanged.

### Submission page

Files: `submission.html`, `submission.js`. The link's `type` picks one of three modes.

**Add a listing.** Types `add`, `church`, `housing` and `event`; also `professional`, no type, or an unknown type.

- "What are you adding?" with the same 4 choices. A choice that comes with the link is already selected.
- Business or service has a box to tick: "This is a licensed professional, such as a lawyer, doctor, accountant or
  realtor."
- Church or organization asks: Church, or Other community organization.
- Then 3 questions: name, state and city, all required. The name label follows the choice: Business name, Church or
  organization name, Short title for your post, or Event name. For a room or rental the page adds: "For example: Room
  for rent near downtown. Do not include a home address."
- The button "Continue to Google Form" opens the form with the request type, name, state and city filled in.

**Report a problem.** Types `correction`, `closed`, `claim`, `remove`, `scam` and `contact`.

- Heading "Fix a listing or report a problem", with a list of those 6 report types.
- Name, state and city are optional and arrive filled in from the link. A listing page's ID is passed on to the form.
- Listing pages, housing cards, the contact page, the 404 page and the Join page keep their links and land here.

**Business services.** Types `sponsorship` and `digital`, from the Advertise page. Unchanged: the same questions,
review step, email draft and copy summary.

The page stores nothing and sends nothing itself. The answers travel only in the Google Form link that the visitor
opens.

### What the Google Form receives

The words below are the form's own choices, unchanged from the live site:

| Choice on the site | Request type sent to the form |
|---|---|
| Business or service | Add a business or organization |
| Business or service, licensed professional box ticked | Add a professional |
| Church or organization, Church | Add a church |
| Church or organization, Other community organization | Add a business or organization |
| Room or rental | Add housing |
| Event | Submit an event |

The question IDs are in `ENTRY` in `submission.js`, and the request type words are in `map`. Both are the same ones the
live site already puts in its "Open private submission form" link. If the form's questions or choices change, update
both, or those answers arrive empty.

### What happens next, on the submission page

1. The Google Form opens with your answers filled in. Answer the remaining questions there and press Submit.
2. When adding: "We review new listings within 7 days. Nothing is published before review."
3. When adding a business, church or organization: "New businesses, churches and organizations first appear as "Needs
   verification", then "Verified" after we confirm them with a public source." Not shown for rooms and events, because
   the promise is about directory listings.
4. When reporting: "We review every report before anything on the site changes." Reports carry no 7 day promise.

### Plain language

| Before | Now |
|---|---|
| Help grow Habesha Hub. A nationwide directory becomes useful when people contribute accurate local knowledge. | Add a listing. Pick what you want to add. |
| Submit, correct or report information | Add a listing, or Fix a listing or report a problem |
| Use the private Google Form below. Nothing is published automatically; submissions are reviewed before any directory change. | Choose what you are adding, then answer 3 short questions. The Google Form opens with your answers already filled in, so you do not type them twice. |
| Start here in either language. Your draft stays on this page and is not saved or sent. Review and submit in Google Forms when you are ready. | Removed |
| Nothing has been submitted. Copy the summary into the relevant details field in Google Forms, review your answers and submit there. | Removed: there is nothing to copy |
| Private intake: Your submission goes to Habesha Hub's private review form and response sheet, not to a public GitHub issue. Optional contact information is used only for follow-up. | We review everything before it is published, and we use contact details only to reply to you. Do not send passwords, ID or bank numbers, medical details or a home address. |
| Choose a state to see cities covered by our directory, or type another city. | Choose a state first to see suggested cities. You can also type any city. |
| The external Google Form is currently in English. You may write your answers in Amharic or English. | The Google Form is in English for now. You can answer in Amharic or English. |
| Open private submission form | Open the Google Form |

### Amharic

- Every new line has an Amharic draft: 14 on the homepage (`app.js`, `i18n.js`) and 40 on the submission page
  (`quality-i18n.js`).
- They are drafts by Claude and have **not** been reviewed. The review sheet is [AMHARIC-REVIEW.md](AMHARIC-REVIEW.md).
- The Google Form itself is in English. The page says so in both languages.

### Not changed in phase 1

- The Google Form: its questions, its choices and its confirmation message.
- Listing pages keep "Report correction", "Claim this listing" and "Request removal". "Suggest an edit" with the
  listing ID built in is phase 3.
- Housing cards keep their existing scam report link. "Report this post" is phase 3.
- The Advertise page, its 3 offers (Featured, Sponsor and Website) and the business inquiry forms.
- No new service, no new data collected and nothing paid.

## Tests

New: `tools/test-add-listing.js`, 92 checks, run in CI and with `npm run test:add`. It drives the local pages with
Playwright and answers requests to docs.google.com itself, so it reads the prefilled link and sends nothing to Google.
It checks:

- Homepage: 4 tiles with the right links and text; no GitHub, correction or claim cards; no payment words; the "What
  happens next" note; one "Report a problem" link and a GitHub link in the footer, and "Report a problem" in the other
  pages' footer; the Amharic text; no accessibility errors (axe, WCAG 2.1 A and AA) in English and Amharic; no
  sideways scrolling on 320 and 390 pixel wide phones.
- Add mode: the 4 choices start unselected; Continue does nothing until a choice, a name, a state and a city are given;
  each choice sends the right request type with the name, state and city; the professional box and "Other community
  organization" send the right types; links with `type=professional` or `type=add&state=Ohio` arrive preselected; no
  payment words.
- Report mode: the 6 report types; answers arrive filled in from the link; the listing ID is passed on; no 7 day
  promise.
- Business mode: the same questions and review step as before.
- The submission page in Amharic, with an accessibility scan, and no JavaScript errors anywhere.

Updated: `tools/test-quality.js` (report form checks) and `tools/test-inquiries.py` (the correction route now opens the
prefilled form).

Results on December 10, 2026, on this branch, with every change in place:

| Check | Result |
|---|---|
| `tools/validate-data.js` | 0 errors, 3 warnings (the same 3 as on main: one church tradition not yet confirmed, two possible duplicates) |
| `tools/test-netlify-config.mjs` | 61 passed, 0 failed |
| `build-pages.js`, then `git diff` on the pages and sitemap | No changes: the committed pages match the build |
| `tools/test-public-data.js` | Pass |
| `tools/test-quality.js` | 951 checks passed, 42 accessibility scans |
| `tools/test-improvements.js` | 131 checks passed |
| `tools/test-add-listing.js` (new) | 92 checks passed |
| `tools/test-recheck.js` | 53 passed, 0 failed |
| `tools/test-resume.js` | 134 checks passed |
| `tools/test-family-hub-db.mjs` | 52 passed, 0 failed |
| `tools/test-live-sessions-db.mjs` | 26 passed, 0 failed |
| `tools/test-family-hub.mjs` | 90 passed, 0 failed |
| `tools/test-health-engine.mjs` | 162 passed, 0 failed |
| `tools/test-health-db.mjs` | 55 passed, 0 failed |
| `tools/test-my-health.mjs` | 313 passed, 0 failed, 34 accessibility scans |
| `tools/test-website-demos.mjs` | 51 passed, 0 failed |
| `tools/test-inquiries.py` | Pass |

`tools/test-inquiries.py` is not part of CI. It was run with Python Playwright and the build machine's Chromium.

Screenshots of the homepage (desktop and phone, English and Amharic) and of the submission page in each mode were
reviewed by eye.

Limits:

- Not tested on physical phones or with a screen reader. The usability test with 5 community members, including an
  elder, is phase 4.
- The Google Form could not be opened from the build machine, so the question IDs and choices were not checked against
  the live form. See owner action 1.
- The goal of under 3 minutes on a phone has not been timed with real people.

## Owner actions

1. **Check that the answers arrive in the Google Form.** On a preview, or after the merge, open Add a listing, choose
   Business or service, type a test name, state and city, and press Continue. The form should open with the request
   type, name, state and city filled in. Close it without submitting. If an answer is empty, open the form in Google
   Forms, choose "Get pre-filled link", fill in the request type, name, city, state and listing ID questions, and send
   the link to your developer so the IDs in `ENTRY` in `submission.js` can be updated. If the form repeats the name,
   city or state question in more than one section, only the copy whose ID is in `ENTRY` is filled in.
2. **Set the Google Form's confirmation message.** In Google Forms: Settings, then Presentation, then Confirmation
   message. Suggested text, with the Amharic draft from row 55 of [AMHARIC-REVIEW.md](AMHARIC-REVIEW.md):

   > Thank you. We review every new listing within 7 days, and every report before anything on the site changes. New
   > businesses, churches and organizations first appear as "Needs verification".

3. **Consider plainer words for the form's listing ID question.** If it is called "Listing ID", a title such as
   "Listing code (filled in for you)" is easier to understand. Changing a question's title keeps its ID, so the link
   keeps working.
4. **Confirm the "Needs verification" promise.** As your plan says, the site now tells visitors that new businesses,
   churches and organizations first appear as "Needs verification". The old note also allowed "Community listed". The
   README's review steps now match: new submissions are added as `needs-review`. If some should start as "Community
   listed", the note and the README need to change together.
5. **Have the Amharic reviewed** with [AMHARIC-REVIEW.md](AMHARIC-REVIEW.md) (55 lines). Until then it is a draft.
6. **Know where claims went.** "Claim this business" is no longer on the homepage. Owners can still claim from their
   listing's page ("Claim this listing"), from the Join page ("Claim my business") and from "Report a problem", which
   lists "Claim a listing".

## Next

Phase 2 (a form on the site for each choice that submits directly, with the answers going to the review sheet, a
confirmation screen, an optional email receipt and full Amharic) waits for the owner's go-ahead. Before it starts:

- Netlify Forms keeps the answers in Netlify and has plan limits on submissions. Check the current limits and price on
  the Netlify plan before relying on it; free tiers can change.
- The answers include contact details, so the privacy notice and the Privacy page need a line on where they are kept
  and who can see them.
- Getting answers from Netlify into the existing review sheet needs a connection (for example a small function or an
  automation service). Each option has its own cost and access to decide first.
