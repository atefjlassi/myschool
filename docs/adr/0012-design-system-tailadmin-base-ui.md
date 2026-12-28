# ADR-0012 — Design system: TailAdmin tokens on shadcn/ui with Base UI primitives

**Status:** accepted · 2026-12-16 · §2 superseded and §1, §3 amended by [ADR-0021](0021-shadcn-neutral-theme.md) (2026-12-28) · amends ADR-0007 §5 and ADR-0004 (UI primitives: Base UI replaces Radix; theme: TailAdmin replaces shadcn "neutral")

## Context
- ADR-0007 chose Tailwind v4 + shadcn/ui on Radix. The theme was still shadcn's default neutral palette: no brand colour, no status colours for school data (payments, attendance, grade bands).
- The product owner picked the TailAdmin dashboard template (MIT, `free-nextjs-admin`) as the visual reference: Outfit, a blue `brand-*` scale, Tailwind grays, `rounded-2xl` cards, light status badges, a 290px sidebar.
- TailAdmin's components are shadcn-style (`cva` variants, `data-slot`, `cn`) built on **Base UI** (`@base-ui/react`), and already RTL-aware (`ps-*`/`pe-*`, `data-flip-rtl`). shadcn/ui supports Base UI as an alternative primitive layer.
- At the time of the decision only 7 files imported Radix and 25 consumed `components/ui/*`.

## Decision

### 1. Primitives: Base UI
- `@base-ui/react` replaces `radix-ui`. Components stay copied into `src/components/ui` and owned by us (ADR-0007 unchanged on that point); TailAdmin's versions are the starting point.
- Composition uses Base UI's `render` prop instead of Radix `asChild`: `<Button render={<Link href="…" />}>…</Button>`. For a link styled as a button prefer `buttonVariants()` on the `Link` itself (`nativeButton` stays correct).
- Direction: Base UI `DirectionProvider` in the root layout, fed by the locale (`ar` → `rtl`).

### 2. Tokens (in `src/app/globals.css` `@theme`, no `tailwind.config`)
- **Fonts:** Outfit (Latin) + Noto Sans Arabic (Arabic), committed woff2 via `next/font/local` (the build never downloads fonts). Arabic body text 1 step larger and taller line height (`ar` root class).
- **Colours:** TailAdmin `brand-50…950` (brand-500 `#465fff`), Tailwind gray scale, `gray-50` page background, white cards; dark mode: `gray-900` background, `white/3` cards, `gray-800` borders.
- **Type scale:** `text-title-sm` (18/28), `text-title-lg` (20/30), `text-heading-*`; body 14px.
- **Shadows/rings:** `shadow-theme-xs…xl`, `shadow-focus-ring`.
- **Money and grades:** `tabular-nums` everywhere a number sits in a column.

### 3. Domain status → badge colour
Each feature maps its statuses (names from its spec and the glossary) onto `Badge` colours with this table; no ad-hoc colours.

| Domain | success | warning | error | info | gray |
|---|---|---|---|---|---|
| Payment | paid | partial | overdue | — | cancelled |
| Attendance | present | late | absent | excused | — |
| Grade band | from the school's scale (configurable data, never hardcoded) | | | | |

Status is never shown by colour alone: badges carry an icon or a label.

### 4. Tenant branding
A school may set its logo and **one accent colour**, used only for the logo mark and the header stripe. The app's brand colour, status colours and component styles are not tenant-themable (accessibility and support cost).

### 5. Scope of adoption
Only components we use are copied in; charts, calendar, carousel, maps etc. arrive with the feature that needs them. A `/[locale]/design` page renders the ui components in FR and AR for review; it returns 404 in production builds.

## Consequences
+ The UI matches a complete, maintained reference; new screens start from finished TailAdmin patterns instead of restyling by hand.
+ Base UI's components handle RTL and focus management; the `render` prop composes more explicitly than `asChild`.
− One-off migration: `asChild` call sites, Radix-specific test selectors, `radix-ui` dependency removed.
− Two references to keep in mind (shadcn docs for patterns, TailAdmin for looks); when they disagree on styling, TailAdmin wins.
− TailAdmin uses 14px inputs; on iOS a focused input under 16px zooms the page — inputs on parent/teacher (mobile) screens use 16px.
