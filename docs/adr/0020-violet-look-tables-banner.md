# ADR-0020 — Violet look: one title banner, one table style, yellow for payments

**Status:** superseded by [ADR-0021](0021-shadcn-neutral-theme.md) (2026-12-28) · accepted 2026-12-27 · amends ADR-0012 §2 (colours) and docs/design/ui-redesign §1 (sidebar colours)

## Context

- The product owner found the TailAdmin blue-on-white screens plain and approved a new look screen by screen on a private Claude Design canvas (https://claude.ai/artifact/LQf3e6TLTYS9QQRk83uCyW), 2026-12-27.
- Lists were hard to follow: only a faint line between rows, none between columns.

## Decision

1. **Tokens** (`frontend/src/app/globals.css`): `brand-*` becomes violet: 500 `#5b2be0` main buttons, 600 `#5410c9` links, 700 `#3a17a8` the menu. The page ground is `#f4f2ff`. The Keycloak login theme copies the same scale (a test keeps them equal, ADR-0015).
2. **Menu:** `brand-700` ground, white current item, white logo mark.
3. **Title banner:** `page-banner` on the element that holds the `<h1>`, its subtitle and its actions: blue `#123fae`. Buttons and links inside take the banner colours by themselves.
4. **Tables:** one style, class `data-table` (used by `components/ui/table`): a line around every row and column, violet header, light tint on every second row. No other table style.
5. **Yellow `#ffc93c` means taking money**: button variant `pay`, for "Nouveau paiement" and for saving a payment. Nothing else is a yellow button.
6. Status colours (ADR-0012 §3) do not change.

## Consequences

- Good: a new screen gets the look from the shared pieces, without colours of its own.
- Rule: text on the page or in a table is one step darker than on white: `gray-600`, `red-700`, `green-800`. `gray-500`, `red-600` and `green-700` are under 4.5:1 on the tinted grounds.
- Cost: rows are a little heavier to look at than before; the tint and line colours are kept light for that reason.
- Still to build from the same canvas: the simpler layouts, and the home page with charts (needs a spec and new totals from the backend; the money figures are for OWNER only).
