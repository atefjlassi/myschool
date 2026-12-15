# Changelog

All notable changes to MySchool. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), grouped by release (see `docs/product/roadmap.md`).

## [Unreleased] — R0 Foundation

**FR :** Socle technique du projet : backend, frontend, environnement local et intégration continue.

### Added
- **F-001 Foundation** ([#1](https://github.com/atefjlassi/myschool/pull/1), [#2](https://github.com/atefjlassi/myschool/pull/2))
  - Backend: Spring Boot 4.2 / Java 21 modular monolith (Spring Modulith), contract-first API generation from `docs/api/openapi.yaml`, Flyway baseline, `GET /api/v1/system/info`.
  - Frontend: Next.js 16 / React 19 as BFF (ADR-0007), typed server-only API client (openapi-typescript + openapi-fetch), placeholder home page showing the backend version.
  - Local stack: Docker Compose with PostgreSQL 18, Keycloak 26.8, Mailpit.
  - CI (GitHub Actions): OpenAPI lint, backend `mvnw verify` (Testcontainers), frontend lint / format / Vitest / build / Playwright smoke.
  - Fail-fast check for an unsupported Node (needs 64-bit Node ≥ 24).
- **F-002 Tenancy, authentication and app shell** ([#5](https://github.com/atefjlassi/myschool/pull/5); absorbs former F-003)
  - Tenant isolation: tenant only from the JWT `tenant_id` claim; PostgreSQL Row-Level Security (forced, non-owner app role, transaction-local settings); audited `runAsPlatform` for cross-tenant work (ADR-0002, ADR-0009).
  - Identity: Keycloak resource server, just-in-time users, memberships and roles, `/me`, tenant switch without logout, preferred language; RFC 9457 errors with i18n codes; no personal data in logs.
  - Keycloak realm import with FR/AR login and local dev users.
  - Frontend BFF login with openid-client (encrypted session cookie, refresh in `proxy.ts`) and FR/AR (RTL) app shell with organization and language switchers (ADR-0008).
  - **FR :** Connexion sécurisée, séparation stricte des données entre écoles, interface en français et en arabe.

### Changed
- Frontend framework: Angular skeleton replaced by Next.js before any product feature (ADR-0007).
