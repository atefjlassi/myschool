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
| PostgreSQL | `localhost:5432`, DB `myschool` | see "Database roles" below |
| Keycloak admin console | http://localhost:8180 | `KEYCLOAK_ADMIN_USER` / `KEYCLOAK_ADMIN_PASSWORD` from `.env` |
| Keycloak realm `myschool` | issuer http://localhost:8180/realms/myschool | dev users below |
| Mailpit (SMTP / web UI) | `localhost:1025` / http://localhost:8025 | none |

Stop with `docker compose down` (add `-v` to wipe the database volume).

> **Upgrading from F-001 (one-time reset).** F-002 splits the database into two roles and imports the Keycloak
> realm; both only happen on an empty volume. Refresh your `.env` from `.env.example` (new variables below,
> `POSTGRES_USER` is now the bootstrap superuser `postgres`), then run once:
>
> ```bash
> docker compose down -v && docker compose up -d
> ```
>
> The same applies after editing `docker/keycloak/*.json` (Keycloak skips the import when the realm exists).

> **F-004 (one more reset).** The realm now has a password policy, SMTP settings (Mailpit), action-token
> lifespans and the invitation redirect URIs; the database gets the audit log, organization lifecycle columns and
> invitations. Refresh `.env` from `.env.example` (new: `APP_URL`, `MAIL_FROM`, `MAIL_PROVIDER`, `BREVO_API_KEY`,
> `KC_SMTP_*`) and run `docker compose down -v && docker compose up -d` once (or delete the `myschool` realm in the
> Keycloak admin console and restart the `keycloak` service).

> **F-006 (one more reset).** A staff account now belongs to one organization only (ADR-0013): `teacher@` is
> replaced by `teacher.a@` (A) and `teacher.b@` (B), and the new `parent@` (A and B) has the organization
> switcher. The new database guard migration refuses a database seeded before F-006 (it stops with
> `F-006: ... account(s) break ADR-0013`), and Keycloak only imports the new users into an empty realm, so run
> `docker compose down -v && docker compose up -d` once.

#### Database roles (ADR-0009)

| Role | Env (`.env`) | Used by |
|---|---|---|
| `postgres` (superuser) | `POSTGRES_USER` / `POSTGRES_PASSWORD` | container init scripts only |
| `myschool_owner` | `MYSCHOOL_DB_OWNER_USER` / `MYSCHOOL_DB_OWNER_PASSWORD` | Flyway (owns schema and tables) |
| `myschool_app` | `MYSCHOOL_DB_APP_USER` / `MYSCHOOL_DB_APP_PASSWORD` | backend DataSource (DML only, row-level security applies) |

Roles are created by `docker/postgres/init/02-myschool-roles.sql`. Tenant-owned tables use PostgreSQL row-level
security: in `psql` as `myschool_app` you see no rows until `app.tenant_id` is set; to inspect everything, connect
as `myschool_owner` and run `SELECT set_config('app.platform', 'on', false);` (local debugging only).

#### Keycloak (realm `myschool`, F-002)

Imported from `docker/keycloak/myschool-realm.json` and `myschool-users-0.json`. Client secrets come from `.env`:
`MYSCHOOL_WEB_CLIENT_SECRET` (Next.js BFF, confidential client `myschool-web`) and `KEYCLOAK_ADMIN_CLIENT_SECRET`
(backend service account `myschool-backend`, Keycloak admin API; the same variable is read by the backend and passed
by compose to the realm import). `KEYCLOAK_ISSUER_URI` is the issuer the backend validates.

**Emails (F-004).** Keycloak sends password-reset and "choose your password" emails through the realm SMTP
settings, which are `${...}` placeholders filled from the compose environment: locally `KC_SMTP_HOST=mailpit`,
port `1025`, no TLS, no auth, sender `MAIL_FROM` / "MySchool". Open http://localhost:8025 to read them. Other
environments use the Brevo SMTP relay (`smtp-relay.brevo.com:587`, STARTTLS, password from Keycloak's vault),
provisioned by the deployment runbook, never from this file. Password policy: 10 to 128 characters, not the
username or email, not one of the last 3 passwords (existing dev users keep `Dev-only-2026!` until they change it).
Reset links are valid 30 minutes.

**Dev users — local development only, never reuse this password anywhere.** Password for all: `Dev-only-2026!`

| Username | Keycloak realm role | Memberships (DB seed) | Active tenant at first login |
|---|---|---|---|
| `admin@myschool.local` | `PLATFORM_ADMIN` | none | none |
| `owner.a@myschool.local` | | `OWNER` @ École Les Oliviers (A) | A |
| `secretary.b@myschool.local` | | `SECRETARY` @ École El Amal (B) | B |
| `teacher.a@myschool.local` | | `TEACHER` @ A | A |
| `teacher.b@myschool.local` | | `TEACHER` @ B | B |
| `parent@myschool.local` | | `PARENT` @ A and @ B | A (can switch to B) |

**Dev invitation (local seed only).** A pending `OWNER` invitation to École El Amal for `owner.b@myschool.local`
(no Keycloak account yet, so it exercises the account-setup flow) with a fixed, public, dev-only token:
http://localhost:3000/fr/invitations/dev-only-invitation-token-el-amal-owner-b00 (only its SHA-256 is stored;
valid one year from seeding). Invitations created from the console get a random token shown once.

