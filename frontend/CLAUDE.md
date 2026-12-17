# Frontend conventions

Stack (ADR-0007, ADR-0012): Next.js 16 App Router, React 19, TypeScript, next-intl, Tailwind CSS v4 + shadcn/ui on Base UI with TailAdmin tokens, react-hook-form + zod, TanStack Query (only where needed), openapi-typescript + openapi-fetch, Vitest + Testing Library, Playwright.

**Next.js is the BFF**: the browser talks only to Next; Next talks to Spring with the user's token. Tokens and the backend URL never reach the browser.

Next.js docs for the installed version: see `AGENTS.md` (maintained by `next dev`, committed). Version upgrades need user approval.

## Structure
```
src/
├── app/[locale]/                 # all pages under the locale segment (fr | ar)
│   ├── layout.tsx                # <html lang dir>, providers, fonts
│   └── (app)/<feature>/          # feature routes: page.tsx, loading.tsx, error.tsx, actions.ts
├── components/ui/                # shadcn/ui (generated, then owned by us)
├── components/                   # shared app components
├── features/<feature>/           # feature components, schemas (zod), hooks
├── i18n/                         # next-intl routing + request config
├── lib/api/                      # server-only API client; schema.d.ts is GENERATED — never edit
└── lib/                          # utils (money, dates, …)
messages/fr.json, messages/ar.json
e2e/                              # Playwright specs + stub backend
```

## Rules
- **Server Components by default.** Add `"use client"` only for interactivity, as low in the tree as possible.
- **Data access only on the server**: `src/lib/api/*` starts with `import 'server-only'`. Reads in Server Components; mutations in Server Actions (`actions.ts`, validate with zod, check session/role, then `revalidatePath`/`revalidateTag`).
- No `fetch` to Spring from client components. If a client component needs live data, add a route handler and call it (TanStack Query).
- Never expose secrets: only `NEXT_PUBLIC_*` vars reach the browser, and we don't put backend URLs or tokens there.
- **No hardcoded user-facing text.** Every string goes in `messages/fr.json` AND `messages/ar.json` (same keys). Use `getTranslations` (server) / `useTranslations` (client).
- **Design system (ADR-0012)**: TailAdmin tokens (`brand-*`, `gray-*`, `shadow-theme-*`, `text-title-*`). Compose with Base UI `render`, never `asChild`; a link styled as a button is `<Link className={buttonVariants()}>`. Status colours follow the ADR-0012 table. `/[locale]/design` shows the ui components in fr/ar (dev only).
- **RTL-safe styling**: Tailwind logical utilities only (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `border-s`). Never `ml-*`, `mr-*`, `pl-*`, `left-*`, `text-left`. Direction-dependent icons get `rtl:rotate-180`.
- Numbers/dates via next-intl formatters with `fr-TN` / `ar-TN` (Latin digits). Money via `formatMoney` (TND, 3 decimals) — never float math on money; display what the backend computes.
- Forms: react-hook-form + zod; ProblemDetail `code` → translated message; field errors mapped to inputs.
- Bilingual fields (FR/AR) are edited side by side; AR inputs get `dir="rtl"`.
- Role checks on the server (layout/page/action). Hiding UI is cosmetic; the backend is the real gate.
- Mobile-first layouts for parent/teacher screens.

## Tests
- Vitest + Testing Library for components, schemas and utils; render layout-sensitive components in `fr` and `ar`.
- Async Server Components: test the data functions and the presentational pieces separately.
- Playwright e2e against the **stub backend** (`e2e/stub-backend`) via `BACKEND_URL`; critical flows also in `ar`.

## Commands
- `npm run dev` · `npm run build` · `npm start`
- `npm run lint` · `npm run format` / `format:check` · `npm test` · `npm run e2e`
- `npm run api:generate` (also runs before dev/build/test)
