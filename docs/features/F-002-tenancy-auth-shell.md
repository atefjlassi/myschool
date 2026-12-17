# F-002 — Tenancy, authentication and app shell

- **Release:** R0
- **Status:** approved (2026-12-14)
- **Absorbs:** former F-003 (merged 2026-12-13)
- **Modules:** backend `shared` (tenant plumbing), `identity`, `platform` (minimal `organization`); frontend auth (BFF) + app shell; Keycloak realm
- **Roles:** every role logs in; `PLATFORM_ADMIN` for the cross-tenant path
- **ADRs:** 0002 (tenancy, RLS), 0003 (Keycloak, memberships), 0004 (FR/AR, RTL), 0007 (Next.js BFF), 0008 (openid-client session)

## Why
Every R1 feature needs a logged-in user, an active tenant, roles, and a guarantee that one school never sees another school's data. Building tenancy and auth together lets us prove isolation end to end with real Keycloak tokens, and gives every later feature a shell (layout, navigation, FR/AR) to plug into.

## User stories
- As any user, I log in once with Keycloak and land in the app in my language (FR or AR), with my organization and role visible.
- As a user who belongs to two organizations (a teacher working in two private schools, a parent with children in both), I switch between them without logging out.
- As any user, I switch the interface between French and Arabic; Arabic is right-to-left.
- As any user, I log out and my session ends both in the app and in Keycloak.
- As the platform admin, I can run cross-tenant operations, and every such operation is traceable.
- As a developer, I write a tenant-isolation test for a new table in a few lines using a shared harness, and the database refuses cross-tenant reads even if my code forgets the filter.

## Acceptance criteria

### Backend — tenancy
- **AC-1** Every tenant-owned entity extends `TenantAwareEntity` (`tenantId` with Hibernate `@TenantId`, audit fields, `@Version`). The tenant comes **only** from the JWT `tenant_id` claim.
- **AC-2** A tenant endpoint called with no `tenant_id` claim returns `403` `tenant.missing`; with a tenant where the user has no active membership, `403` `tenant.forbidden`.
- **AC-3** Every tenant-owned table has RLS `ENABLE` + `FORCE` with the ADR-0002 policy; the app connects as a DB role that does not own tables (Flyway runs as the owner role). The backend sets `app.tenant_id` transaction-locally at the start of every transaction.
- **AC-4** **RLS proof**: with the Hibernate filter bypassed (native query `SELECT * FROM <table>` as tenant A), rows of tenant B are not returned.
- **AC-5** `TenantContext.runAsPlatform(reason, action)` is the only way to read across tenants; it requires `PLATFORM_ADMIN`, sets the RLS bypass for that transaction only, and logs a structured `platform_access` event (user, reason, timestamp). Calling it without `PLATFORM_ADMIN` throws.
- **AC-6** Test harness: `@TenantIsolationTest` (or equivalent base) provides two tenants, users in each, and helpers to call endpoints/repositories "as tenant A / as tenant B"; used by this feature's own tests.

### Backend — identity
- **AC-7** Spring Security OAuth2 resource server validates Keycloak JWTs (issuer, audience `myschool-api`, signature, expiry); invalid/missing token → `401`.
- **AC-8** Tables: global `app_user` (Keycloak `sub`, email, display name, preferred locale), tenant-owned `membership` (user, role, `establishment_id` nullable = all, status). A user is created/updated on first authenticated call (just-in-time from token claims).
- **AC-9** Authorities are built per request from the user's active memberships in the token's tenant (cached briefly); `PLATFORM_ADMIN` comes from the Keycloak realm role. `@PreAuthorize("hasRole('OWNER')")` works on endpoints.
- **AC-10** `GET /api/v1/me` returns the user, the active tenant (id, name), roles in it, and the list of organizations the user can switch to (id, name).
- **AC-11** `POST /api/v1/me/active-tenant` with an organization id the user has an active membership in records it as the user's next active tenant (Keycloak user attribute used by the `tenant_id` mapper); otherwise `403 tenant.forbidden`.
- **AC-12** Minimal `organization` table (id, legal name FR/AR, status) — platform-owned, extended by F-004.

### Keycloak (local dev)
- **AC-13** `docker compose up` imports realm `myschool`: confidential client `myschool-web` (PKCE S256, redirect `http://localhost:3000/auth/callback`), audience `myschool-api`, `tenant_id` claim mapper, realm role `PLATFORM_ADMIN`, FR/AR login theme locale switch, access token 5 min.
- **AC-14** Dev seed (local profile only — never in other environments): 2 organizations, users: platform admin, owner of org A, secretary of org B, one teacher with memberships in A and B. Credentials documented in README (dev-only).

### Frontend — auth (BFF, ADR-0008)
- **AC-15** Visiting any app page without a session redirects to Keycloak; after login the user returns to the page they asked for (`returnTo`, relative paths only).
- **AC-16** Session is a `jose`-encrypted `__Host-` cookie (HttpOnly, Secure, SameSite=Lax); no token in client bundles, `localStorage` or HTML.
- **AC-17** An expired access token is refreshed transparently by `proxy.ts`; a revoked/expired refresh token sends the user back to login.
- **AC-18** Logout destroys the session and ends the Keycloak session (RP-initiated logout); the back button doesn't show protected data afterwards.
- **AC-19** Every Spring call from Server Components/Actions carries the user's bearer token; a `401` from Spring triggers a re-login, a `403` shows a translated "forbidden" page.

### Frontend — app shell
- **AC-20** Routes under `/fr/...` and `/ar/...` (next-intl); `/` redirects to the user's preferred locale (cookie, else `fr`). `<html lang dir>` matches; Arabic renders RTL with an Arabic-capable font.
- **AC-21** Shell layout: header (organization name, user menu with name + role, language switcher, tenant switcher shown only with ≥ 2 organizations, logout), sidebar with role-filtered navigation placeholders, main area. Usable at 375 px width (collapsible sidebar).
- **AC-22** Home page shows "Bienvenue / مرحبا {name}", active organization and roles, from `GET /api/v1/me`.
- **AC-23** *(since ADR-0013 / F-006, only family-only accounts have several organizations)* Tenant switch from the header: changes active organization, page reloads with the new organization's name and roles; no logout.
- **AC-24** All shell strings exist in `messages/fr.json` and `messages/ar.json` (parity test); no physical-direction CSS.

### End-to-end proof
- **AC-25** Playwright against the real stack (Keycloak + backend + Next): log in as owner A → home shows org A; switch language to AR → RTL; log out → back to login. Teacher with two memberships → switch tenant → org B shown. Runs locally; CI runs the stub-based tests plus backend integration tests (full-stack e2e in CI decided in design).

## Business rules
- **RLS isolates tenants (organizations) only.** Access to establishments *within* a tenant is enforced by the application from memberships (an `OWNER` with `establishment_id = NULL` sees all establishments, e.g. to compare their revenue; a `DIRECTOR` of E1 sees only E1). Cross-organization views are out of scope; if ever needed, aggregate per tenant in its own context — never via `runAsPlatform`.
- Tenant = Organization (ADR-0005). Memberships: `OWNER` org-wide; other roles usually establishment-scoped — establishment enforcement arrives with establishments (F-101); F-002 stores `establishment_id` but only checks tenant + role.
- A suspended organization (status) blocks writes — enforced from F-004; F-002 only stores the status.
- No PII in logs (tokens, emails, names); `platform_access` events log user id, not name.