### 2. Backend

```bash
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

The `local` profile connects to the compose PostgreSQL and Keycloak, with the same defaults as `.env.example`
(it also reads `../.env`): the DataSource uses `myschool_app`, Flyway uses `myschool_owner`. Flyway migrates the
schema on startup and, **with the `local` profile only**, loads the dev seed `db/seed/local/R__local_seed.sql`
(the two organizations, the memberships of the dev users above and the dev invitation). Emails sent by the backend
(invitations) go to Mailpit (`MAIL_PROVIDER=smtp`, `spring.mail` on `localhost:1025`); links point to `APP_URL`
(default http://localhost:3000). A database seeded with `local` must keep
being started with `local` (otherwise Flyway validation fails); `docker compose down -v` resets it.

Other profiles need `MYSCHOOL_DB_URL`, `MYSCHOOL_DB_APP_USER/PASSWORD`, `MYSCHOOL_DB_OWNER_USER/PASSWORD`,
`KEYCLOAK_ISSUER_URI` and `KEYCLOAK_ADMIN_CLIENT_SECRET` (+ optional `KEYCLOAK_ADMIN_CLIENT_ID`), `APP_URL`,
`MAIL_FROM` and the email provider: `MAIL_PROVIDER=brevo` (default) with `BREVO_API_KEY` (startup fails without
it), or `MAIL_PROVIDER=smtp` with `SPRING_MAIL_HOST`/`SPRING_MAIL_PORT`; logs are structured JSON (ECS) there.

Every `/api/v1/**` endpoint except `system/info` needs a Keycloak access token (`Authorization: Bearer ...`,
audience `myschool-api`); errors are `application/problem+json` with a `code` (e.g. `auth.unauthenticated`).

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

Next.js is the backend-for-frontend (ADR-0007, ADR-0008): the browser talks only to Next, and Next calls the
Spring API from the server with the user's token. Login is OIDC Authorization Code + PKCE against Keycloak
(`/auth/login`, `/auth/callback`, `/auth/logout`); the tokens live in an encrypted, HttpOnly
`__Host-myschool_session` cookie and never reach the browser. `src/proxy.ts` refreshes the access token when it
expires within 60 s. Pages are under `/fr/...` and `/ar/...` (Arabic is RTL); `/` goes to the `NEXT_LOCALE` cookie
locale, or logs in first and uses the user's saved language.

#### Environment (server-side only, never `NEXT_PUBLIC_*`)

| Variable | Dev value (`frontend/.env.development`) | Purpose |
|---|---|---|
| `APP_URL` | `http://localhost:3000` | Public URL: OIDC redirect URI (`APP_URL/auth/callback`), logout Origin check |
| `BACKEND_URL` | `http://localhost:8080` | Spring API |
| `KEYCLOAK_ISSUER` | `http://localhost:8180/realms/myschool` | Realm issuer; must be `https` except on localhost |
| `KEYCLOAK_CLIENT_ID` | `myschool-web` | Confidential client |
| `KEYCLOAK_CLIENT_SECRET` | `dev-only-myschool-web-secret` | Must equal `MYSCHOOL_WEB_CLIENT_SECRET` of the compose Keycloak |
| `SESSION_SECRET` | dev-only key | Comma-separated base64url 32-byte keys; the first encrypts, all decrypt (rotation) |

`frontend/.env.example` documents them; `.env.development` holds **dev-only** values for `npm run dev`; local
overrides go in `frontend/.env.local` (git-ignored). `next start` / Docker need them in the environment. Generate
a key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

#### Run against the local Keycloak

1. `docker compose up -d` (realm `myschool` imported, see above) and the backend with the `local` profile.
2. `cd frontend && npm run dev`, open http://localhost:3000 and sign in with a dev user from the table above
   (password `Dev-only-2026!`, local only). `parent@myschool.local` has two organizations and gets the
   organization switcher in the header (staff accounts such as `teacher.a@` belong to one organization, ADR-0013).

Secure `__Host-` cookies work on `http://localhost` only; testing from another device on the LAN needs HTTPS.

#### Test server

A free test version online: [with GitHub Codespaces](docs/deployment/github-codespaces.md) (no bank card), or [on one small server](docs/deployment/test-server.md).

#### End-to-end tests

- `npm run e2e` (CI): builds, starts `next start` on :3100 against `e2e/stub/server.mjs` on :4010, a small OIDC
  provider (login page with the seed users as buttons, plus the stub-only `newcomer@stub.local` without any
  membership) plus a contract-shaped API stub that applies the ADR-0013 account rule. No Keycloak, no backend.
- `npm run e2e:fullstack` (AC-25, local only): `playwright.fullstack.config.ts` runs `e2e/fullstack/` against the
  real stack. Prerequisites: compose up, backend `local` profile on :8080, `npm run dev` (or `npm run build &&
  npm start` with the env above) on :3000. It logs in through the real Keycloak page, switches language and
  tenant (as `parent@`), logs out, and saves a screenshot of the Arabic Keycloak login page in `test-results/`.

#### Platform console and invitations (F-004)

- **Console** (`PLATFORM_ADMIN` only, French only): http://localhost:3000/fr/platform/organizations. Sign in as
  `admin@myschool.local`: without `returnTo`, a platform admin with no organization lands there; other users get
  the forbidden page (the layout checks `GET /me`, the API checks again). `/ar/platform/...` is redirected to `/fr`.
  Organizations: list with status filter, search and sort (state in the URL), create, edit (merge `PATCH` with
  `version`; slug only while `TRIAL`), status buttons from `allowedTransitions` with confirmation (archiving asks
  for the slug), owner invitations (the link is shown **once** in a dialog with a copy button; "Renvoyer" issues a
  new one and kills the old link; "Révoquer"). Audit page: http://localhost:3000/fr/platform/audit (filters by
  organization, action and Tunis calendar days, newest first). Every BFF → API call sends an `X-Request-Id`.
  Console strings live in `frontend/messages/platform/fr.json` (merged for `fr` only).
- **Invitation pages** (FR/AR): `/{locale}/invitations/{token}` is public (exact 43-character token in
  `proxy.ts`), sent with `Referrer-Policy: strict-origin` and `Cache-Control: no-store`, and rate-limited per client IP
  by the BFF (preview 30/min, "Créer mon compte" 5/min; `INVITATION_PREVIEW_RATE_LIMIT` /
  `INVITATION_ACCOUNT_RATE_LIMIT` override them, e2e only). The client IP is read from the right of
  `X-Forwarded-For`: set `TRUSTED_PROXY_HOPS` to the number of trusted proxies in front of Next (default 1). "Créer mon compte" asks Keycloak to email a "choose your
  password" link (Mailpit locally); Keycloak then returns to `/{locale}/invitations/{token}/accept` **without** a
  session, so that page starts a normal login and comes back. "J'ai déjà un compte" goes to the same accept page
  through login. Accepting switches the active organization and opens the `/{locale}/setup` placeholder (F-101).
  Tokens are never logged (API paths are masked as `/invitations/:token`).
- **Shell banners**: suspended organization (everyone, read-only) and plan expiry within 15 days (owners only, from
  `activeTenantPlan`); an archived organization disappears from `/me`.
- **Full-stack e2e** (`npm run e2e:fullstack`) adds `invitation.spec.ts` (console invite → our email → Keycloak
  action email → password policy message → password → login → accept → `/fr/setup`; inviting `teacher.a@` as owner
  of El Amal is refused under the email field, F-006) and `password-reset.spec.ts`
  (forgot password FR and AR, neutral answer for an unknown email), reading mail through Mailpit's API
  (http://localhost:8025). They create their own organizations and users, so they can be re-run; Next must run on
  :3000 (the only port registered in the Keycloak client), pointing `BACKEND_URL` at the F-004 backend.

The home page shows the user's organization and roles (`GET /api/v1/me`) and, in its footer, the backend name and
version from `GET /api/v1/system/info`.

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
# Testcontainers integration tests *IT (Failsafe, needs Docker: PostgreSQL 18 with the same two roles,
# Keycloak 26.8.2 with the committed realm for KeycloakRealmIT and, with Mailpit, KeycloakInvitationIT), Spring Modulith verify(), ArchUnit, Spotless check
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
npm run e2e                   # Playwright: builds, starts `next start` on :3100 against the OIDC + API stub on :4010
npm run e2e:fullstack         # Playwright against the real stack (local only, see "Full-stack e2e" above)
```

## Contract-first workflow

1. Change `docs/api/openapi.yaml` and lint it.
2. Backend: `./mvnw compile` regenerates the Spring interfaces/DTOs (`com.myschool.api`, `com.myschool.api.model`)
   into `backend/target/generated-sources/openapi`; controllers implement them. Generated code is never committed.
3. Frontend: `npm run api:generate` (also run by `npm run dev` / `test` / `build` / `e2e`) regenerates the TypeScript
   types (`paths`, `components['schemas']['SystemInfo']`, ...) into `frontend/src/lib/api/schema.d.ts`, used by the
   typed openapi-fetch client. Generated code is never committed.

CI (`.github/workflows/ci.yml`) runs the API lint, the backend build and the frontend checks (lint, format, Vitest, build, Playwright against the stub) on every pull request and on push to `main`.
