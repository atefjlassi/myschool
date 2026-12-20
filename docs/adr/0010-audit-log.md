# ADR-0010 — Append-only audit log in the shared kernel

**Status:** accepted · 2026-12-15 · F-004 (AC-17…AC-21); replaces the F-002 log-only `platform_access` event (ADR-0002 "writes an audit entry", F-002 §4.4); design detail in `docs/features/F-004-platform-console.md` §2.4 and §3

## Context
ADR-0002 promised that every cross-tenant access writes an audit entry; F-002 only logged it. F-004 adds platform actions (organizations, invitations, status changes) that must be traceable, and minors' data law (INPDP) will require tenant-facing access audit in F-005. We need a persistent, tamper-resistant trail now, without personal data, and without a second infrastructure component.

## Decision

### 1. One table, append-only
- `audit_event` in PostgreSQL: `occurred_at`, actor (`actor_type` USER|SYSTEM|ANONYMOUS + `actor_user_id`), `platform_scope`, `tenant_id` (nullable), `action` code, `target_type` + `target_id`, `outcome` (`ok|denied|error|started`), `reason`, `error_code`, `request_id`.
- **No personal data and no free-form payload**: ids and codes only. Readers resolve names at display time.
- Immutable: the app role gets `INSERT` + `SELECT` only (`REVOKE UPDATE, DELETE, TRUNCATE`), and a `BEFORE UPDATE OR DELETE` trigger raises for every role, including the owner. Retention (F-005) will disable the trigger explicitly in a migration.
- Rows have no `updated_*`/`version` columns (exception to the audit-column rule).

### 2. RLS
- Enabled and forced (the table has `tenant_id`; tenant users must not read platform events, even through a forgotten filter).
- `tenant_isolation` = **SELECT only under `app.platform = 'on'`** in F-004. F-005 adds a tenant read policy (own tenant, `NOT platform_scope`).
- `audit_append` = `INSERT WITH CHECK (true)`: `denied`/`error` events are written outside the target tenant's scope (e.g. a rejected invitation acceptance). Integrity of `tenant_id` on audit rows is therefore guaranteed by the single writer (`AuditLog`), not by RLS. Inserts never use `RETURNING` (would need SELECT visibility).

### 3. Writer in `shared`, not a separate module
- `com.myschool.shared.audit.AuditLog`: `record` (propagation `MANDATORY`: same transaction as the business change — committed or rolled back with it), `recordIndependently` (`REQUIRES_NEW`: survives the rollback; used for `denied`/`error` and `platform.access`), `guard` (runs an action, writes the failure event after the rollback, rethrows).
- Rationale: `TenantContext` (shared) must write `platform.access`; an `audit` module would create a `shared → audit → shared` cycle. Action codes are owned by the modules that emit them.
- `TenantContext.runAsPlatform*` writes `platform.access` `started` (before the action, committed), then `ok`/`error`, or `denied`. The structured log line is kept.

### 4. Correlation
A `RequestIdFilter` puts a request id (validated incoming `X-Request-Id` or a UUID) in the MDC; every audit row carries it.

## Alternatives rejected
- **Log-only (status quo):** not queryable from the console, retention depends on log infrastructure, easy to lose.
- **Hibernate Envers / entity listeners:** records data changes (with PII), not intent/outcome; cannot record denials.
- **Separate audit database or event store:** extra infrastructure for a solo team; loses same-transaction guarantees.
- **JSON `details` column:** convenient but invites personal data; typed columns are added when needed.

## Consequences
+ Every platform action and cross-tenant access is provable, including failed and denied attempts.
+ Same-transaction writes: no "action without audit" or "audit without action" for successful operations.
− Three extra short transactions per `runAsPlatform` call (`started`, `ok`/`error`, failure events).
− `audit_event` cannot be cleaned by the application; retention needs a migration-level job (F-005).
− A failing independent audit insert is logged at ERROR but does not block the user (availability over completeness for failure events).

## Amendment 2026-12-20 (F-102 Gate 2): tenant read of the audit log
- New RLS policy `audit_tenant_read`: a tenant reads its own events only (`tenant_id` = current tenant and `NOT platform_scope`); platform events stay invisible to tenants.
- New nullable typed columns `context_type` / `context_id` (the aggregate the target belongs to, e.g. a guardian's family), still ids only, never PII.
- The only tenant-scope reader is `AuditQuery.forTarget`, which requires a target or context and binds the tenant explicitly; ArchUnit enforces it. It serves the per-record "Historique" (OWNER: all; DIRECTOR: own establishments).
