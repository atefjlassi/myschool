# ADR-0025: The menu is a chalkboard, and the current page a tab of it

**Status:** accepted · 2026-12-29 · amends ADR-0022 §2 (values of the menu colours) and §3 (icons of the menu)

## Context

- The menu had the pale ground of the page, and each icon a small coloured square. The product owner asked for a stronger menu, from a picture of a dark one where the current page is joined to the content (IMP-010, 2026-12-29).
- Three examples were drawn. The product owner chose the one where only the menu is dark: with a dark top bar too, the chalkboard of the home page would have no light around it.

## Decision

1. **Ground:** the `--sidebar` colours take the values of the chalkboard (`--board`), in light and dark. The top bar keeps the ground of the page. A test keeps the two equal.
2. **Current page:** a tab in the colour of the page, joined to it by two curves (`nav-tab` in `school.css`). It slides to the page that opens, as before. In a submenu, the tab is on the open page; when the submenu is closed, on its title. The text is also bold and has `aria-current`: the colour is never alone.
3. **Icons of the menu** (`NavIcon`): a line in `text-tint-chalk`, one light and soft colour per section, with the hues of `SECTION_HUES`. On the tab it takes the dark `text-tint-foreground`. The coloured squares (`SectionIcon`) stay in the pages.
4. **Phone:** the panel floats over the page, so the current item is a light block with round corners, not a tab.
5. **Small menu:** 64px wide instead of 48px, so that the icons do not move when the menu opens or closes.
6. **Setup wizard:** its column of steps has the same ground. The current step is a light block.

## Consequences

- Good: the place where the user is, and the section, are seen at once; the menu, the home board and the login page belong together.
- Good: the contrast of texts, icons and keyboard focus on the new ground is tested in both themes.
- Cost: a part shown in the menu needs the `sidebar` colours. `text-muted-foreground` or `bg-primary` cannot be read there.
