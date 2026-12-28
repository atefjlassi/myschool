# ADR-0007 — Next.js frontend (replaces Angular)

**Status:** accepted · 2026-12-05 · supersedes the frontend parts of ADR-0004 and ADR-0006 · §5 primitives and theme amended by ADR-0012 (Base UI) and ADR-0021 (neutral theme)

## Context
The frontend skeleton was built in Angular (F-001). We switch to Next.js (React) before any product feature exists, so the cost is limited to the F-001 skeleton. The backend, the OpenAPI contract and the multi-tenancy/auth model are unchanged.

## Decisions

### 1. Framework and runtime
- **Next.js 16, App Router, TypeScript, React 19**, `src/` layout, Turbopack.
- Deployed as a **Node server** (`output: 'standalone'` Docker image), not as static files.

### 2. Next.js server is the BFF (backend-for-frontend)
```
Browser ──(httpOnly session cookie)──▶ Next.js server ──(Bearer JWT)──▶ Spring API
```
- **Reads**: Server Components call the Spring API from the server.
- **Mutations**: Server Actions (or route handlers) call the Spring API from the server.
- **Client-side data** (live filters, polling) goes through Next route handlers; TanStack Query only where interactivity needs it.
- The browser **never holds OIDC tokens** and never calls Spring directly (Spring keeps CORS closed).
- Keycloak login uses Authorization Code + PKCE with Next as a **confidential client**, implemented with **`openid-client` v6** and an encrypted cookie session — see ADR-0008.
- The active tenant stays a token claim (ADR-0003); the tenant switcher is a server action that refreshes the session.

### 3. API client (amends ADR-0006)
- **openapi-typescript** generates types from `docs/api/openapi.yaml` into `src/lib/api/schema.d.ts`; **openapi-fetch** is the typed client.
- Generated, git-ignored, regenerated before `dev`/`build`/`test`. The frontend no longer needs Java.
- The client is created only in server-side modules (`import 'server-only'`).
- Backend side unchanged (openapi-generator `spring`).

### 4. i18n and RTL (amends ADR-0004)
- **next-intl** with locale-prefixed routes `/fr/...` and `/ar/...`; default `fr`.
- Root layout sets `<html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>`.
- Messages in `messages/fr.json` and `messages/ar.json` (same keys; parity test).
- Locales `fr-TN` / `ar-TN` with Latin digits for numbers and dates (`Intl` via next-intl formatters).

### 5. UI
- **Tailwind CSS v4 + shadcn/ui** (Radix primitives, components copied into `src/components/ui`). Replaces Angular Material.
- RTL: Tailwind logical utilities only (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`), Radix `DirectionProvider`, `rtl:` variant for direction-dependent icons.
- Arabic-capable font loaded via `next/font`.
- Forms: **react-hook-form + zod**. Error `code`s from ProblemDetail are translated on the client.

### 6. Quality tooling
- ESLint flat config with `eslint-config-next` (`next lint` no longer exists), Prettier + `prettier-plugin-tailwindcss`.
- **Vitest + Testing Library** (jsdom) for components and utilities.
- **Playwright** e2e. Because data is fetched server-side, `page.route` cannot fake the API: e2e runs Next against a **stub backend** (small Node server serving contract-shaped JSON), configured via `BACKEND_URL`.

## Consequences
+ Tokens stay server-side (stronger than an SPA holding them in the browser).
+ No Java in the frontend toolchain; lighter CI job.
+ Large ecosystem (shadcn/ui, react-hook-form, TanStack).
− The frontend is a server to deploy and monitor (Node runtime), not a CDN bundle.
− Two server hops per request (browser → Next → Spring); keep Spring calls few per page.
− Server/client component boundary is a new source of mistakes (secrets in client bundles): reviewer checks `server-only` usage and `"use client"` placement.
