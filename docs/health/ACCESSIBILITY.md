# Accessibility (WCAG 2.2 AA)

Target: WCAG 2.2 Level AA for everything in My Health. Status on 2026-12-04: automated checks and keyboard
tests pass; **manual testing with screen readers and with disabled users has not been done yet** and is a
launch condition. Passing automated tools does not prove conformance.

## 1. How it is checked

| Method | What it covers | Where |
|---|---|---|
| axe-core 4.14 | 34 scans with the WCAG 2.0, 2.1 and 2.2 A and AA rule sets: every main view in the light theme, nine views in the dark theme with large text, phone layouts, and My progress with made-up entries (light, and dark at 320 px) and with nothing logged | `tools/test-my-health.mjs` |
| Keyboard tests | Skip link is first, lands on the main content and keeps the current view; dialogs open and close with the keyboard (Escape means "no"); Shift+Tab never leaves a focused control hidden under the sticky header (desktop with large text, two phone sizes); each chart is one Tab stop, reads the newest week when focused, moves with the arrow keys, Home and End, announces each reading, and closes with Escape | Same file |
| Layout tests | No sideways scrolling at 320 px and on a Pixel 7 profile for all 15 views; every button, tab, input and select at least 24 px; charts redrawn to fit a 320 px screen, with each tooltip line on one line | Same file |
| Contrast measurement | Every text and control color pair in both themes, computed from the CSS values | Section 3 |
| Screenshot review | Visual problems the tools miss (found and fixed a checkbox placed above its label) | [DESIGN.md](DESIGN.md) section 6 |

## 2. Success criteria

| Criterion | How My Health meets it | Status |
|---|---|---|
| 1.1.1 Non-text content | No informative images; meters have text values beside them. Each chart has a written summary above it, a name for screen readers, and the same numbers as a table under "Show the numbers" | Automated and reviewed |
| 1.3.1 Info and relationships | Real headings in order, tables with header cells, fieldsets with legends for groups of checkboxes, labels tied to every field | Automated |
| 1.3.4 Orientation, 1.4.10 Reflow | Works in portrait and landscape; one column at 320 px without sideways scrolling (tables scroll inside their own box) | Tested |
| 1.4.1 Use of color | Each chart shows one kind of value; reference lines are dashed and labeled in words; the week being read is marked by a band and a darker column as well as the tooltip text | Reviewed |
| 1.4.3 Contrast (minimum), 1.4.11 Non-text contrast | All pairs in section 3 pass in both themes; field borders, focus outlines and chart marks are at least 3:1 | Measured |
| 1.4.4 Resize text, 1.4.12 Text spacing | Layout uses relative sizes and wraps; a "Large" text setting in My data | Tested with large text; reflow tested at 320 px, which matches 400% zoom of a 1280 px window. A manual 200% zoom pass is still to do |
| 1.4.13 Content on hover or focus | Only the chart tooltips appear on hover or focus. They stay until the pointer leaves the chart, focus leaves it, or Escape is pressed, and Escape works without moving the pointer or the focus. A tooltip never blocks the pointer: moving over it reads the week underneath. Everything in a tooltip is also in the chart's table | Tested (the Escape check failed before the fix) |
| 2.1.1 Keyboard, 2.1.2 No keyboard trap | Native links, buttons and form controls only; native `<dialog>`. Charts are read with Tab, the arrow keys, Home and End, and Tab moves on | Tested |
| 2.2.1 Timing adjustable | Status messages clear after 8 seconds and only confirm what is already visible on the page; reminders stay up for a minute and are also listed under "My reminders" | Reviewed |
| 2.3.3 Animation from interactions | The breathing guide stops animating when the device asks for reduced motion | Reviewed |
| 2.4.1 Bypass blocks | "Skip to My Health" link | Tested |
| 2.4.3 Focus order, 2.4.7 Focus visible | DOM order follows the visual order; 3 px focus outline in both themes; focus moves to the view title after navigation | Tested |
| 2.4.11 Focus not obscured (minimum) | The page keeps scroll padding equal to the measured header height, so focus is never hidden under the sticky header | Tested (it failed before the fix: up to 12 hidden controls per view) |
| 2.5.8 Target size (minimum) | Buttons, tabs and fields at least 24 px; checkboxes 24 px | Tested |
| 3.1.1 Language of page, 3.1.2 Language of parts | `lang="en"` on My Health's sections; Amharic names carry `lang="am"` (screen readers switch voice where one is installed) | Automated |
| 3.2.1 and 3.2.2 Predictable | No change of view or saving on focus or input; actions need a button | Reviewed |
| 3.3.1 Error identification, 3.3.2 Labels | Profile checks show plain-language messages next to the form; units are in the labels | Tested |
| 3.3.7 Redundant entry | The profile is reused everywhere; recent foods and favorites shorten repeat logging | Reviewed |
| 3.3.8 Accessible authentication | No sign-in exists | Not applicable |
| 4.1.2 Name, role, value | Native elements; the section tabs mark the current page with `aria-current`; each chart is a named group | Automated |
| 4.1.3 Status messages | Saved, removed and error messages use a `role="status"` region; chart readings made with the keyboard are announced in a polite live region | Tested |

