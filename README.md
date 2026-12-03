# MySchool

Multi-tenant school management SaaS for private schools in Tunisia (FR/AR).

| Path | Content |
|---|---|
| `backend/` | Spring Boot 4.2 / Java 21 / Maven (standalone project, Maven wrapper included) |
| `frontend/` | Angular workspace |
| `docs/api/openapi.yaml` | API contract (source of truth, contract-first — ADR-0006) |
| `docs/` | Product, feature specs, ADRs |
| `docker-compose.yml` | Local infrastructure: PostgreSQL, Keycloak, Mailpit |

## Prerequisites

- **JDK 21** (Temurin recommended) — also needed by the frontend API client generator
- **Node.js 24 LTS** (with npm)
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

> **TODO (F-001 Phase 4):** Angular workspace, `npm run api:generate`, `npm start` (dev proxy to the backend),
> lint / format / test / build / Playwright commands.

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

Frontend: see the TODO above (Phase 4).

## Contract-first workflow

1. Change `docs/api/openapi.yaml` and lint it.
2. Backend: `./mvnw compile` regenerates the Spring interfaces/DTOs (`com.myschool.api`, `com.myschool.api.model`)
   into `backend/target/generated-sources/openapi`; controllers implement them. Generated code is never committed.
3. Frontend: regenerate the Angular client (Phase 4).

CI (`.github/workflows/ci.yml`) runs the API lint and the backend build on every pull request and on push to `main`.
