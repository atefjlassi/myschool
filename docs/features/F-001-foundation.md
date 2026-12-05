# F-001 — Foundation: monorepo, local stack, CI

- **Release:** R0
- **Status:** approved (2026-12-03)
- **Modules:** build/infra; backend skeleton (`shared` + empty module packages); frontend skeleton
- **Roles:** developers (no end-user role)

## Why
Every later feature assumes a working build, a local stack, a contract-first pipeline and CI. Proving the whole chain on one trivial endpoint now avoids discovering tooling problems inside a real feature.

## User stories
- As a developer, I clone the repo, run 3 commands and have backend, frontend and infrastructure running locally.
- As a developer, a change to `docs/api/openapi.yaml` regenerates the backend interfaces and the frontend TypeScript types.
- As a developer, CI tells me on every PR whether contract, backend and frontend are green.

## Acceptance criteria
- **AC-1** `docker compose up -d` starts PostgreSQL, Keycloak and Mailpit; all report healthy. Ports and credentials come from `.env` (copied from committed `.env.example`); `.env` is git-ignored.
- **AC-2** In `backend/`, `mvn verify` passes on a clean machine with Docker: Spring context loads against a Testcontainers PostgreSQL, Flyway applies the baseline migration, the Spring Modulith `verify()` test passes, Spotless check passes.
- **AC-3** `mvn spring-boot:run -Dspring-boot.run.profiles=local` starts against the compose PostgreSQL; `/actuator/health` returns `UP`.
- **AC-4** `docs/api/openapi.yaml` defines `GET /api/v1/system/info` → `{ name, version, buildTime }`. The backend controller implements the **generated** interface; a MockMvc test asserts the response (AssertJ).
- **AC-5** Module packages from `backend/CLAUDE.md` exist (`platform`, `identity`, `academic`, `student`, `finance`, `attendance`, `grading`, `communication`, `shared`) with `package-info.java`; `system/info` lives in `shared`.
- **AC-6** In `frontend/`, `npm run api:generate` produces `src/lib/api/schema.d.ts` (git-ignored); `npm run dev` serves the app, whose home page (Server Component) calls `system/info` on the backend through the typed openapi-fetch client and displays the version.
- **AC-7** `npm run lint`, `npm test` (Vitest), `npm run format:check` (Prettier) and `npm run build` pass; Playwright is installed with one smoke test that loads the home page against a stub backend.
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
Multi-tenancy (F-002); Keycloak realm, login, roles, app shell, FR/AR & RTL (F-003); audit log (F-005); deployment and hosting.

## Decisions
1. CI: GitHub (private repo) + GitHub Actions.
2. Maven: standalone `backend/pom.xml`, no root aggregator. Commands use `mvn -f backend/pom.xml …` from the repo root.

## Prerequisite
Node ≥ 24 LTS before Phase 4 (machine currently on v20.11.1).

## Design
*(architect, 2026-12-03)*

### Versions (checked on Maven Central / npm / registries, 2026-12-03)
| Item | Version | Note |
|---|---|---|
| Spring Boot | **4.2.0** | Decided at Gate 2 (2026-12-03) |
| Java | 21 | `maven.compiler.release=21` |
| Spring Modulith BOM | 2.2.0 | 2.2.x line pairs with Boot 4.2 |
| openapi-generator (Maven) | 7.28.0 | backend only (ADR-0007: frontend uses openapi-typescript) |
| MapStruct | 1.6.3 | + `lombok-mapstruct-binding` 0.2.0 (used from F-002 on) |
| Lombok | Boot-managed | annotation processor path declared explicitly |
| Spotless Maven | 3.12.0 | palantir-java-format |
| Testcontainers | Boot-managed (2.x) | artifact `testcontainers-postgresql` |
| Next.js / React | 16.x / 19.x | requires Node ≥ 24 LTS locally (ADR-0007) |
| openapi-typescript / openapi-fetch | 7.x / 0.17.x | frontend API types + client |
| Tailwind CSS | 4.x | shadcn/ui added in F-003 with the app shell |
| next-intl | 4.x | wired in F-003 |
| Playwright | 1.65.x | chromium only |
| Redocly CLI | 2.x | |
| PostgreSQL image | `postgres:18-alpine` | PG 18 image: mount volume at `/var/lib/postgresql` (not `/data`) |
| Keycloak image | `quay.io/keycloak/keycloak:26.8.2` | `start-dev`, own `keycloak` database |
| Mailpit | `axllent/mailpit:v1.34` | SMTP 1025, UI 8025 |

### Repo layout
```
myschool/
├── .gitattributes                 # * text=auto eol=lf ; *.cmd/*.bat eol=crlf
├── .editorconfig
├── .env.example                   # ports + local credentials
├── docker-compose.yml
├── docker/postgres/init/01-databases.sql   # creates `keycloak` DB + user
├── redocly.yaml
├── README.md
├── .github/workflows/ci.yml
├── docs/api/openapi.yaml
├── backend/   (standalone Maven project, mvnw included)
└── frontend/  (Next.js app)
```