## Data
- `organization` (platform-owned, no RLS by tenant; readable by members through `/me` only).
- `app_user` (global, no `tenant_id`).
- `membership` (tenant-owned, RLS): `id, tenant_id, user_id, role, establishment_id NULL, status, audit, version`; unique `(tenant_id, user_id, role, establishment_id)`.

## API
| Method | Path | Roles |
|---|---|---|
| GET | `/api/v1/me` | any authenticated |
| POST | `/api/v1/me/active-tenant` | any authenticated (membership checked) |
(Architect finalizes schemas and error codes in `openapi.yaml`.)

## UI
Login is Keycloak's page (FR/AR theme). App: shell + home. Forbidden page, session-expired redirect, error page — all FR/AR.

## Out of scope
Platform console UI, invitations, organization lifecycle (F-004); persistent audit log (F-005 — `platform_access` is a structured log event until then); establishment-level permissions (F-101); login by phone number (R3); "log out everywhere" / server-side session store (ADR-0008, later).

## Decisions (Gate 1, 2026-12-14)
1. **Session lifetimes:** access token 5 min; Keycloak SSO idle 8 h, max 12 h; no "remember me".
2. **Locale preference:** `NEXT_LOCALE` cookie + `app_user.preferred_locale`.
3. **Tenant switch:** backend sets a Keycloak user attribute; the BFF refreshes the token so the mapper issues the new `tenant_id` (no token exchange). Architect confirms feasibility in design.
4. **Full-stack e2e (AC-25):** local only in F-002; CI later.

## Design

Architect, 2026-12-14. Contract: `docs/api/openapi.yaml` (`identity` tag). New ADR: **ADR-0009** (DB roles, per-transaction tenant settings, RLS policy shape). Items marked **[VERIFY]** must be proven by the named test before the PR is merged.

### 1. Module ownership and dependencies (ADR-0001)

| Module | Owns in F-002 | Public API (root package) |
|---|---|---|
| `shared` | `AuditedEntity`, `TenantAwareEntity`, `TenantContext`, `TenantIdentifierResolver`, `TenantAwareJpaTransactionManager`, async `TenantContextTaskDecorator`, ProblemDetail handling (`ApiProblem`, `ProblemCodes`), JPA auditing | `com.myschool.shared.tenant.TenantContext`, `TenantAwareEntity`, `AuditedEntity`, `com.myschool.shared.web.ProblemCodes` |
| `platform` | `organization` table + entity | `OrganizationApi.findSummaries(Collection<UUID>) : List<OrganizationSummary>`; `OrganizationSummary(UUID id, String legalNameFr, String legalNameAr, OrganizationStatus status)` |
| `identity` | `app_user`, `membership`, security config, JWT → authorities, tenant resolution filter, JIT provisioning, Keycloak admin adapter, `/me` endpoints | none needed by other modules in F-002 (current user id/tenant come from `shared.TenantContext`) |

Dependency direction: `identity → platform → shared`, `identity → shared`. **`platform` must never depend on `identity`** (Modulith rejects cycles). Consequence for F-004: invitation acceptance (which creates an `OWNER` membership) lives in `identity`, or `platform` publishes an `OrganizationCreated`/`OwnerInvited` event that `identity` consumes.

Events: none published in F-002. `identity.MembershipChanged(tenantId, userId)` will be introduced by the first feature that writes memberships (F-004/F-107). Its listener evicts the authorities cache (§5.3).

### 2. Database roles (AC-3, ADR-0009)

| Role | Attributes | Used by | Rights |
|---|---|---|---|
| `postgres` (container superuser) | SUPERUSER | docker entrypoint, init scripts only | everything; **never** used by the app or Flyway |
| `myschool_owner` | LOGIN, NOSUPERUSER, NOBYPASSRLS | **Flyway** | owns database `myschool` → owns schema `public` (PG 15+ `pg_database_owner`) and every table |
| `myschool_app` | LOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE | **runtime DataSource** | `CONNECT`, `USAGE ON SCHEMA public`, DML on tables/sequences through default privileges; owns nothing |

Roles are **not** created by Flyway, because creating them needs `CREATEROLE` and managed databases differ. Each environment creates them:
- **Compose:** new init script `docker/postgres/init/02-myschool-roles.sql` (psql, runs on an empty volume). Same `\set … \`echo $VAR\`` pattern as `01-databases.sql`. It creates both roles, runs `ALTER DATABASE myschool OWNER TO myschool_owner`, and grants `CONNECT` to `myschool_app`. Compose passes `MYSCHOOL_DB_OWNER_PASSWORD` and `MYSCHOOL_DB_APP_PASSWORD` to the postgres service.
- **`.env.example`:** `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=postgres` (bootstrap superuser). New: `MYSCHOOL_DB_OWNER_USER=myschool_owner`, `MYSCHOOL_DB_OWNER_PASSWORD=myschool_owner`, `MYSCHOOL_DB_APP_USER=myschool_app`, `MYSCHOOL_DB_APP_PASSWORD=myschool_app`. **Breaking for existing dev volumes:** `docker compose down -v` once (README note).
- **Testcontainers:** `TestcontainersConfiguration` copies the same `02-myschool-roles.sql` into `/docker-entrypoint-initdb.d/` (`withCopyFileToContainer`, plus env vars for passwords, `POSTGRES_DB=myschool`). It drops `@ServiceConnection` and registers properties through a `DynamicPropertyRegistrar` bean: `spring.datasource.*` uses `myschool_app` and `spring.flyway.{url,user,password}` uses `myschool_owner`. Testcontainers' default user is a superuser, which would bypass RLS and make AC-4 meaningless. Maven makes the script available through a `testResources` entry pointing at `../docker/postgres/init`.
- **CI:** nothing extra; Testcontainers covers it.
- **Prod:** documented runbook (out of scope), same two roles.

`application.yml` (all profiles):
```yaml
spring:
  datasource:
    url: ${MYSCHOOL_DB_URL}
    username: ${MYSCHOOL_DB_APP_USER}
    password: ${MYSCHOOL_DB_APP_PASSWORD}
  flyway:
    user: ${MYSCHOOL_DB_OWNER_USER}
    password: ${MYSCHOOL_DB_OWNER_PASSWORD}
    placeholders:
      app_role: ${MYSCHOOL_DB_APP_USER}
```
`application-local.yml` supplies the URL from `POSTGRES_HOST/PORT/DB` and the local defaults. It also adds the seed location (§3.5).

**Grants from migrations.** The first F-002 migration runs as the owner:
```sql
GRANT USAGE ON SCHEMA public TO ${app_role};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${app_role};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${app_role};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${app_role};
```
Every table created later by `myschool_owner` is granted automatically. `flyway_schema_history` already exists before this migration and is **not** granted, so the app cannot read it. The migration fails fast if the app role does not exist.

### 3. Schema

