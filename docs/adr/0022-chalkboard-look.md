# ADR-0022: School look, with a chalkboard, soft colours and little movement

**Status:** accepted · 2026-12-28 · supersedes ADR-0021 §2 (theme values) and §8 (fonts) · amends ADR-0021 §9 and ADR-0015 (login page colours)

## Context

- With the stock neutral theme (ADR-0021) the app is clean but has no character. The product owner asked for something catchy, professional, restful for the eyes and close to a primary school, with some movement (2026-12-28).
- A trial was shown with children's drawings on the board. The product owner chose the chalkboard and the colours **without the drawings**, to stay serious.
- Office staff keep the app open all day: colour and movement must help them find their way, never slow them down.

## Decision

1. **Components do not change** (ADR-0021 §1, §3 to §7). Only theme values, fonts and a few parts below are new.
2. **Theme:** a pale blue page, near-white cards and an ink blue for the main button and the chalkboard, in light and dark (`frontend/src/app/globals.css`). It was green in the first version; the product owner chose blue on 2026-12-29. Green now only means "paid" or "done". No pure white and no pure black. Warnings have their own ground (`warning-ground`), because a tint of amber on a coloured page turns muddy. `info` leans to teal, to stay apart from the buttons.
3. **Tints.** `bg-tint`, `text-tint-foreground` and `border-tint-line` share one lightness and one strength; only the hue changes, set with `tint(hue)` (`src/lib/tint.ts`). A hue always stands for one of two things:
   - a **section** of the menu (`features/shell/section-hues.ts`): its icon, and the line under the page title;
   - a **level** (`features/enrollment/level-hue.ts`): the disc of a student, the class label and the class bars. The hue comes from the year in the level's short code. A code without a year has no colour.
   The name or the code is always written next to the colour.
4. **Home** opens on a chalkboard with the date, the greeting, the student search and the two daily actions. Under it: "À faire" on a notebook page, the school in figures, the latest registrations.
5. **Movement**, in CSS only, with no library:
   - the chalk writes itself once a day, in under 2 seconds, and hides nothing the user needs to click. The day is kept in the cookie `myschool_board` (a display preference, no personal data);
   - elsewhere, movement answers an action: the menu highlight slides, the line under a title is drawn, class bars fill in, a saved payment gets a tick;
   - with "reduce motion" in the system settings, everything is shown at once.
6. **Fonts:** titles in Outfit, text in Inter, Arabic in Noto Sans Arabic.
7. **Filters** of the student and family lists fold behind the "Filtres" button at every width when there are two or more. A single filter stays visible. Active filters are always shown as chips.
8. **Login pages and emails** copy the light theme in hex; the side panel is the chalkboard. The test that keeps them equal covers the board and chalk colours, and Outfit.

## Consequences

- Good: a level or a section is recognised at a glance, with the same colour everywhere.
- Good: a new section or level needs a hue only. A test checks the contrast of text on a tint for the whole colour wheel, in both themes.
- Cost: hues repeat after eight years. Within one school type (préscolaire and primaire, or collège and lycée) no two levels share one.
- Cost: on a computer, choosing a filter takes one more click than before.
- The home page with charts (ADR-0020) is still to be built, and still needs new totals from the backend.
