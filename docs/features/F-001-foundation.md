# F-001 — Foundation: monorepo, local stack, CI

- **Release:** R0
- **Status:** approved (2026-12-03)
- **Modules:** build/infra; backend skeleton (`shared` + empty module packages); frontend skeleton
- **Roles:** developers (no end-user role)

## Why
Every later feature assumes a working build, a local stack, a contract-first pipeline and CI. Proving the whole chain on one trivial endpoint now avoids discovering tooling problems inside a real feature.

## User stories
- As a developer, I clone the repo, run 3 commands and have backend, frontend and infrastructure running locally.
- As a developer, a change to `docs/api/openapi.yaml` regenerates the backend interfaces and the Angular client.
- As a developer, CI tells me on every PR whether contract, backend and frontend are green.

## Acceptance criteria
- **AC-1** `docker compose up -d` starts PostgreSQL, Keycloak and Mailpit; all report healthy. Ports and credentials come from `.env` (copied from committed `.env.example`); `.env` is git-ignored.
- **AC-2** In `backend/`, `mvn verify` passes on a clean machine with Docker: Spring context loads against a Testcontainers PostgreSQL, Flyway applies the baseline migration, the Spring Modulith `verify()` test passes, Spotless check passes.
- **AC-3** `mvn spring-boot:run -Dspring-boot.run.profiles=local` starts against the compose PostgreSQL; `/actuator/health` returns `UP`.
- **AC-4** `docs/api/openapi.yaml` defines `GET /api/v1/system/info` → `{ name, version, buildTime }`. The backend controller implements the **generated** interface; a MockMvc test asserts the response (AssertJ).
- **AC-5** Module packages from `backend/CLAUDE.md` exist (`platform`, `identity`, `academic`, `student`, `finance`, `attendance`, `grading`, `communication`, `shared`) with `package-info.java`; `system/info` lives in `shared`.
- **AC-6** In `frontend/`, `npm run api:generate` produces the client in `src/app/api/` (git-ignored); `npm start` serves the app, which calls `system/info` through the generated client (dev proxy to the backend) and displays the version.
- **AC-7** `npm run lint`, `npm test` (Vitest), `npm run format:check` (Prettier) and `ng build` pass; Playwright is installed with one smoke test that loads the home page.
- **AC-8** `npx @redocly/cli lint docs/api/openapi.yaml` passes (config committed).
- **AC-9** A CI workflow runs on every PR and on push to `main`: API lint, backend `mvn verify`, frontend lint + test + build (+ Playwright smoke). Any failure fails the workflow.
- **AC-10** Root `README.md` lists prerequisites (JDK 21, Node 24 LTS, Docker) and the commands to run everything locally and the tests.
- **AC-11** No secret is committed; local defaults only in `.env.example` and `application-local.yml`.

## Business rules
None (technical feature).

## Data
Baseline Flyway migration `V<timestamp>__baseline.sql` (empty schema marker, e.g. creates nothing or a `schema_info` comment). Real tables start in F-002/F-004.

## API
`GET /api/v1/system/info` — public (temporary; secured in F-003 if needed).

## UI
Single placeholder page showing app name + backend version. No layout, no i18n yet (F-003).

## Out of scope
Multi-tenancy (F-002); Keycloak realm, login, roles, Angular shell, FR/AR & RTL (F-003); audit log (F-005); deployment and hosting.

## Decisions
1. CI: GitHub (private repo) + GitHub Actions.
2. Maven: standalone `backend/pom.xml`, no root aggregator. Commands use `mvn -f backend/pom.xml …` from the repo root.

## Prerequisite
Node ≥ 24 LTS before Phase 4 (machine currently on v20.11.1).