Conventions: ids are `UUID` (Hibernate `@UuidGenerator(style = VERSION_7)` **[VERIFY]** the enum name in Hibernate 7; DB default `uuidv7()` (PG 18) for SQL inserts). Timestamps are `TIMESTAMPTZ`. Enums are `VARCHAR` + `CHECK` (`@Enumerated(STRING)`). Audit columns, on every table except where noted: `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `created_by UUID NULL` (app_user id, null for self/system), `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_by UUID NULL`, `version BIGINT NOT NULL DEFAULT 0`.

#### 3.1 Migrations (in order)
| File | Content |
|---|---|
| `V202612141000__app_role_default_privileges.sql` | grants/default privileges above |
| `V202612141010__platform_organization.sql` | `organization` |
| `V202612141020__identity_app_user.sql` | `app_user` |
| `V202612141030__identity_membership.sql` | `membership` + RLS (ENABLE, FORCE, policies) |
| `db/seed/local/R__local_seed.sql` | local profile only (§3.5) |

#### 3.2 `organization` (module `platform`; platform-owned: no `tenant_id`, no RLS; it *is* the tenant)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | UUID PK | no | = tenant id everywhere |
| `legal_name_fr` | VARCHAR(200) | no | bilingual, printed on documents |
| `legal_name_ar` | VARCHAR(200) | yes | AR optional (F-004 AC-1) |
| `status` | VARCHAR(20) | no | `TRIAL`\|`ACTIVE`\|`SUSPENDED`\|`ARCHIVED`, default `TRIAL`; only stored in F-002 |
| audit + `version` | | | |

No extra index in F-002. F-004 adds slug, tax id, contact fields and plan. Entity extends `AuditedEntity`, not `TenantAwareEntity`. The app role can read and write it; writes happen only in `platform` code (F-004, under `runAsPlatform`).

#### 3.3 `app_user` (module `identity`; global, no `tenant_id`, no RLS; PII)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | UUID PK | no | our id, used in FKs and logs |
| `keycloak_sub` | VARCHAR(255) UNIQUE | no | JWT `sub`; string because `sub` is not guaranteed to be a UUID |
| `email` | VARCHAR(320) | yes | PII; parents may have none (R3 phone login) |
| `display_name` | VARCHAR(200) | no | PII; from `name`, fallback `preferred_username` |
| `preferred_locale` | VARCHAR(2) | no | `fr`\|`ar`, default `fr` |
| `created_at`, `updated_at`, `version` | | | no `created_by` (self-provisioned) |

The user name is a login identity, not printed on official documents, so there is no AR variant here. Staff/guardian records with FR/AR names come with F-102/F-107.

#### 3.4 `membership` (module `identity`; **tenant-owned, RLS**)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | UUID PK | no | |
| `tenant_id` | UUID | no | FK → `organization(id)` |
| `user_id` | UUID | no | FK → `app_user(id)` |
| `role` | VARCHAR(20) | no | `OWNER`\|`DIRECTOR`\|`SECRETARY`\|`ACCOUNTANT`\|`TEACHER`\|`PARENT`\|`STUDENT` |
| `establishment_id` | UUID | yes | null = all establishments; FK added by F-101 |
| `status` | VARCHAR(20) | no | `ACTIVE`\|`REVOKED`, default `ACTIVE` |
| audit + `version` | | | |

Constraints and indexes:
- `UNIQUE NULLS NOT DISTINCT (tenant_id, user_id, role, establishment_id)`. Plain `UNIQUE` would allow duplicate org-wide rows because NULLs are distinct.
- `CHECK (role <> 'OWNER' OR establishment_id IS NULL)`: OWNER is organization-wide (ADR-0003).
- `INDEX (user_id, tenant_id)` for `/me` and the authorities lookup. The unique constraint already covers lookups that start with `tenant_id`.

RLS (ADR-0002 policy, with the `NULLIF` and self-read amendments from ADR-0009):
```sql
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON membership
  USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on')
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on');
-- A user may read (never write) their own memberships in every tenant: /me organization list, tenant switch, authorities.
CREATE POLICY membership_self_read ON membership FOR SELECT
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
```
`NULLIF` is required. After a transaction-local `set_config` ends, PostgreSQL leaves the custom setting defined as `''`, not NULL, and `''::uuid` raises an error instead of returning no rows. The `tenant_isolation` policy name is mandatory for every tenant-owned table, and `RlsCoverageIT` checks it.

#### 3.5 Dev seed (AC-14): Flyway repeatable migration, local profile only
- File `backend/src/main/resources/db/seed/local/R__local_seed.sql`. Only `application-local.yml` sets `spring.flyway.locations: classpath:db/migration,classpath:db/seed/local`. `application.yml` and tests use `classpath:db/migration` only, and `FlywayLocationsTest` asserts this.
- Fixed UUIDs, `ON CONFLICT DO NOTHING`. It starts with `SELECT set_config('app.platform', 'on', true);` because FORCE RLS also applies to the owner. Flyway wraps each migration in a transaction, so the bypass ends with the script.
- Data: org A "École Les Oliviers / مدرسة الزياتين" (`ACTIVE`), org B "École El Amal / مدرسة الأمل" (`ACTIVE`); `app_user` rows whose `keycloak_sub` equals the fixed Keycloak user ids from the realm import (§7); memberships: `owner.a` OWNER@A, `secretary.b` SECRETARY@B, `teacher` TEACHER@A + TEACHER@B; `admin` has none.
- We chose this over a `@Profile("local")` Java seeder. A seeder would have to write `platform` and `identity` data across tenants with no authenticated user, which means a second bypass path. SQL as owner with an explicit, script-scoped bypass is simpler and never compiled into non-local behaviour.
- Caveat: a local DB seeded with the `local` profile and then started without it fails Flyway validation ("applied migration not resolved locally"). Use the same profile, or `docker compose down -v`.

### 4. Tenant plumbing (`shared`)

#### 4.1 `TenantContext`
- State is a `ThreadLocal<TenantScope>`. `TenantScope(UUID userId, UUID tenantId /*nullable*/, boolean platform)` is immutable.
- Public read API (bean `TenantContext`, also static accessors for entity listeners): `Optional<UUID> currentTenant()`, `UUID requireTenant()` (throws `TenantMissingException` → 403 `tenant.missing`), `Optional<UUID> currentUserId()`, `boolean isPlatform()`.
- Only two callers may bind it: `identity`'s `TenantResolutionFilter` (per request) and `TenantContextTaskDecorator` (copies the scope into `@Async` / Modulith async listener threads). Binding happens through `com.myschool.shared.tenant.internal.TenantContextHolder`. `TenantContextBindingArchTest` (ArchUnit, which spring-modulith-test already pulls in) fails if any other production class calls it. The test harness binds through test-only `TenantTestSupport`.
- No scope bound means no tenant and no user, which **fails closed**: the Hibernate resolver returns the `NO_TENANT` sentinel (`00000000-0000-0000-0000-000000000000`, never an organization id) so HQL matches nothing; RLS settings are empty so SQL sees nothing and inserts fail `WITH CHECK`.

#### 4.2 Hibernate
- `TenantAwareEntity extends AuditedEntity` (`@MappedSuperclass`): `@TenantId @Column(name = "tenant_id", nullable = false, updatable = false) UUID tenantId`. The app never sets it; Hibernate 7 sets it on persist and forbids manual assignment.
- `AuditedEntity`: `createdAt/createdBy/updatedAt/updatedBy` (Spring Data `@CreatedDate`… with `AuditorAware<UUID>` = `TenantContext.currentUserId()`) and `@Version Long version`.
- `TenantIdentifierResolver implements CurrentTenantIdentifierResolver<UUID>, HibernatePropertiesCustomizer` (registers `hibernate.tenant_identifier_resolver`):
  - `resolveCurrentTenantIdentifier()`: tenant if bound; `ROOT` sentinel (`ffffffff-…`) when `platform`; otherwise `NO_TENANT`.
  - `isRoot(id)`: `ROOT.equals(id)`. Hibernate skips the tenant restriction for root sessions. **[VERIFY]** in `TenantContextRunAsPlatformIT` that root reads return both tenants on Hibernate 7.x. If not, platform reads use native SQL, which RLS still governs.
  - `validateExistingCurrentSessions()`: `false`. Every transaction opens its own session; `open-in-view` is already false.
- Writes to tenant-owned entities under `runAsPlatform` are **not supported** in F-002, because Hibernate would stamp `ROOT`. F-004 needs `OWNER` membership creation, which goes through identity in the target tenant's scope. F-004's design will add `runAsPlatformInTenant(tenantId, reason, action)` if needed.

#### 4.3 Setting `app.*` per transaction: `TenantAwareJpaTransactionManager`
We considered three options:
1. **`JpaTransactionManager` subclass overriding `doBegin` (chosen).** After `super.doBegin(...)`, on the transaction's JDBC connection (`EntityManagerHolder` → `unwrap(Session).doWork`), run one statement:
   `SELECT set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.platform', ?, true)` with `''` / `'on'`.
   - Runs exactly once per *physical* transaction. `REQUIRED` joins keep the outer settings (same scope). `REQUIRES_NEW` gets a new connection and its own `doBegin`.
   - **Reset is guaranteed by PostgreSQL:** `is_local = true` values disappear at COMMIT/ROLLBACK, before Spring returns the connection to Hikari. The pool never holds a tenant value.
   - Covers JPA, Spring Data and `JdbcClient`/`JdbcTemplate` used *inside* the transaction (same connection via `ConnectionHolder`). Works in read-only transactions (`set_config` is not a write).
   - Registered as the `transactionManager` bean, which replaces Boot's `@ConditionalOnMissingBean` one. It applies `TransactionManagerCustomizers`.
