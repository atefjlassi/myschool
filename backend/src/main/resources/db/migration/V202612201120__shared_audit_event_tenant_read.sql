-- F-102 design 3.5 / ADR-0010 amendment 2026-12-20 (module shared): tenant read of the audit log, for the
-- per-record Historique only (AuditQuery.forTarget, ArchUnit-restricted). Still ids and codes only.

-- The aggregate an event belongs to when its target is a part of it (guardian -> FAMILY), so a family's
-- history still finds the events of a removed guardian. Nullable, no default: no rewrite, no row trigger.
ALTER TABLE audit_event
    ADD COLUMN context_type VARCHAR(40)
        CONSTRAINT ck_audit_event_context_type CHECK (context_type ~ '^[A-Z][A-Z_]*$'),
    ADD COLUMN context_id   UUID,
    ADD CONSTRAINT ck_audit_event_context CHECK ((context_type IS NULL) = (context_id IS NULL));

-- Permissive, ORed with the platform-only tenant_isolation SELECT policy: a tenant reads its own events,
-- never platform-scope ones (support access, platform.access).
CREATE POLICY audit_tenant_read ON audit_event FOR SELECT
    USING (NOT platform_scope
           AND tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Historique: newest first per target / per context
CREATE INDEX ix_audit_event_tenant_target ON audit_event (tenant_id, target_id, occurred_at DESC, id DESC);
CREATE INDEX ix_audit_event_tenant_context ON audit_event (tenant_id, context_id, occurred_at DESC, id DESC)
    WHERE context_id IS NOT NULL;
