# Frontend conventions

Stack (ADR-0007, ADR-0012, ADR-0021 to ADR-0026): Next.js 16 App Router, React 19, TypeScript, next-intl, Tailwind CSS v4 + stock shadcn/ui on Base UI with the school theme, zod + React 19 `useActionState` forms, TanStack Query (only where needed), openapi-typescript + openapi-fetch, Vitest + Testing Library, Playwright.

**Next.js is the BFF**: the browser talks only to Next; Next talks to Spring with the user's token. Tokens and the backend URL never reach the browser.

Next.js docs for the installed version: see `AGENTS.md` (maintained by `next dev`, committed). Version upgrades need user approval.

## Structure
```
src/
├── app/[locale]/                 # all pages under the locale segment (fr | ar)
│   ├── layout.tsx                # <html lang dir>, providers, fonts
│   ├── (app)/<feature>/          # tenant app routes: page.tsx, loading.tsx, error.tsx
│   ├── (platform)/platform/      # platform console (PLATFORM_ADMIN, French only)
│   └── invitations/[token]/      # public invitation pages
├── components/ui/                # stock shadcn/ui components on Base UI (owned by us)
├── components/                   # shared app parts built on them (PageHeader, RecordHeader, Section, FormSheet, …)
├── features/<feature>/           # components, schemas (zod), data.ts (reads), actions.ts (Server Actions), hooks
├── i18n/                         # next-intl routing + request config
├── lib/api/                      # server-only API client; schema.d.ts is GENERATED — never edit
└── lib/                          # utils (money, dates, …)
messages/fr.json, messages/ar.json
e2e/                              # Playwright specs; stub OIDC + API in e2e/stub/; full-stack specs in e2e/fullstack/
```

## Rules
- **Server Components by default.** Add `"use client"` only for interactivity, as low in the tree as possible.
- **Data access only on the server**: `src/lib/api/*` starts with `import 'server-only'`. Reads in Server Components; mutations in Server Actions (`actions.ts`, validate with zod, check session/role, then `revalidatePath`/`revalidateTag`).
- No `fetch` to Spring from client components. If a client component needs live data, add a route handler and call it (TanStack Query).
- Never expose secrets: only `NEXT_PUBLIC_*` vars reach the browser, and we don't put backend URLs or tokens there.
- **No hardcoded user-facing text.** Every string goes in `messages/fr.json` AND `messages/ar.json` (same keys). Use `getTranslations` (server) / `useTranslations` (client).
- **Design system (ADR-0021, look ADR-0022, pages ADR-0026)**: stock shadcn/ui, school theme, light and dark. Build a screen from the shared parts in `src/components` (`PageHeader`, `RecordHeader` with `Facts` on the page of a record, `PageBreadcrumb` on pages outside the menu, `Section`, `FormSheet`/`FormSection`, `Figures`, `Board`, `Notice`, `ResultToast` (result of an action, ADR-0024), `EmptyState`, `NavTabs`, `TableFrame` + `ui/table`, `FieldText`/`FieldSelect`/`FieldDate`/`FieldTextarea`, `Fold`, `ListLoading`) before writing markup. `className` is for layout.
  - Colours by theme name only (`text-muted-foreground`, `bg-card`, `text-destructive`): no palette colour, no `dark:` colour (`src/test/theme-tokens.test.ts`). A new theme colour must pass `src/test/theme-contrast.test.ts`.
  - A hue means a menu section (`SECTION_HUES`), a level (`levelHue`) or the role of a person on the staff pages (`RoleBadge`), nothing else: set it with `tint(hue)`, then use `bg-tint`, `text-tint-foreground`, `border-tint-line`. Write the name or code beside it.
  - The menu is a chalkboard (ADR-0025): only `sidebar-*` colours, `chalk*` and `text-tint-chalk` there.
  - Pages are flat (ADR-0026): sections on the ground of the page with a thin line between them, a white sheet for a form or one level of cards, never a box inside a box.
  - No browser control in a screen: no `<select>`, `<input type="date">`, `<datalist>`, `<details>` or bare `<button>`/`<input>`. In a test, pick a choice with `choose` (`test/choose.ts`, `e2e/helpers.ts`).
  - The months of a school year are always `YearStrip` (ADR-0023), in status colours, never in a hue.
  - Movement answers an action, in CSS (`src/app/school.css`), in about half a second. Only the home board moves by itself, once a day.
  - Compose with Base UI `render`, never `asChild`; a link styled as a button is `<Link className={buttonVariants()}>`; a link inside text gets `text-link`. Icons in a button or badge take `data-icon`, no size.
  - Status colours are `Badge` variants, following the table of ADR-0012 §3.
  - `/[locale]/design` shows the ui components in fr/ar (dev only).
- **RTL-safe styling**: Tailwind logical utilities only (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `border-s`). Never `ml-*`, `mr-*`, `pl-*`, `left-*`, `text-left`. Direction-dependent icons get `rtl:rotate-180`.
- Numbers/dates via next-intl formatters with `fr-TN` / `ar-TN` (Latin digits). Money via `formatMoney` (TND, 3 decimals) — never float math on money; display what the backend computes.
- Forms: **no react-hook-form** (not installed; adding it needs approval). Controlled components + Server Actions with `useActionState`, zod on the server; ProblemDetail `code` → translated message (`errors.codes.*`), field errors (`errors.fields.*`, indexed paths like `classes[i].name`) mapped to inputs; typed values survive an error. Long forms keep unsaved input with `use-form-draft` (sessionStorage, keyed per user + tenant, cleared on logout).
- Bilingual fields (FR/AR) are edited side by side; AR inputs get `dir="rtl"`.
- Role checks on the server (layout/page/action). Hiding UI is cosmetic; the backend is the real gate.
- Mobile-first layouts for parent/teacher screens.

## Tests
- Vitest + Testing Library for components, schemas and utils; render layout-sensitive components in `fr` and `ar`.
- Async Server Components: test the data functions and the presentational pieces separately.
- Playwright e2e against the **stub backend** (`e2e/stub/`, mirrors the contract and the business rules the UI relies on) via `BACKEND_URL`; critical flows also in `ar`. Keep the stub in sync when the API changes.
- The stub e2e run on a fixed day (`TODAY` in `playwright.config.ts`), the same for the stub, Next and the browser. A spec imports `test` and `expect` from `./test`, not from `@playwright/test`; "now" in a spec is `daysAgo(0)` (`e2e/payments-helpers.ts`).
- Avoid flaky e2e: wait for the URL/element that proves navigation or hydration happened before reading state or clicking (`await expect(page).toHaveURL(...)`); interactive buttons that must not fire before hydration stay disabled until hydrated.
- Full-stack specs (`e2e/fullstack/`) run against real Keycloak + backend; agents use Next on :3001 and backend on :8081 (see root `CLAUDE.md`).
- If a UX prototype exists (`docs/design/<feature-id>/`), build to it: layout, states and FR/AR copy. Report any deliberate deviation.

## Commands
- `npm run dev` · `npm run build` · `npm start`
- `npm run lint` · `npm run format` / `format:check` · `npm test` · `npm run e2e`
- `npm run api:generate` (also runs before dev/build/test)
- All checks with one summary line: `scripts/verify-frontend.sh` (`--no-e2e` to skip Playwright)