2. A `DataSource` / connection-checkout customizer was rejected: it is session-level, so it needs a manual reset on return, and one missed reset leaks a tenant to the next borrower.
3. `TransactionSynchronization` was rejected: it has no "after begin" callback, so it cannot run before the first query.

Rule: tenant data is accessed only inside `@Transactional` (Spring Data repositories already are). SQL outside a transaction runs in auto-commit with no settings and sees nothing (fail closed). `TenantTransactionSettingsIT` proves it.

#### 4.4 `runAsPlatform(String reason, Supplier<T> action)` (+ `Runnable` overload) (AC-5)
1. Current `Authentication` must have `ROLE_PLATFORM_ADMIN`; otherwise it throws `AccessDeniedException` (→ 403 `auth.forbidden`). `reason` must not be blank, max 200 chars, and must not contain PII (convention, review).
2. Logs a structured event **before** the action: `log.atInfo().addKeyValue("event","platform_access").addKeyValue("userId",…).addKeyValue("reason",…).addKeyValue("outcome","started")`, then `outcome=ok|error` after it. The timestamp comes from the log line. No email, name or token. Non-local profiles use Boot structured logging (`logging.structured.format.console: ecs`). It becomes a persistent audit entry in F-005.
3. Saves the previous scope and binds `TenantScope(userId, null, platform=true)`.
4. Runs the action in a `TransactionTemplate` with `PROPAGATION_REQUIRES_NEW`. Because the transaction is new, `doBegin` sets `app.platform='on'`, the new Hibernate session resolves `ROOT`, and the filter is off. The caller's transaction (if any) is suspended and keeps its own tenant settings.
5. `finally` restores the previous scope. The bypass cannot outlive the block: the DB value ends with the inner transaction, and the Hibernate tenant is fixed per session.
6. `PlatformAccessArchTest`: only classes in `com.myschool.platform..` (and tests) may call `runAsPlatform`.

### 5. Security (`identity.internal.security`)

#### 5.1 Resource server (AC-7)
```yaml
spring.security.oauth2.resourceserver.jwt:
  issuer-uri: ${KEYCLOAK_ISSUER_URI}          # http://localhost:8180/realms/myschool
  jwk-set-uri: ${KEYCLOAK_ISSUER_URI}/protocol/openid-connect/certs   # no discovery at startup
  audiences: myschool-api
```
- Validated: signature (JWKS, RS256), `iss`, `aud ∋ myschool-api`, `exp`/`nbf` (60 s clock skew).
- `SecurityFilterChain`: stateless, CSRF off (bearer only), CORS closed, `oauth2ResourceServer(jwt)`, `@EnableMethodSecurity`.
- Missing or invalid token → 401 ProblemDetail `auth.unauthenticated` (custom `AuthenticationEntryPoint` that keeps the `WWW-Authenticate` header).
- `AccessDeniedException` → 403 `auth.forbidden` (`AccessDeniedHandler`).

Path classes (fail closed: anything not listed is tenant-scoped or denied):
| Paths | Auth | Tenant |
|---|---|---|
| `/api/v1/system/**`, `/actuator/health/**`, `/actuator/info` | permitAll | none |
| `/api/v1/me`, `/api/v1/me/**` | authenticated | **optional** (claim used if valid) |
| `/api/v1/platform/**` (F-004) | `hasRole('PLATFORM_ADMIN')` | none; cross-tenant only via `runAsPlatform` |
| all other `/api/v1/**` | authenticated + `@PreAuthorize` | **required** |
| anything else | `denyAll` | |

#### 5.2 Request pipeline
1. `BearerTokenAuthenticationFilter` + `MySchoolJwtAuthenticationConverter`. The converter is pure (no DB). It reads `sub`, `tenant_id` (UUID or absent; malformed is treated as absent) and `realm_access.roles ∋ PLATFORM_ADMIN` → `ROLE_PLATFORM_ADMIN`.
2. `TenantResolutionFilter` (after the bearer filter, before `AuthorizationFilter`):
   1. `userId = UserProvisioner.ensureUser(jwt)`: **JIT upsert** with `INSERT … ON CONFLICT (keycloak_sub) DO UPDATE SET email, display_name, updated_at WHERE (email, display_name) IS DISTINCT FROM …  RETURNING id`. On first insert, `preferred_locale` comes from the token `locale` claim (if `fr`/`ar`). This is concurrency-safe. Results are cached in Caffeine `sub → (userId, claimsHash)` for 5 min, so steady state costs no DB write.
   2. Binds `TenantScope(userId, null, false)` so `app.user_id` is set for the next query.
   3. If the claim has a tenant: `grants = MembershipAuthorities.load(userId, tenantId)` (ACTIVE memberships via the self-read policy, cached, §5.3). If grants are non-empty, it rebinds `TenantScope(userId, tenantId, false)` and replaces the Authentication with authorities `ROLE_<role>` for each distinct role, plus `ROLE_PLATFORM_ADMIN` if present. The principal is `CurrentUser(userId, tenantId, grants, platformAdmin)`, where grants keep `establishmentId` for F-101.
   4. On a tenant-required path, it writes the ProblemDetail and stops. No claim → 403 `tenant.missing`. Claim but no active membership → 403 `tenant.forbidden`. This also applies to `PLATFORM_ADMIN`: there is no implicit bypass.
   5. `finally` → `TenantContextHolder.clear()`.

