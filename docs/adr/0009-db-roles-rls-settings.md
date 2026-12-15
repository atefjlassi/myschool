# ADR-0009 — Database roles and per-transaction tenant settings for RLS

**Status:** accepted · 2026-12-14 · implements and refines ADR-0002 (RLS from F-002); design detail in `docs/features/F-002-tenancy-auth-shell.md` §2–§4

## Context
ADR-0002 makes PostgreSQL Row-Level Security the second line of tenant isolation. RLS is only real if (1) the application cannot bypass it, (2) the tenant value reaches every query on the right connection, and (3) a pooled connection can never carry one tenant's value into another tenant's request.

## Decision

### 1. Three database roles
| Role | Used by | Rights |
|---|---|---|
| `postgres` (superuser) | container bootstrap / init scripts only | everything; never used by Flyway or the app |
| `myschool_owner` | Flyway | owns the database, schema `public` and every table; `NOSUPERUSER NOBYPASSRLS` |
| `myschool_app` | runtime `DataSource` | `CONNECT`, `USAGE` on `public`, DML via default privileges; owns nothing; `NOSUPERUSER NOBYPASSRLS` |

- Roles are created per environment (Compose init script, Testcontainers copies the same script, prod runbook), **not** by Flyway.
- The first F-002 migration sets `ALTER DEFAULT PRIVILEGES` so every table later created by the owner is granted to the app role; `flyway_schema_history` is not granted.
- Tests must connect as `myschool_app` (Testcontainers' default superuser would bypass RLS and make isolation tests meaningless).

### 2. Settings per physical transaction
- A `JpaTransactionManager` subclass runs, right after `doBegin`, on the transaction's connection:
  `SELECT set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.platform', ?, true)`.
- `is_local = true` → PostgreSQL resets the values at COMMIT/ROLLBACK, before the connection returns to the pool. No manual reset, no leak.
- Covers JPA, Spring Data and JDBC inside the transaction. SQL outside a transaction sees no settings and therefore **no rows** (fail closed).
- Rejected: connection-checkout customizer (session-level, needs reset on return — one miss leaks a tenant); `TransactionSynchronization` (no hook before the first query).

### 3. Policy shape (amends the ADR-0002 policy text)
```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON <t>
  USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on')
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on');
```
- `NULLIF` is required: after a transaction-local setting ends, the custom setting reads `''`, and `''::uuid` would raise an error instead of matching nothing.
- `WITH CHECK` blocks inserting/updating rows into another tenant.
- Every tenant-owned table uses the policy name `tenant_isolation`; `RlsCoverageIT` checks every table with a `tenant_id` column has RLS enabled + forced and this policy.

### 4. One extra policy: own memberships, read-only
```sql
CREATE POLICY membership_self_read ON membership FOR SELECT
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
```
Lets a user list their own memberships across organizations (`/me`, tenant switch, authorities) without `runAsPlatform`. Read-only, limited to the caller's own rows. It is the only cross-tenant read outside `runAsPlatform`, and it exists on `membership` only.

**Note (F-002 review):** PostgreSQL ORs permissive policies, so this policy is active *also inside a tenant scope*: in tenant A, a native `SELECT … FROM membership` returns tenant A's rows **plus the caller's own rows in other tenants**. Therefore native/JdbcClient queries on `membership` must always filter `tenant_id` (rule in `backend/CLAUDE.md`; pinned by an IT). If this ever needs tightening, a new migration can restrict the policy to "no tenant bound" (`AND NULLIF(current_setting('app.tenant_id', true), '') IS NULL`), with the cross-tenant reads running without a tenant scope.

### 5. Keycloak service account (risk accepted for R0)
The backend's `myschool-backend` service account needs `realm-management` `view-users` + `manage-users` to set the `active_tenant_id` attribute (ADR-0003 tenant switch). Without Keycloak fine-grained admin permissions (FGAP), `manage-users` also allows resetting passwords and assigning non-admin realm roles — including `PLATFORM_ADMIN` — to any user. **A leaked backend client secret is therefore an escalation to platform admin.** Accepted for local dev and R0; the deployment feature must either restrict the account with FGAP v2 (user-attribute management only) or move the active-tenant attribute behind a narrower mechanism, and keep the secret in a secret store with rotation.

## Consequences
+ A forgotten Hibernate filter, a native query or a raw JDBC call cannot read or write another tenant's rows.
+ Pool safety comes from PostgreSQL semantics, not from application cleanup code.
− Existing dev databases must be recreated once (`docker compose down -v`); `POSTGRES_USER` becomes the bootstrap superuser.
− Tenant data must be accessed inside `@Transactional` (Spring Data repositories already are).
− Debugging in `psql` as `myschool_app` shows no rows until `app.tenant_id` is set (or use the owner role with `app.platform = 'on'`).
