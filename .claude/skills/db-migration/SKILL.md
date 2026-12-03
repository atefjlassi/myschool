---
name: db-migration
description: Create a Flyway migration for the MySchool PostgreSQL schema following naming, tenancy, money and index conventions. Use for any database schema or reference-data change.
argument-hint: <snake_description>
---

# Migration: $ARGUMENTS

Location: `backend/src/main/resources/db/migration/`
Name: `V<yyyyMMddHHmm>__<snake_description>.sql` (timestamp avoids collisions between two developers).

## Rules
- **Never edit a migration that is committed** (a hook blocks it). Write a new one.
- Tenant-owned table: `tenant_id UUID NOT NULL`, usually `establishment_id UUID NOT NULL`, audit columns (`created_at`, `created_by`, `updated_at`, `updated_by`), `version BIGINT NOT NULL DEFAULT 0`.
- Composite indexes start with `tenant_id`. Unique constraints include `tenant_id` (e.g. `UNIQUE (tenant_id, establishment_id, code)`).
- Money `NUMERIC(12,3)`, marks `NUMERIC(5,2)` with `CHECK (mark BETWEEN 0 AND 20)`.
- Enums as `VARCHAR` + `CHECK`, not PG enums (easier to evolve).
- Bilingual: `name_fr VARCHAR NOT NULL`, `name_ar VARCHAR`.
- Timestamps `TIMESTAMPTZ`; dates `DATE`.
- Destructive changes (drop/rename column) use expand → migrate → contract over two releases. Flag them to the user.
- Reference data shared by all tenants (e.g. default Tunisian levels/sections) goes in tables without `tenant_id`, seeded by migration; tenants copy/customize.

Verify with `mvn -f backend/pom.xml verify` (Testcontainers runs migrations from scratch).