#### 5.3 Authorities cache (AC-9)
Caffeine (`spring-boot-starter-cache` + `com.github.ben-manes.caffeine`). Key: `(userId, tenantId)`. Value: `Set<Grant(role, establishmentId)>`, empty set included. TTL **60 s**, max 10 000 entries. A revoked membership loses access within 60 s even across instances (no shared cache needed in R0/R1). The `MembershipChanged` listener (introduced with the first membership writer) evicts locally right away. `PLATFORM_ADMIN` is never cached; it comes from the token.

#### 5.4 ProblemDetail (all errors)
`@RestControllerAdvice` (shared) extends `ResponseEntityExceptionHandler`. It returns `application/problem+json` with `type: about:blank`, `title`, `status`, `code`, optional `errors[{field, code}]`. It never returns FR/AR text or stack traces, and never echoes PII in `detail`. Codes introduced: `auth.unauthenticated`, `auth.forbidden`, `tenant.missing`, `tenant.forbidden`, `request.invalid`, `identity.providerUnavailable`, `server.error`.

### 6. Tenant switch (Decision 3): feasible, user attribute + refresh

**Verdict: feasible as decided.** Evidence:
- Keycloak builds every access token, including on the `refresh_token` grant, through `TokenManager` → `createClientAccessToken(session, realm, client, user, userSession, clientSessionCtx)` → `transformAccessToken(...)`. That path runs the client's protocol mappers against the **current** `UserModel`, so a `oidc-usermodel-attribute-mapper` reads the attribute value at refresh time. API reference: https://www.keycloak.org/docs-api/latest/javadocs/org/keycloak/protocol/oidc/TokenManager.html.
- Keycloak's 26.x release notes describe user state changes (disable, credentials, client removal) as reaching applications "at the next token refresh", which is the same mechanism: https://www.keycloak.org/docs/26.7.0/release_notes/ and https://www.keycloak.org/docs/26.8.0/upgrading/.
- Admin API user updates invalidate Keycloak's user cache, so the next refresh sees the new attribute.
- **[VERIFY]** Proven automatically by `KeycloakRealmIT.refresh_afterActiveTenantAttributeChanged_issuesNewTenantClaim` (Testcontainers `quay.io/keycloak/keycloak:26.8.2` with our realm file). If it fails, the fallback is Keycloak Standard Token Exchange (V2, supported since 26.2) from `myschool-web` to itself. That fallback would need a new ADR.

Conditions for it to work (all in the realm file):
- The mapper sits on the `myschool-web` client (dedicated scope), so the refresh token's scope always includes it.
- The attribute `active_tenant_id` is **declared in the user profile** with `permissions.view = ["admin"]`, `permissions.edit = ["admin"]`. Users cannot see or edit it in the account console, and unmanaged attributes stay `DISABLED`. Even a tampered value only yields `tenant.forbidden`, because the backend always checks membership.

Backend adapter `identity.internal.keycloak.KeycloakUserAdminClient` (Spring `RestClient`, no `keycloak-admin-client` dependency, which avoids RESTEasy and Jackson 2):
- Service account: confidential client **`myschool-backend`**, client-credentials only (`serviceAccountsEnabled: true`, standard/direct flows off). Its service-account user has **only** `realm-management` client roles `view-users` + `manage-users` (minimum for GET + PUT user). The token is obtained with `spring-boot-starter-oauth2-client` `client_credentials` registration `keycloak-admin` + `OAuth2ClientHttpRequestInterceptor`. Env: `KEYCLOAK_ADMIN_CLIENT_ID=myschool-backend`, `KEYCLOAK_ADMIN_CLIENT_SECRET`, base URL derived from the issuer.
- `setActiveTenant(sub, tenantId)`: `GET /admin/realms/myschool/users/{sub}` → set `attributes.active_tenant_id = [tenantId]` keeping the other attributes → `PUT` the full representation. Admin PUT replaces the attribute map, so it must read first.
- Timeouts: connect 2 s, read 5 s; no retry (the user can retry). Keycloak 5xx, timeout or 401/403 (misconfigured service account) → `503 identity.providerUnavailable`, logged with user id and status only. 404 (user missing in Keycloak) → also 503 with an error log; it is an inconsistency, not a client error.

Endpoint flows:
- `POST /api/v1/me/active-tenant {organizationId}`: requires an ACTIVE membership of the current user in that organization (self-read policy), otherwise 403 `tenant.forbidden`, and Keycloak is not called. Then it calls the adapter and returns `204`. It is idempotent. No DB write.
- **BFF** Server Action `switchTenant(organizationId)`: POST → `refreshTokenGrant` → decode the new access token. If `tenant_id !== organizationId`, it refreshes once more; if still different, it fails with `tenant.switchFailed` (frontend-only code). Then it saves the session (`activeTenantId`) and `redirect(/{locale})` (AC-23).
- **First login / stale tenant:** `/auth/callback` calls `GET /me`. If `activeTenant` is null and `organizations` is not empty, it switches to the first organization (sorted by `legalNameFr`) and refreshes before setting the cookie. A user with ≥ 2 organizations can change it from the header. A `PLATFORM_ADMIN` without memberships gets a shell with no tenant.

Known limitation (Gate 2): the attribute is **per user, not per session**. If the teacher switches to B on a laptop, the phone session moves to B at its next refresh (≤ 5 min). Mitigation in the BFF: after each refresh, `proxy.ts` compares the new `tenant_id` with `session.activeTenantId`. If they differ, it updates the session and redirects to `/{locale}?tenantChanged=1`, and the home page shows a translated notice. A form loaded for A therefore can never be posted silently under B: Server Actions check `session.activeTenantId` against a hidden `tenantId` rendered with the form (a BFF consistency check only; the backend still uses only the JWT).

### 7. Keycloak realm (`docker/keycloak/myschool-realm.json`, AC-13)
Compose `keycloak` service changes:
- `command: start-dev --import-realm`
- volume `./docker/keycloak:/opt/keycloak/data/import:ro`
- `KC_HOSTNAME: http://localhost:${KEYCLOAK_PORT:-8180}` so the issuer is stable for the backend and Next on the host
- env `MYSCHOOL_WEB_CLIENT_SECRET`, `MYSCHOOL_BACKEND_CLIENT_SECRET`