## 3. Measured contrast

Ratios computed from the CSS colors (WCAG relative luminance). AA needs 4.5:1 for normal text, 3:1 for large
text and for control boundaries and focus indicators.

| Pair | Light | Dark |
|---|---|---|
| Body text on page background | 14.50 | 15.32 |
| Body text on panel | 15.79 | 13.64 |
| Muted text on page background | 6.44 | 9.66 |
| Muted text on panel | 7.01 | 8.60 |
| Muted text on table header (surface 2) | 6.05 | 7.79 |
| Link on panel | 6.52 | 8.67 |
| Link on page background | 5.99 | 9.74 |
| Primary button text | 5.20 | 9.94 |
| Calm callout text (accent soft) | 7.27 | 10.69 |
| Warning text on warning background | 7.49 | 10.36 |
| Danger text on danger background | 8.14 | 9.41 |
| Form field border on panel (3:1 needed) | 3.87 | 4.32 |
| Focus outline on panel | 6.29 | 9.25 |
| Focus outline on page background | 5.77 | 10.39 |
| Hero text, blue end of the gradient | 12.46 | 15.65 |
| Hero text, green end of the gradient | 8.15 | 12.62 |
| Hero eyebrow line, blue end | 9.80 | 12.31 |
| Hero eyebrow line, green end | 6.41 | 9.93 |
| Chart columns, line and dots on panel (3:1 needed) | 5.20 | 6.05 |
| Chart column or dot being read, on panel | 8.01 | 8.67 |
| Chart reference lines and labels on panel | 7.01 | 8.60 |
| Chart baseline on panel (same color as field borders) | 3.87 | 4.32 |
| Chart tooltip text on its background | 14.50 | 15.32 |

The saving-state badge in the hero (white text on a 14% white overlay) measures 5.72 to 10.14 across the
gradient.

Chart grid lines (1.42 light, 1.39 dark) and the band behind the week being read are decorative: everything they
show is also in the axis labels, the tooltip and the table. The chart colors were checked with the palette
validator of the data visualization method used for the charts, in both themes.

## 4. Inclusive content choices

- Plain language, short sentences, and "what this means" text next to numbers.
- A "Read aloud" button on dish pages uses the browser's own speech (no outside service), helpful for people
  who prefer listening.
- No color-only meaning: each allergy state has a written title ("Allergy warning", "Allergen information
  incomplete", "Possible cross-contact", "No listed allergen found") as well as a color.
- Imperial and metric units everywhere.
- Large text and dark theme settings are remembered (when saving is on).

## 5. Not yet done (launch conditions)

| Task | Why |
|---|---|
| Screen-reader passes with NVDA and Firefox, JAWS and Chrome, VoiceOver on macOS and iPhone, TalkBack on Android | Automated tools find only part of the problems |
| Sessions with disabled users from the community, including older adults and people with low vision | Real use finds what audits miss |
| Windows high contrast (forced colors) check | Not tested. The charts have styles for it (system colors for marks, lines and text), also untested |
| Amharic and Tigrinya screen-reader support | Voices for Ethiopic scripts are limited; test before translated versions ship |
| Plain-language review of health text by the clinical reviewers | Reading level was not measured |
