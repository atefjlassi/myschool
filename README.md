# MySchool

Multi-tenant school management SaaS for private schools in Tunisia (FR/AR).

| Path | Content |
|---|---|
| `backend/` | Spring Boot 4.2 / Java 21 / Maven (standalone project, Maven wrapper included) |
| `frontend/` | Next.js app (Next.js 16 / React 19 / TypeScript — ADR-0007) |
| `docs/api/openapi.yaml` | API contract (source of truth, contract-first — ADR-0006) |
| `docs/` | Product, feature specs, ADRs |
| `docker-compose.yml` | Local infrastructure: PostgreSQL, Keycloak, Mailpit |

## Prerequisites

- **JDK 21** (Temurin recommended) — backend only
- **Node.js 24 LTS, 64-bit** (with npm) — first on `PATH`; `npm run dev/build/test/e2e` stop with a clear error otherwise (`frontend/scripts/check-node.mjs`)
- **Docker** with Docker Compose v2 (local stack and Testcontainers integration tests)

Maven does not need to be installed: use `backend/mvnw` (`mvnw.cmd` on Windows).

## Run locally

### 1. Infrastructure

```bash
cp .env.example .env          # local-only defaults; .env is git-ignored
docker compose up -d
docker compose ps             # postgres, keycloak, mailpit -> (healthy)
```

| Service | URL / port | Credentials |
|---|---|---|
| PostgreSQL | `localhost:5432`, DB `myschool` | `POSTGRES_USER` / `POSTGRES_PASSWORD` from `.env` |
| Keycloak admin console | http://localhost:8180 | `KEYCLOAK_ADMIN_USER` / `KEYCLOAK_ADMIN_PASSWORD` from `.env` |
| Mailpit (SMTP / web UI) | `localhost:1025` / http://localhost:8025 | none |

Stop with `docker compose down` (add `-v` to wipe the database volume).

### 2. Backend

```bash
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

The `local` profile connects to the compose PostgreSQL (`POSTGRES_*` env vars, same defaults as `.env.example`).
Flyway migrates the schema on startup.

- Health: http://localhost:8080/actuator/health
- Build info: http://localhost:8080/api/v1/system/info

From the repo root you can also use `mvn -f backend/pom.xml …` (or `backend/mvnw -f backend/pom.xml …`).

### 3. Frontend

Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS). Needs Node.js 24; no Java.

```bash
cd frontend
npm ci
npm run dev                   # http://localhost:3000 (backend must be running at BACKEND_URL)
```

Next.js is the backend-for-frontend (ADR-0007): the browser talks only to Next, and Next calls the Spring API
from the server. The backend address comes from `BACKEND_URL` (server-side only, never sent to the browser);
`frontend/.env.development` sets it to `http://localhost:8080` for `npm run dev`, `frontend/.env.example`
documents it, and local overrides go in `frontend/.env.local` (git-ignored).
The home page shows the backend name and version from `GET /api/v1/system/info`.

The API types are generated from `docs/api/openapi.yaml` (openapi-typescript) into
`frontend/src/lib/api/schema.d.ts` and used by the typed openapi-fetch client (`src/lib/api/client.ts`, server-only).
The file is git-ignored and never edited by hand; `npm run dev`, `npm test`, `npm run build` and `npm run e2e`
regenerate it automatically.

```bash
npm run api:generate          # regenerate the API types manually
```

## Tests and checks

```bash
# Backend: compile (incl. OpenAPI code generation), unit + MockMvc tests (Surefire),
# Testcontainers integration tests *IT (Failsafe, needs Docker), Spring Modulith verify(), Spotless check
cd backend
./mvnw spotless:apply         # format Java sources (palantir-java-format)
./mvnw verify

# API contract lint (from the repo root)
npx @redocly/cli@2 lint docs/api/openapi.yaml
```

```bash
# Frontend (from frontend/)
npm run lint                  # ESLint (eslint-config-next)
npm run format:check          # Prettier (npm run format to fix)
npm test                      # Vitest + Testing Library, single run
npm run build                 # production build -> .next/ (standalone output)
npx playwright install chromium   # once per machine
npm run e2e                   # Playwright smoke test: builds, starts `next start` on :3100 against a stub backend on :4010
```

## Contract-first workflow

1. Change `docs/api/openapi.yaml` and lint it.
2. Backend: `./mvnw compile` regenerates the Spring interfaces/DTOs (`com.myschool.api`, `com.myschool.api.model`)
   into `backend/target/generated-sources/openapi`; controllers implement them. Generated code is never committed.
3. Frontend: `npm run api:generate` (also run by `npm run dev` / `test` / `build` / `e2e`) regenerates the TypeScript
   types (`paths`, `components['schemas']['SystemInfo']`, ...) into `frontend/src/lib/api/schema.d.ts`, used by the
   typed openapi-fetch client. Generated code is never committed.

CI (`.github/workflows/ci.yml`) runs the API lint, the backend build and the frontend checks (lint, format, Vitest, build, Playwright smoke) on every pull request and on push to `main`.