Realm files use `${ENV}` placeholders (https://www.keycloak.org/server/importExport). The file name must be `<realm>-realm.json`. Import is skipped when the realm already exists: after editing the file, delete the realm or run `docker compose down -v`.

| Setting | Value |
|---|---|
| realm | `myschool`, `internationalizationEnabled: true`, `supportedLocales: [fr, ar]`, `defaultLocale: fr`, login theme `keycloak.v2` (built-in AR messages + RTL **[VERIFY]** completeness in AC-25 run) |
| lifetimes | `accessTokenLifespan: 300`, `ssoSessionIdleTimeout: 28800`, `ssoSessionMaxLifespan: 43200`, `rememberMe: false`, `revokeRefreshToken: false` (concurrent proxy refreshes tolerated, ADR-0008) |
| security | `bruteForceProtected: true`, `sslRequired: external` |
| realm role | `PLATFORM_ADMIN` |
| client `myschool-web` | confidential, `secret: ${MYSCHOOL_WEB_CLIENT_SECRET}`, standard flow only (implicit/direct grants/service account off), `attributes.pkce.code.challenge.method: S256`, `redirectUris: [http://localhost:3000/auth/callback]`, `attributes.post.logout.redirect.uris: http://localhost:3000/`, `webOrigins: []`, default scopes `basic, profile, email, roles, web-origins, acr` |
| mappers on `myschool-web` | (1) `tenant_id`: `oidc-usermodel-attribute-mapper`, `user.attribute=active_tenant_id`, `claim.name=tenant_id`, `jsonType.label=String`, access token + introspection only (not ID token/userinfo); (2) audience: `oidc-audience-mapper`, `included.custom.audience=myschool-api`, access token only |
| client `myschool-api` | resource marker only: all flows off, no secret use (audience target; keeps the admin console readable) |
| client `myschool-backend` | confidential, `secret: ${MYSCHOOL_BACKEND_CLIENT_SECRET}`, service account only; service-account user with `realm-management`: `view-users`, `manage-users` |
| user profile | `components."org.keycloak.userprofile.UserProfileProvider"` → `kc.user.profile.config` with the default attributes (username, email, firstName, lastName) plus `active_tenant_id` (admin view/edit, validator `pattern` UUID), `unmanagedAttributePolicy` unset (disabled) |

Dev users (seed, AC-14) are in **`docker/keycloak/myschool-users-0.json`** (directory import of `<realm>-users-<n>.json` **[VERIFY]**; fallback: a `users` array in the realm file). Fixed `id`s matching `R__local_seed.sql`, `emailVerified: true`, `attributes.locale`, password `Dev-only-2026!` (README, dev-only):
| Username | Realm role | `active_tenant_id` | DB memberships |
|---|---|---|---|
| `admin@myschool.local` | PLATFORM_ADMIN | none | none |
| `owner.a@myschool.local` | | org A | OWNER @ A |
| `secretary.b@myschool.local` | | org B | SECRETARY @ B |
| `teacher@myschool.local` | | org A | TEACHER @ A, TEACHER @ B |

The realm and user files are local-dev artefacts. Production realms are provisioned separately (runbook, later) with no users.

### 8. Frontend (BFF auth + shell)

#### 8.1 Files
```
frontend/
├── src/proxy.ts                        # locale + session refresh (8.3); next to src/app
├── components.json                     # shadcn (rsc, tsx, Tailwind v4, lucide)
├── messages/fr.json, messages/ar.json
├── src/app/
│   ├── [locale]/
│   │   ├── layout.tsx                  # root layout: <html lang dir>, fonts, NextIntlClientProvider, Radix DirectionProvider
│   │   ├── not-found.tsx, error.tsx
│   │   ├── forbidden/page.tsx          # AC-19 403 page (FR/AR)
│   │   └── (app)/
│   │       ├── layout.tsx              # requireSession() + getMe() → AppShell
│   │       ├── page.tsx                # home (AC-22) + SystemInfo footer line
│   │       ├── loading.tsx, error.tsx
│   ├── auth/login/route.ts             # GET
│   ├── auth/callback/route.ts          # GET
│   ├── auth/logout/route.ts            # POST only (Origin check)
│   └── fonts/                          # committed woff2 + OFL.txt (8.5)
│   (src/app/layout.tsx and src/app/page.tsx are removed; "/" is handled by proxy)
├── src/i18n/routing.ts                 # defineRouting({ locales:['fr','ar'], defaultLocale:'fr', localePrefix:'always', localeDetection:false, localeCookie:{ name:'NEXT_LOCALE', maxAge: 31536000 } })
├── src/i18n/request.ts, navigation.ts  # getRequestConfig, createNavigation
├── src/lib/auth/                       # all `server-only`
│   ├── env.ts                          # zod-validated env
│   ├── oidc.ts                         # openid-client: discovery (memoised), buildAuthorizationUrl, authorizationCodeGrant, refreshTokenGrant, buildEndSessionUrl
│   ├── session.ts                      # Session type; seal/unseal with jose EncryptJWT/jwtDecrypt (dir, A256GCM), key list
│   ├── session-store.ts                # SessionStore { get, set, destroy } + CookieSessionStore (chunking)
│   ├── get-session.ts                  # getSession(), requireSession() (redirects to /auth/login?returnTo)
│   ├── return-to.ts                    # safeReturnTo(): relative only, starts with "/", not "//", no "\\", no scheme
│   └── token-claims.ts                 # decodeJwt (no verify) for exp / tenant_id
├── src/lib/api/client.ts               # apiFor(session): openapi-fetch + Authorization middleware; 401 → redirect login; 403 → redirect /{locale}/forbidden
├── src/lib/api/problem.ts
├── src/features/me/data.ts             # getMe() (cache per request via React cache())
├── src/features/shell/                 # AppShell, AppHeader, AppSidebar (+ mobile Sheet), UserMenu, LanguageSwitcher, TenantSwitcher, nav-items.ts (role filter), actions.ts (switchTenant, setPreferredLocale)
├── src/features/system/                # unchanged data/card, rendered in the shell footer
└── e2e/ (8.7)
```

#### 8.2 Session (ADR-0008)
- `Session = { sub, accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt, idToken, activeTenantId | null }`.
- Cookie `__Host-myschool_session`: HttpOnly, Secure, SameSite=Lax, Path=/, `Max-Age` = SSO max (43200 s). It is chunked as `__Host-myschool_session.0..n` when > 3800 bytes; with `idToken` kept for a confirmation-free RP logout it is ≈ 4.5 KB, so 2 chunks.
- Login transaction cookie `__Host-myschool_auth` (state, nonce, PKCE verifier, returnTo, locale): 10 min, the same JWE, deleted in the callback.
- `SESSION_SECRET`: comma-separated base64url 32-byte keys; the first one encrypts and all decrypt (rotation). A tampered or expired JWE counts as no session.
- Browsers treat `http://localhost` as a secure context, so `__Host-`/Secure cookies work in dev and e2e on Chrome/Firefox. Testing over a LAN IP needs HTTPS (Gate 2 note).

#### 8.3 `proxy.ts` order
Matcher: all paths except `_next/static|_next/image|favicon.ico|fonts|auth/|.*\..*`.
1. `/` → redirect to `/${NEXT_LOCALE cookie ∈ {fr,ar} ?? 'fr'}` (AC-20; Accept-Language deliberately ignored).
2. `res = intlMiddleware(request)`; if it is a redirect, return it.
3. Session from the request cookies. If there is none, redirect to `/auth/login?returnTo=<path+search>`.
4. If `accessTokenExpiresAt − now < 60 s`, call `refreshTokenGrant`:
   - Success: new session; set the cookie on `res`. Next merges proxy `Set-Cookie` into the same render's `cookies()` (vercel/next.js#65008, #67924). As a belt-and-braces step, the rewritten cookie is also copied onto the request headers passed downstream.
   - Tenant mismatch: see §6.
   - `invalid_grant`: delete the cookie and redirect to login (AC-17).
   - Network error: if the token is still valid, continue; otherwise redirect to `/{locale}/error?code=auth.providerUnavailable`.
5. Authenticated responses get `Cache-Control: private, no-store` (AC-18 back button; cookie removal also blocks bfcache restore).

Server Actions are POSTs to the page route, so they pass through the same refresh. Each action still calls `requireSession()` (Next docs: never rely on the proxy alone).

#### 8.4 Route handlers
- **`/auth/login`:** sanitise `returnTo`, create PKCE S256/state/nonce, set the auth cookie, redirect to `buildAuthorizationUrl` with `scope=openid profile email`, `ui_locales=<NEXT_LOCALE>`.
- **`/auth/callback`:** check state → `authorizationCodeGrant` (pkceCodeVerifier, expectedState, expectedNonce) → `GET /me` → ensure the active tenant (§6) → set `NEXT_LOCALE` from `me.user.preferredLocale` if the cookie is absent → set the session → 303 to `returnTo ?? /{locale}`.
- **`/auth/logout` (POST, `Origin` must equal `APP_URL`):** destroy the session → 303 to `buildEndSessionUrl({ id_token_hint, post_logout_redirect_uri: APP_URL + '/' })`.
- For an `http://localhost` issuer only, openid-client gets `execute: [allowInsecureRequests]`. Any other `http:` issuer fails at startup.

#### 8.5 Shell, i18n, UI
- shadcn/ui init (Tailwind v4 CSS variables in `globals.css`; deps `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`). Components: `button`, `dropdown-menu`, `sheet`, `avatar`, `separator`. Generated code is reviewed for physical classes (`left-*`, `pl-*`, `ml-*`…) and converted to logical utilities. We use our own simple sidebar, not shadcn `sidebar` (it uses physical `side` handling).
- Header: organization name (`legalNameAr ?? legalNameFr` in `ar`, `legalNameFr` in `fr`), `TenantSwitcher` only if `organizations.length ≥ 2`, `LanguageSwitcher`, `UserMenu` (display name, roles, logout form POST). Sidebar: `nav-items.ts` `{ key, href, roles[] }` filtered by `me.roles` (placeholders only). At < 768 px it collapses into a `Sheet` (`side` = `start` via dir). Home: `t('home.welcome', { name })`, organization and roles (`roles.OWNER` … translated).
- `LanguageSwitcher`: next-intl `router.replace(pathname, { locale })` (sets `NEXT_LOCALE`) plus the Server Action `setPreferredLocale` → `PUT /api/v1/me/preferred-locale` (best effort; failure is ignored).
- Fonts: `next/font/local` with **committed** woff2 files in `src/app/fonts/` (Noto Sans Arabic variable + Inter variable, OFL; license file committed). This is why the build needs no network (`next/font/google` downloads at build time). Variables `--font-sans` / `--font-arabic`; `ar` uses the Arabic stack first.
- Env (server-only; documented in `frontend/.env.example`, dev values in `.env.development`; never `NEXT_PUBLIC_`): `APP_URL`, `BACKEND_URL`, `KEYCLOAK_ISSUER`, `KEYCLOAK_CLIENT_ID=myschool-web`, `KEYCLOAK_CLIENT_SECRET`, `SESSION_SECRET`.
- New deps: `next-intl@4`, `openid-client@6`, `jose@6`, `zod`, shadcn deps above.

#### 8.6 API client
`apiFor(session)` builds a client per request (no module-level singleton with a token). The middleware adds `Authorization: Bearer`. `onResponse`: 401 → `redirect('/auth/login?returnTo=…')`; 403 → `redirect('/{locale}/forbidden')`, except when the caller handles `tenant.forbidden`. `system/info` keeps an unauthenticated client.

#### 8.7 E2E without Keycloak (CI) and full stack (local)
- **Stub (CI, default `playwright.config.ts`):** `e2e/stub/` replaces `stub-backend.mjs` with three files:
  - `server.mjs`;
  - `oidc.mjs`: a minimal OIDC provider at `/realms/myschool/...` with discovery, an `auth` page listing the seed users as buttons, `token` (code + refresh, RS256 via `jose`, configurable access-token TTL), `certs` and `logout` (redirect to `post_logout_redirect_uri`);
  - `api.mjs`: `/api/v1/me`, `/me/active-tenant`, `/me/preferred-locale`, `/system/info`. It derives user and tenant from the bearer and keeps per-user `active_tenant_id` in memory, so switching works through a real refresh.
  
  Test-control routes: `POST /__stub/revoke-refresh`, `POST /__stub/reset`. Next runs with `KEYCLOAK_ISSUER=http://localhost:4010/realms/myschool`. This keeps the login → callback → refresh → switch → logout code paths covered in CI.
- **Full stack (local, AC-25):** `playwright.fullstack.config.ts` (`npm run e2e:fullstack`), `testDir: e2e/fullstack`, baseURL `http://localhost:3000`. Prerequisites: `docker compose up`, backend `local` profile, `npm run dev` or `build && start` on 3000. The default config sets `testIgnore: 'fullstack/**'`.

### 9. Tests per AC
Backend: `*Test` = Surefire unit/MockMvc slice, `*IT` = Failsafe with Testcontainers. **JWT strategy:** ITs use real signed JWTs from `TestJwtIssuer` (test RSA key; a test `JwtDecoder` bean with the same issuer/audience validators as prod), so the converter, filter and 401 paths run for real. One `KeycloakRealmIT` (dasniko `testcontainers-keycloak`, image 26.8.2, realm files via `testResources` from `../docker/keycloak`) proves the realm and Decision 3. It runs in `mvn verify`/CI (≈ 30 s).

Harness (AC-6): `@TenantIsolationTest` = `@SpringBootTest` + `@AutoConfigureMockMvc` + `@Import({TestcontainersConfiguration, TenantTestConfiguration})`. `TenantFixture` creates orgs A/B, users `ownerA`, `ownerB`, `secretaryB`, `teacherAB`, `platformAdmin` (owner connection + `app.platform`, truncated per class). Helpers: `fixture.bearer(user, tenant)`, `fixture.asTenant(A, () -> repo...)` (transaction + bound scope), `fixture.asPlatformAdmin(...)`. The test-only `TenantProbeController` (`GET /api/v1/test/tenant-probe`, `@PreAuthorize("hasRole('OWNER')")`, returns `SELECT tenant_id FROM membership` natively) gives every AC an HTTP target.

| AC | Tests |
|---|---|
| 1 | `TenantAwareEntityTest` (mapping has `@TenantId`); `MembershipRepositoryIT.save_inTenantA_stampsTenantA`; `TenantOwnedEntityArchTest` (every `@Entity` mapped to a table with `tenant_id` extends `TenantAwareEntity`) |
| 2 | `TenantResolutionIT`: `probe_noTenantClaim_403TenantMissing`, `probe_tenantWithoutMembership_403TenantForbidden`, `probe_revokedMembership_403TenantForbidden`, `me_noTenantClaim_200` |
| 3 | `DatabaseRolesIT` (app user ≠ table owner, `rolsuper=false`, `rolbypassrls=false`, no read on `flyway_schema_history`); `RlsCoverageIT` (every table with `tenant_id`: `relrowsecurity` and `relforcerowsecurity` true, policy `tenant_isolation` exists); `TenantTransactionSettingsIT` (Hikari pool size 1: setting visible inside tx, empty after commit/rollback, `REQUIRES_NEW` isolation, outside tx sees 0 rows) |
| 4 | `MembershipRlsIT`: native `SELECT * FROM membership` as A returns only A; no scope returns 0 rows; inserting a B row while in A fails `WITH CHECK`; self-read policy shows own rows only and is read-only |
| 5 | `TenantContextRunAsPlatformIT` (no role → `AccessDeniedException`; with role sees A+B; next tx back to tenant-only; log captured with `OutputCaptureExtension` has `platform_access`, userId, reason and no email); `PlatformAccessArchTest`; `TenantContextBindingArchTest` |
| 6 | the harness itself, used by all ITs above; `TenantFixtureIT` sanity |
| 7 | `JwtValidationIT`: missing / bad signature / wrong `iss` / wrong `aud` / expired → 401 `auth.unauthenticated`; `system/info` still public |
| 8 | `UserProvisioningIT` (first call inserts, changed claims update, 10 concurrent first calls → 1 row); `MembershipConstraintsIT` (NULLS NOT DISTINCT, OWNER + establishment rejected) |
| 9 | `AuthoritiesIT` (OWNER probe 200, SECRETARY 403 `auth.forbidden`, `PLATFORM_ADMIN` from realm role); `MembershipAuthoritiesCacheTest` (key, TTL, empty-set caching) |
| 10 | `MeControllerIT` (owner A: org A + roles; teacher: 2 orgs; stale claim → `activeTenant` null; contract shape) |
| 11 | `ActiveTenantControllerIT` (member → 204 and adapter called; non-member → 403 `tenant.forbidden` with no call; adapter failure → 503 `identity.providerUnavailable`; invalid body → 400); `KeycloakUserAdminClientTest` (`MockRestServiceServer`: GET then PUT keeps other attributes); `KeycloakRealmIT.refresh_afterActiveTenantAttributeChanged_issuesNewTenantClaim`; `PreferredLocaleControllerIT` |
| 12 | `ApplicationIT` (`ddl-auto: validate` passes); `OrganizationApiIT.findSummaries` |
| 13 | `KeycloakRealmIT` (import OK; owner A token has `tenant_id`, `aud ∋ myschool-api`, `exp−iat = 300`; `myschool-backend` cannot call e.g. `GET /admin/realms/myschool/clients`) |
| 14 | `LocalSeedIT` (Flyway with seed location → 2 orgs, 4 memberships, ids match the realm users file); `FlywayLocationsTest` |
| 15 | Vitest `return-to.test.ts`, `auth/login/route.test.ts`; Playwright stub `auth.spec.ts` (deep link → login → back to deep link) |
| 16 | Vitest `session.test.ts` (seal/unseal, rotation, tamper), `session-store.test.ts` (cookie attributes, chunking); Playwright `auth.spec.ts` asserts HTML/JS has no token and `localStorage`/`sessionStorage` are empty |
| 17 | Vitest `proxy.test.ts` (no session → redirect; expiring → refresh + Set-Cookie; `invalid_grant` → cookie deleted + login; tenant mismatch → redirect with notice); Playwright stub with 10 s access tokens and `/__stub/revoke-refresh` |
| 18 | Vitest `auth/logout/route.test.ts` (Origin check, end-session URL); Playwright `auth.spec.ts` (logout → login; `goBack()` shows no protected content) |
| 19 | Vitest `lib/api/client.test.ts` (bearer header, 401/403 handling); Playwright `errors.spec.ts` (stub 403 → forbidden page FR/AR) |
| 20 | Vitest `proxy.test.ts` (`/` → cookie locale / `fr`); Playwright `shell.spec.ts` (`/ar` → `dir=rtl`, Arabic font family applied) |
| 21 | Vitest `TenantSwitcher.test.tsx` (hidden < 2 orgs), `nav-items.test.ts` (role filter), `AppHeader.test.tsx` in fr and ar; Playwright `shell.spec.ts` at 375 px (sidebar collapsed, sheet opens) |
| 22 | Vitest `HomeContent.test.tsx`; `features/me/data.test.ts` |
| 23 | Vitest `features/shell/actions.test.ts` (zod, API call, refresh, claim check, retry, error); Playwright `tenant-switch.spec.ts` (teacher A → B) |
| 24 | Vitest `messages-parity.test.ts`, `no-physical-css.test.ts` (regex over `src/**/*.{tsx,ts,css}` for `\b-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)-`) |
| 25 | `e2e/fullstack/fullstack.spec.ts` (owner A login → org A; AR → RTL; logout → login page; teacher → switch → org B), local only |

### 10. Contract summary
`GET /api/v1/me`, `POST /api/v1/me/active-tenant`, `PUT /api/v1/me/preferred-locale` (new, see Gate 2). Shared `ProblemDetail`, `bearerAuth` as the default security, `system/info` stays `security: []`. `x-roles: [AUTHENTICATED]` is a new pseudo-role meaning "any valid token, no membership required". Not breaking: only additions; `system/info` is unchanged.

### Gate 2 decisions (2026-12-14)
1. Active tenant **per user** (Keycloak attribute + refresh) accepted, with the `proxy.ts` mismatch detection and form `tenantId` check of §6. No token exchange.
2. `PUT /api/v1/me/preferred-locale` approved.
3. Dev reset accepted: one `docker compose down -v` after this feature; README documents it.
4. Production refresh-token rotation deferred to the deployment feature (`revokeRefreshToken: false` for now).

### 11. Risks and open points (Gate 2)
1. **Active tenant is per user, not per session** (§6). Mitigated by mismatch detection in `proxy.ts`. Accept, or ask for token exchange (more Keycloak config, new ADR)?
2. **New endpoint `PUT /api/v1/me/preferred-locale`.** Not in the spec's API table; needed to honour Decision 2 (`app_user.preferred_locale`). Approve, or drop and only seed it from the token `locale` claim?
3. **Dev environment break:** DB role split requires `docker compose down -v` once, and `POSTGRES_USER` becomes the bootstrap superuser `postgres`.
4. **ADR-0002 policy amended** (ADR-0009): `NULLIF(...)` wrapper, and a second read-only policy `membership_self_read`. The self-read policy is the only cross-tenant read without `runAsPlatform`, limited to the caller's own membership rows.
5. **Platform writes into a tenant** (F-004 invitations) are not supported by `runAsPlatform` (Hibernate stamps `@TenantId`). F-004's design must route them through `identity` in the target tenant scope. Also, `platform` must not depend on `identity`.
6. **[VERIFY] items:** Hibernate `isRoot` behaviour, Keycloak users-file directory import, Keycloak AR login-theme completeness, Hibernate UUIDv7 generator name. Each has a named test or fallback.
7. **Cookie size:** keeping `idToken` (needed for logout without a Keycloak confirmation page) means 2 cookie chunks.
8. **Secure cookies over plain HTTP** only work on `localhost`. Testing from a phone on the LAN needs a local HTTPS proxy.
9. **Production refresh-token rotation:** `revokeRefreshToken` is off (simplest with concurrent proxy refreshes). Decide for prod with F-0xx deployment: rotation + `refreshTokenMaxReuse: 1`?
