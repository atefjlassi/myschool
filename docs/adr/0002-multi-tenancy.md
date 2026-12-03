# ADR-0002 — Multi-tenancy: shared schema, tenant discriminator

**Status:** accepted · 2026-12-03

## Context
Many small private schools (hundreds to a few thousand students each). Need cheap onboarding and strong isolation.

## Decision
- Tenant = **Organization** (the paying owner). An organization has 1..n **Establishments**.
- Shared PostgreSQL database and schema. Every tenant-owned table has `tenant_id UUID NOT NULL`, indexed (usually as first column of composite indexes).
- Hibernate `@TenantId` on `TenantAwareEntity`; a `CurrentTenantIdentifierResolver` reads the tenant from the JWT claim `tenant_id`.
- Most business tables also carry `establishment_id`; access to an establishment is checked from the user's role assignments.
- Native queries and reporting queries must filter `tenant_id` explicitly — reviewer checks this.
- Defense in depth (R1+): PostgreSQL Row-Level Security policies using `current_setting('app.tenant_id')`.
- Platform admin endpoints live in the `platform` module and are the only cross-tenant code paths.

## Alternatives rejected
- Schema-per-tenant: migration fan-out, connection pool complexity — overkill for the target size.
- DB-per-tenant: ops cost.

## Consequences
Every new table/endpoint needs a tenant-isolation test (A cannot see B).
