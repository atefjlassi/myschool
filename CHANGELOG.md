# Changelog

All notable changes to MySchool. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), grouped by release (see `docs/product/roadmap.md`).

## [Unreleased] — R1 "Inscriptions & Paiements" (in progress)

### Added
- **F-101 Establishments & academic structure: setup wizard** ([#14](https://github.com/atefjlassi/myschool/pull/14); ADR-0014)
  - Setup wizard with resume: organization profile, establishments, academic year and terms (copy from another establishment), offered levels and sections from the Tunisian reference catalog (FR/AR), bulk class creation, services; Settings pages to edit everything afterwards.
  - Establishment scope: a director only reaches their own establishment(s); composite tenant foreign keys on every tenant table.
  - **FR :** Assistant de démarrage : établissements, année scolaire, niveaux et sections du programme tunisien, classes et services.
- **F-102 Families, students & guardians** ([#19](https://github.com/atefjlassi/myschool/pull/19); ADR-0014 §1b, ADR-0010 amendment)
  - Families (billing account), 1–4 guardians with one primary, students with FR/AR names and a matricule never reissued; phone lookup to link siblings, duplicate warning, archive / restore / move / delete-if-unreferenced.
  - Students scoped by establishment, families visible through their children; every change and detail view of minors' data audited (ids only), per-record history for owners and directors.
  - **FR :** Élèves, familles et tuteurs, avec historique des consultations et des modifications.

### Documentation
- UML-style architecture diagrams (Mermaid) in `docs/architecture/`: system context, backend modules, use cases, domain model, sequences, state machines.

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
- **F-004 Platform console** ([#7](https://github.com/atefjlassi/myschool/pull/7), [#8](https://github.com/atefjlassi/myschool/pull/8); absorbs the minimal platform audit from F-005)
  - Platform console (FR): organizations with plan, trial/active/suspended/archived lifecycle, search and filters; owner invitations (one-time link, resend, revoke); audit log page.
  - Public invitation pages (FR/AR): preview, account setup through a Keycloak "choose your password" email, accept; per-IP and per-invitation rate limits; token hashed, never logged.
  - Password reset by email and realm password policy; Keycloak emails in FR/AR (Mailpit locally, Brevo later).
  - Append-only audit log of platform actions, denied calls included, with request ids and no personal data (ADR-0010); explicit tenant entry for admins and invitations (ADR-0011).
  - App banners: suspended organization and plan expiring within 15 days (owners).
  - **FR :** Console plateforme : création des écoles clientes, abonnement, invitation du promoteur, journal d'audit.
- **F-006 One staff account per organization** ([#11](https://github.com/atefjlassi/myschool/pull/11), [#12](https://github.com/atefjlassi/myschool/pull/12); ADR-0013)
  - An account with a staff role belongs to one organization only; parent/student accounts may belong to several and keep the switcher. Enforced in the database (race-safe, no cross-tenant reads) and on invitation accept, send and resend (`409 invitation.accountInOtherOrganization`).
  - Dev users: `teacher.a@`, `teacher.b@`, `parent@` replace `teacher@`.
  - **FR :** Un compte du personnel appartient à une seule école ; les parents gardent un seul compte pour toutes les écoles de leurs enfants.
- **F-007 Branded login pages** ([#18](https://github.com/atefjlassi/myschool/pull/18); ADR-0015)
  - Keycloak login and e-mail theme `myschool` (split layout, FR/AR with RTL, no JavaScript required, no external requests, accessible); neutral errors that never reveal whether an account exists.
  - Themed password-reset and activation e-mails; the language chosen on the login page carries into the app, and the app language is kept in sync with Keycloak.
  - **FR :** Nouvelles pages de connexion MySchool en français et en arabe.

### Changed
- Frontend framework: Angular skeleton replaced by Next.js before any product feature (ADR-0007).
- Global identity (ADR-0003) restricted by ADR-0013: the tenant switcher is now for family-only accounts.

### Fixed
- Logout from the invitation accept page was refused (403): invitation pages now use `Referrer-Policy: strict-origin` (F-006).
