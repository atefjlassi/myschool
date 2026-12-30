# ADR-0026: Flat pages with one clear title, and no browser control

**Status:** accepted · 2026-12-29 · amends ADR-0021 §1 (list of components) and §4 (shared parts) · keeps the colours, fonts and movement of ADR-0022 and the menu of ADR-0025

## Context

- After ADR-0021 to ADR-0025 the colours and the menu have character, but the pages did not: a small title, then the same white boxes on each page, sometimes a box inside a box. Nothing said which part matters.
- Lists, dates, suggestions and fold-out blocks were still the browser's own. They look different on each computer, ignore the theme, and the date order follows the language of the browser, not the one of the app.
- The product owner asked for each page to be redrawn, professional and catchy, with shadcn/ui parts everywhere and no native control, in the green look (2026-12-29).

## Decision

1. **Title:** 36px in Outfit (30px on a phone), with the pencil line. A record (student, family, class, payment, establishment) opens with `RecordHeader`: the name, the name in the other language beside it, then one line of key facts (`Facts`), spaced and without separators.
2. **Flat content:** parts of a page are `Section`s, a title and its content on the ground of the page, separated by a thin line. A white sheet is for what is filled in, or for one level of cards. Never a box inside a box.
3. **Forms:** one sheet (`FormSheet`) with a `FormSection` per subject. The name and the help of a subject stand at the side on a wide screen, above on a phone.
4. **Lists:** underlined tabs, then the search with "Filtres". A phone number is a button in its own column. A class is written on the colour of its level (`ClassChip`).
5. **Pages with one message** (error, page not found, access refused, invitation) show it on the chalkboard (`Board`).
6. **Controls:** no `<select>`, `<input type="date">`, `<datalist>` or `<details>` in a screen. They are `SelectInput`/`FieldSelect`, `DateInput`/`FieldDate`, `BankField` and `Fold`, built on the shadcn/ui files on Base UI (`select`, `popover`, `calendar`, `autocomplete`, `collapsible`, `input-group`). Hidden inputs stay.
7. **Dates** are typed or chosen. The day comes first in both languages; the slashes are added while typing. The value is a plain date (`YYYY-MM-DD`), as before. The month opens on Monday.
8. **New package:** `react-day-picker`, the one behind the shadcn/ui calendar. It is loaded when a calendar is opened for the first time, not with the page.

## Consequences

- Good: the name and the figures of a page are read first, and more rows fit on a screen.
- Good: a control is the same on each computer, in dark mode and in Arabic, and is tested with the page.
- Cost: on a phone, a list and a calendar are the ones of the app, not the wheels of the phone. Choices are 44px high there.
- Cost: `react-day-picker` has to be followed for updates.
- A test that picks a choice opens the list first: `choose` in `frontend/test/choose.ts` and in `frontend/e2e/helpers.ts`.
