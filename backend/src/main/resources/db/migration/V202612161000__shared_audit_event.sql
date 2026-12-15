-- F-004 AC-17..AC-21 / ADR-0010: append-only audit log (module shared).
-- Ids and codes only, never personal data: no emails, names, phones, tokens, no free-form payload.
-- No updated_* / version columns: rows are immutable (documented exception to the audit-column rule).
CREATE TABLE audit_event (
    id             UUID         PRIMARY KEY,
    occurred_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    actor_type     VARCHAR(10)  NOT NULL
        CONSTRAINT ck_audit_event_actor_type CHECK (actor_type IN ('USER', 'SYSTEM', 'ANONYMOUS')),
    -- app_user.id; no FK on purpose (the audit trail outlives users)
    actor_user_id  UUID,
    platform_scope BOOLEAN      NOT NULL,
    -- organization concerned; no FK on purpose
    tenant_id      UUID,
    action         VARCHAR(64)  NOT NULL
        CONSTRAINT ck_audit_event_action CHECK (action ~ '^[a-z][a-zA-Z]*(\.[a-z][a-zA-Z]*)+$'),
    target_type    VARCHAR(40)
        CONSTRAINT ck_audit_event_target_type CHECK (target_type ~ '^[A-Z][A-Z_]*$'),
    target_id      UUID,
    outcome        VARCHAR(10)  NOT NULL
        CONSTRAINT ck_audit_event_outcome CHECK (outcome IN ('ok', 'denied', 'error', 'started')),
    reason         VARCHAR(200),
    error_code     VARCHAR(64),
    request_id     VARCHAR(64),
    CONSTRAINT ck_audit_event_actor CHECK ((actor_type = 'USER') = (actor_user_id IS NOT NULL))
);

-- AC-21 filters, newest first
CREATE INDEX ix_audit_event_occurred ON audit_event (occurred_at DESC, id DESC);
CREATE INDEX ix_audit_event_tenant_occurred ON audit_event (tenant_id, occurred_at DESC);
CREATE INDEX ix_audit_event_action_occurred ON audit_event (action, occurred_at DESC);
CREATE INDEX ix_audit_event_target ON audit_event (target_type, target_id);

-- AC-18 append-only: the default privileges (V202612141000) granted UPDATE/DELETE to the app role.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_event FROM ${app_role};

-- ... and a trigger for every role, including the owner (a retention job, F-005, disables it explicitly).
CREATE FUNCTION audit_event_immutable() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    RAISE EXCEPTION 'audit_event is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE TRIGGER audit_event_no_update_delete
    BEFORE UPDATE OR DELETE ON audit_event
    FOR EACH ROW EXECUTE FUNCTION audit_event_immutable();

-- RLS (ADR-0010 section 2): reads only under platform scope in F-004 (F-005 adds a tenant read policy);
-- appends from any scope (denied/error events are written outside the target tenant's scope).
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON audit_event FOR SELECT
    USING (current_setting('app.platform', true) = 'on');

CREATE POLICY audit_append ON audit_event FOR INSERT
    WITH CHECK (true);
