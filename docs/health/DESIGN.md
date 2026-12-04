# Responsive UI and UX design

The working design is the page itself: `my-health.html` with `my-health.css` (about 4 KB compressed). This
document records the design system, the layout rules and the reasoning behind them, with screenshots of the
preview taken on 2026-12-03 using **synthetic data** (a made-up adult profile with a week of entries). The build
machine cannot reach Google Fonts, so the screenshots use the browser's fallback sans-serif instead of Plus
Jakarta Sans.

## 1. Principles

1. **Warm, calm and respectful.** Emerald and deep blue for trust and growth, warm neutral backgrounds instead
   of clinical white, no red numbers for "too many calories", no scores or streaks.
2. **Culture first.** Traditional dishes are a main tab, not a sub-menu; Amharic names appear beside English
   ones (marked as drafts until reviewed); fasting is a first-class eating pattern.
3. **Safety is visible.** The "Wellness information, not medical care ... call 911" notice is on every view;
   estimates say so; allergy results never use the word "safe"; crisis lines are always on the mood view.
4. **Honest states.** Unknown values read "None logged" or "Not reported", never 0. Features that are not
   built are listed under "Not available yet" instead of appearing half-working.
5. **Mobile first.** One column on phones, larger touch targets, nothing that needs hovering.

## 2. Design tokens

All colors are CSS custom properties on `body.hh-shell.mh`, so the light and dark themes swap the same names.
Contrast for every pair is measured in [ACCESSIBILITY.md](ACCESSIBILITY.md).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--mh-bg` | `#f7f5f0` warm off-white | `#0f1722` | Page background |
| `--mh-surface` | `#ffffff` | `#172231` | Panels and cards |
| `--mh-surface-2` | `#f1eee6` | `#1d2a3b` | Table headers, tags |
| `--mh-ink` | `#1b2330` | `#e9edf2` | Body text |
| `--mh-muted` | `#4f5a68` | `#b4bfcc` | Secondary text |
| `--mh-line` | `#ddd8cc` | `#2c3a4f` | Borders |
| `--mh-field` | `#7a8291` | `#76869c` | Form field borders (3:1 or more) |
| `--mh-accent` | `#0e7c57` emerald | `#5fd3a6` | Primary buttons, active tab, meters |
| `--mh-link` | `#0b6b4b` | `#5fd3a6` | Links |
| `--mh-accent-soft` / `-ink` | `#e7f4ee` / `#0e5a40` | `#12302a` / `#bfe9d6` | "No listed allergen found" and other calm callouts |
| `--mh-blue`, `--mh-blue-2` | `#12355b` to `#0f5a48` | `#0c2440` to `#0b3a31` | Hero gradient (deep blue to emerald) |
| `--mh-warn-*` | `#fff6e0` / `#6b4a00` / `#d9a93a` | `#33290f` / `#f5d98b` / `#8a6d1f` | Cautions, plan warnings |
| `--mh-danger-*` | `#fdecea` / `#8a1c12` / `#c9483c` | `#3a1714` / `#ffb4a8` / `#a8473c` | "Contains your allergen", delete |
| `--mh-focus` | `#1a5fb4` | `#9cc8ff` | Focus outline (3 px) |

**Type:** Plus Jakarta Sans (site font) for Latin text and Noto Sans Ethiopic for Amharic and Tigrinya.
Headings scale with the screen (`clamp()`): hero 1.75 to 2.75 rem, view titles 1.45 to 1.9 rem. A "Large" text
setting in My data enlarges everything.

**Shape:** cards and panels 16 px corners, hero 20 px, pill-shaped tabs, tags and badges; soft shadows in light
mode only.

## 3. Components

| Component | Behavior |
|---|---|
| Hero | Deep blue to emerald gradient with the tagline "Eat Well. Live Well. Stay Healthy." and the message "Your Health. Your Culture. Your Journey."; a badge shows the saving state |
| Medical notice | Left emerald rule; on every view |
| Section tabs | 12 pill links that wrap onto several rows; the current one is filled; each is a real link (`#today`, `#diary` and so on) so the back button works |
| Summary cards | Value, a short reference line, and a meter where a reference exists; "partial" note when some foods lack a nutrient |
| Allergy notice | Four looks for four states: contains (danger), unknown (warning), may contain (warning), not found (calm green, always with "This is not a guarantee") |
| Tables | Nutrients, plans and reports use real tables with headers for screen readers; they scroll sideways inside their box on narrow screens |
| Forms | Labels above fields; units shown in the label; checkboxes beside their text with 24 px boxes |
| Status message | Appears near the bottom, announced to screen readers, clears itself |
| Dialogs | Native `<dialog>` for consent and delete confirmation; Escape means "no" |

## 4. Layout and breakpoints

- **Phones (up to 560 px):** one column; cards stack; tabs wrap; tables scroll inside their box; the shared
  header collapses to a Menu button. Checked at 320 px and on a Pixel 7 profile in the browser test (no sideways
  page scrolling).
- **Tablets and laptops:** cards in a responsive grid (`auto-fill` columns); forms in up to four columns.
- **Wide screens:** lines of text are capped at about 75 characters for comfortable reading.
- **Print:** a dedicated print style prints only the chosen section in black on white, without the header,
  tabs or buttons.

## 5. Screenshots (synthetic data)

Week view, light theme (desktop):

![Today dashboard, week view, light theme](screenshots/today-week-light.webp)

The same view in the dark theme:

![Today dashboard, week view, dark theme](screenshots/today-week-dark.webp)

A traditional dish with its allergy check against the person's list (here: peanuts):

![Misir wat dish page with allergy notice and nutrients](screenshots/dish-misir-wat.webp)

A 7-day Ethiopian fasting plan with warnings, the day table and the start of the grocery list:

![Seven-day fasting meal plan](screenshots/meal-plan-fasting.webp)

Allergy center:

![Allergy center](screenshots/allergy-center.webp)

Phone (Pixel 7 profile), light, and the food diary in dark:

![Today view on a phone](screenshots/phone-today.webp)
![Food diary on a phone, dark theme](screenshots/phone-diary-dark.webp)

The screenshots were made with a script that loads the page with a synthetic saved state; the browser test
(`HH_OUTPUT_DIR=<folder> node tools/test-my-health.mjs`) also saves desktop, dark and phone screenshots on each
run.

## 6. Problems found by reviewing the screenshots (fixed 2026-12-03)

| Problem | Fix | Guard |
|---|---|---|
| A checkbox in the planner sat above its text instead of beside it | A form-label style no longer applies to checkbox labels | Browser test "checkbox sits beside its label text" (fails without the fix) |
| Dish pages showed the serving weight twice ("1 cup (about 260 g) (about 260 g)") | The weight is added only when the label does not already give one | Browser test "serving weight shown once" |
| "day(s)", "item(s)", "serving(s)", "dish(es)" in messages | Proper singular and plural wording | |
| Reference ranges read "(10-35% of calories (AMDR))" | "(10 to 35% of calories, the AMDR)" | |
| Plans used a cup of coffee or tea, doubled, as the day's snack | With an energy target, only dishes that can supply a real share of the meal are chosen | Engine tests for both cases |

## 7. Not designed yet

- Amharic and Tigrinya layouts of My Health (Phase 3; Ethiopic text runs longer and needs its own review).
- Dish photography (needs rights-cleared images).
- Screens for sign-in and sync, and for the AI assistant (Phase 4).
