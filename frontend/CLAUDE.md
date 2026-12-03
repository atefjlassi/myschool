# Frontend conventions

Stack: Angular (latest stable), standalone components, signals, new control flow (`@if`, `@for`), Angular Material, Transloco (runtime FR/AR switch), Vitest, Playwright, generated API client from `docs/api/openapi.yaml`.

## Structure
```
src/app/
├── core/          # auth (OIDC/Keycloak), tenant context, interceptors, layout shell
├── shared/        # reusable UI components, pipes (money TND, date), directives
├── api/           # GENERATED client — never edit by hand
└── features/<feature>/
    ├── <feature>.routes.ts      # lazy-loaded
    ├── data/<feature>.store.ts  # signal-based state, wraps generated API service
    └── ui/                      # list / detail / form components
```

## Rules
- Standalone components only, `ChangeDetectionStrategy.OnPush`, `inject()` over constructor params.
- State with signals (`signal`, `computed`, `resource`/`httpResource`). No NgRx unless an ADR says so.
- Reactive typed forms. Validation messages via translation keys.
- **No hardcoded user-facing text.** Every string goes in `assets/i18n/fr.json` AND `assets/i18n/ar.json` (same keys).
- **RTL-safe CSS**: use logical properties (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`), never `left/right`. Icons with direction (arrows, chevrons) must flip in RTL.
- `dir` and `lang` on `<html>` are driven by the active language.
- Numbers/dates: locales `fr-TN` / `ar-TN` (Latin digits). Money via the `tnd` pipe — 3 decimals.
- Bilingual fields (FR/AR) are edited side by side in forms; AR inputs get `dir="rtl"`.
- Routes guarded by role (`roleGuard(['SECRETARY', ...])`); hide what the user cannot do, but the backend is the real gate.

## Tests
- Vitest for components/stores; test both `fr` and `ar` rendering for layout-sensitive components.
- Playwright e2e for critical flows (enrollment, payment, report card).

## Commands
- `npm start` · `npm test` · `npm run e2e` · `npm run api:generate` · `npx prettier --write .`