### Backend
- Parent `spring-boot-starter-parent:4.2.0`; groupId `com.myschool`, artifactId `myschool-backend`, main class `com.myschool.MySchoolApplication`.
- Boot 4 modular starters: `spring-boot-starter-webmvc`, `-data-jpa`, `-validation`, `-actuator`, `-flyway` (+ `flyway-database-postgresql`), `postgresql` (runtime), `spring-modulith-starter-core`, Lombok, MapStruct. Test: `spring-boot-starter-test`, `spring-boot-starter-webmvc-test` (MockMvc slice), `spring-boot-testcontainers`, `testcontainers-postgresql`, `spring-modulith-starter-test`.
- **No Spring Security yet** (F-003).
- `openapi-generator-maven-plugin` (generator `spring`) reads `${project.basedir}/../docs/api/openapi.yaml` into `target/generated-sources/openapi`: `interfaceOnly=true`, `useSpringBoot4=true`, `useJackson3=true` (native Boot 4 / Jackson 3 support in 7.28; `generateJsonIncludeAnnotations=false`, `generateJsonSetterNullsAnnotations=false`; supporting files, docs and tests not generated), `useTags=true`, `skipDefaultInterface=true`, `openApiNullable=false` (avoid the Jackson-2 nullable module under Boot 4's Jackson 3), `useBeanValidation=true`, `documentationProvider=none`, `annotationLibrary=none`. Packages: `com.myschool.api` (interfaces), `com.myschool.api.model` (DTOs).
- `spring-boot-maven-plugin` goal `build-info` → `BuildProperties` feeds `system/info` (`name`, `version`, `buildTime`).
- Spotless `check` bound to `verify`; `spotless:apply` for fixing. Generated sources excluded.
- Modules: package per module with `package-info.java` + `@ApplicationModule`; `shared` is `Type.OPEN`. `com.myschool.api*` (generated) is excluded from module detection or treated as shared — backend-dev picks the option that makes `verify()` pass cleanly and notes it.
- Config: `application.yml` (common, `spring.jpa.open-in-view=false`, `ddl-auto=validate`), `application-local.yml` (compose DB from env with defaults). Tests use `@ServiceConnection` on a `PostgreSQLContainer("postgres:18-alpine")` defined once in `TestcontainersConfiguration`.
- Flyway: `V202612031200__baseline.sql` (comment-only baseline).
- Tests:
  - `ModularityTest` — `ApplicationModules.of(MySchoolApplication.class).verify()` (AC-5)
  - `SystemInfoControllerTest` — `@WebMvcTest`, AssertJ on JSON (AC-4)
  - `ApplicationIT` — `@SpringBootTest` + Testcontainers: context loads, Flyway history has baseline, `/actuator/health` UP (AC-2, AC-3). Failsafe runs `*IT`.

### Frontend (revised 2026-12-05, ADR-0007 — replaces the Angular skeleton)
- `create-next-app` (Next.js 16, TypeScript, App Router, `src/`, Tailwind, ESLint, Turbopack, import alias `@/*`), `output: 'standalone'`.
- Tooling: ESLint flat config (`eslint-config-next`, `npm run lint` = `eslint .`), Prettier + `prettier-plugin-tailwindcss` (`format`, `format:check`), Vitest + Testing Library + jsdom (`npm test` single run), Playwright chromium (`npm run e2e`).
- API: `openapi-typescript` → `src/lib/api/schema.d.ts` (git-ignored; `predev`/`prebuild`/`pretest`/`pree2e`), `src/lib/api/client.ts` (`import 'server-only'`, `openapi-fetch` `createClient<paths>({ baseUrl: process.env.BACKEND_URL })`). `BACKEND_URL` defaults to `http://localhost:8080` in `.env.development`; `.env.example` documents it.
- No i18n/locale segment yet (F-003); the placeholder page lives at `src/app/page.tsx`.
- Placeholder home page = async Server Component calling `getSystemInfo()` (server-only data function) → shows name + version, or an error message if the backend is down; `export const dynamic = 'force-dynamic'` so the build doesn't call the backend.
- Tests: Vitest for the presentational `SystemInfoCard` (success + error) and for `getSystemInfo` with mocked fetch; Playwright smoke runs `next start` with `BACKEND_URL` pointing at `e2e/stub-backend.mjs` (tiny Node HTTP server returning contract-shaped `SystemInfo`) — both started by Playwright `webServer`.

### Docker Compose (AC-1)
| Service | Image | Host port | Healthcheck |
|---|---|---|---|
| postgres | postgres:18-alpine | 5432 | `pg_isready` |
| keycloak | keycloak 26.8.2 `start-dev` | 8180 (mgmt 9000 internal) | `/health/ready` on 9000 via bash `/dev/tcp` (image has no curl) |
| mailpit | axllent/mailpit:v1.34 | 1025, 8025 | `/livez` |
Keycloak uses DB `keycloak` on the same Postgres (init script). Admin bootstrap credentials from `.env`.

### CI (`.github/workflows/ci.yml`, AC-9)
Triggers: `pull_request`, `push` to `main`. Jobs (parallel):
1. `api-lint` — Node 24, `npx @redocly/cli lint docs/api/openapi.yaml`
2. `backend` — Temurin 21, Maven cache, `./mvnw -B verify` in `backend/` (Testcontainers uses the runner's Docker)
3. `frontend` — Node 24 (no Java), `npm ci`, `api:generate`, `lint`, `format:check`, `test`, `build`, `npx playwright install --with-deps chromium`, `e2e`

### Contract
- New file `docs/api/openapi.yaml` (see ADR-0006). Public operations declare `security: []` and `x-roles: [PUBLIC]`.

| Method | Path | operationId | Roles |
|---|---|---|---|
| GET | `/api/v1/system/info` | `getSystemInfo` | PUBLIC |

### Entities
None (baseline migration only).
