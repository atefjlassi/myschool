# ADR-0021: Stock shadcn/ui components with the neutral theme, light and dark

**Status:** accepted · 2026-12-28 · §2 and §8 superseded and §9 amended by [ADR-0022](0022-chalkboard-look.md) · §1 and §4 amended by [ADR-0026](0026-flat-pages-own-controls.md) · supersedes ADR-0020 and ADR-0012 §2 (tokens) · amends ADR-0012 §1, §3 and ADR-0015 (login page colours)

## Context

- The product owner asked to drop the current look and move every screen to [shadcn/ui](https://ui.shadcn.com/) components and theme, without losing a page or a section (2026-12-28).
- Since ADR-0012 the ui folder held TailAdmin's versions of the components, and screens carried their own cards, message boxes, tabs and tables in raw palette colours. A theme change meant touching each screen, and dark mode was never finished.
- ADR-0012's choice of Base UI still holds: shadcn/ui ships the same components for Base UI.

## Decision

1. **Components** (`frontend/src/components/ui`): the stock shadcn/ui files, style `base-nova`, Base UI, RTL on (`components.json`). They stay copied and owned by us (ADR-0007). Local differences are small and on purpose:
   - `closeLabel` is required on dialogs and sheets, because the text is translated;
   - buttons, inputs and selects are 32px high, and 44px under 768px;
   - `Badge` and `Alert` have three more variants: `success`, `warning`, `info`;
   - table cells wrap, because names in two scripts are long;
   - `sidebar` is reduced to what the app uses (one side, collapses to icons, phone menu in a `Sheet`).
2. **Theme** (`frontend/src/app/globals.css`): the stock neutral theme in light and dark. `--muted-foreground` and `--destructive` are darker than stock in light, and `--success`, `--warning` and `--info` are added, so that each reaches 4.5:1 on its own tint. A test computes these contrasts in both themes.
3. **Screens use theme names only** (`bg-card`, `text-muted-foreground`, `text-destructive`...). No palette colour (`gray-500`, `white`) and no `dark:` colour outside `components/ui`. A test fails on the first two.
4. **Shared parts** (`frontend/src/components`) replace the markup each screen wrote for itself: `PageHeader`, `PageBreadcrumb`, `SectionCard`, `Notice`, `EmptyState`, `NavTabs`, `TableFrame`, `ListLoading` and the `Field*` helpers.
5. **Status colours** keep the table of ADR-0012 §3, with the new variant names: success, warning, `destructive` (was error), `outline` or `secondary` (was gray). A status is still never shown by colour alone.
6. **Taking money** uses the primary button. There is no yellow button and no title banner any more.
7. **Light or dark** is chosen in the user menu and kept in the cookie `myschool_theme` (a display preference, no personal data). The server reads it and puts the class on `<html>`, so there is no flash. Without a choice, the app is light.
8. **Fonts:** Inter and Noto Sans Arabic. Outfit is no longer used.
9. **Login pages and emails** (ADR-0015) copy the light theme in hex. The test that keeps them equal now covers all the shared colours.

## Consequences

- Good: a new screen is built from known parts and follows both themes without colours of its own.
- Good: components can be compared with, and updated from, the shadcn/ui registry.
- Cost: the app has no brand colour for now. To add one, change `--primary` and `--ring` in both themes, and the copy in the login theme.
- Cost: the root layout reads a cookie, so every page is rendered per request. That was already the case for all pages that need a session.
- The home page with charts (ADR-0020) is still to be built, and still needs new totals from the backend.
