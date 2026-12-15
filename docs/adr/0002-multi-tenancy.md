# ADR-0002 — Multi-tenancy: shared schema, tenant discriminator

**Status:** accepted · 2026-12-03 · amended 2026-12-13 (tenant resolution, platform bypass, RLS moved to F-002) · RLS implementation (DB roles, per-transaction settings, `NULLIF` policy, membership self-read) in **ADR-0009**

## Context
Many small private schools (hundreds to a few thousand students each). Need cheap onboarding and strong isolation.

## Decision
- Tenant = **Organization** (the paying owner). An organization has 1..n **Establishments**.
- Shared PostgreSQL database and schema. Every tenant-owned table has `tenant_id UUID NOT NULL`, indexed (usually as first column of composite indexes).
- Hibernate `@TenantId` on `TenantAwareEntity`; a `CurrentTenantIdentifierResolver` reads the tenant from the **JWT claim `tenant_id` only** — never from a header, query parameter, path or request body.
- A request to a tenant endpoint without a valid `tenant_id` claim, or with a tenant the user has no membership in, is rejected with `403` (`tenant.missing` / `tenant.forbidden`).
- Most business tables also carry `establishment_id`; access to an establishment is checked from the user's role assignments.
- Native queries and reporting queries must filter `tenant_id` explicitly — reviewer checks this.
- **Defense in depth from F-002**: PostgreSQL Row-Level Security on every tenant-owned table, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policy `tenant_id = current_setting('app.tenant_id', true)::uuid OR current_setting('app.platform', true) = 'on'`. The backend sets `app.tenant_id` with `set_config(..., true)` (transaction-local) at the start of each transaction, so a missed Hibernate filter or a raw SQL query still cannot read another tenant. The application connects as a role that does **not** own the tables.
- **Cross-tenant access is explicit**: platform-admin code (only in the `platform` module, `PLATFORM_ADMIN` role, `/api/v1/platform/**`) runs inside `TenantContext.runAsPlatform(reason, () -> ...)`, which sets `app.platform = 'on'` (the only RLS bypass), disables the Hibernate tenant filter for that block, and writes an audit entry with the reason. No implicit bypass anywhere else.

## Alternatives rejected
- Schema-per-tenant: migration fan-out, connection pool complexity — overkill for the target size.
- DB-per-tenant: ops cost.

## Consequences
Every new table/endpoint needs a tenant-isolation test (A cannot see B), and every new tenant-owned table needs its RLS policy in the same migration — the reviewer checks both. A shared test harness (two tenants, helpers to act as each) is built in F-002.
