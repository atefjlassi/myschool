-- F-107 (module identity): staff invitations for one school, their sender, and the history of accesses (ADR-0028).
-- PII: none in the new columns and table (ids and codes only).

-- ADR-0014: the school of an invitation exists in the same organization. NULL = all schools, not checked.
ALTER TABLE invitation
    ADD CONSTRAINT uq_invitation_tenant_id UNIQUE (tenant_id, id),
    ADD CONSTRAINT fk_invitation_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    -- Last person who sent it: checked again when it is accepted (AC-19), cancelled when they leave (AC-25).
    -- No foreign key, like created_by.
    ADD COLUMN sent_by UUID;

-- FORCE RLS also applies to the owner: bypass for this update only.
SELECT set_config('app.platform', 'on', true);
UPDATE invitation SET sent_by = created_by;
SELECT set_config('app.platform', '', true);

CREATE INDEX ix_invitation_tenant_sender ON invitation (tenant_id, sent_by) WHERE status = 'PENDING';

-- Insert only: what people read in "Historique". Written with JdbcClient, so no created_by / updated_* / version
-- (documented exception, like audit_event): who = actor_user_id, when = occurred_at.
CREATE TABLE staff_access_event (
    id                        UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id                 UUID        NOT NULL
        CONSTRAINT fk_staff_access_event_tenant REFERENCES organization (id),
    occurred_at               TIMESTAMPTZ NOT NULL,
    actor_user_id             UUID        NOT NULL,
    action                    VARCHAR(30) NOT NULL
        CONSTRAINT ck_staff_access_event_action
            CHECK (action IN ('INVITED', 'INVITATION_RESENT', 'INVITATION_CANCELLED', 'INVITATION_ACCEPTED',
                              'ACCESS_ADDED', 'ACCESS_CHANGED', 'ACCESS_STOPPED')),
    role                      VARCHAR(20) NOT NULL
        CONSTRAINT ck_staff_access_event_role
            CHECK (role IN ('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER')),
    -- NULL = all schools
    establishment_id          UUID,
    previous_role             VARCHAR(20)
        CONSTRAINT ck_staff_access_event_previous_role
            CHECK (previous_role IN ('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER')),
    previous_establishment_id UUID,
    user_id                   UUID        CONSTRAINT fk_staff_access_event_user REFERENCES app_user (id),
    invitation_id             UUID,
    CONSTRAINT fk_staff_access_event_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    CONSTRAINT fk_staff_access_event_previous_establishment
        FOREIGN KEY (tenant_id, previous_establishment_id) REFERENCES establishment (tenant_id, id),
    CONSTRAINT fk_staff_access_event_invitation
        FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitation (tenant_id, id),
    CONSTRAINT ck_staff_access_event_subject CHECK (user_id IS NOT NULL OR invitation_id IS NOT NULL),
    CONSTRAINT ck_staff_access_event_previous
        CHECK ((action = 'ACCESS_CHANGED') = (previous_role IS NOT NULL)
               AND (previous_role IS NOT NULL OR previous_establishment_id IS NULL))
);

CREATE INDEX ix_staff_access_event_user ON staff_access_event (tenant_id, user_id, occurred_at DESC);
CREATE INDEX ix_staff_access_event_invitation ON staff_access_event (tenant_id, invitation_id);
-- the limit of e-mails per hour
CREATE INDEX ix_staff_access_event_time ON staff_access_event (tenant_id, occurred_at);

REVOKE UPDATE, DELETE, TRUNCATE ON staff_access_event FROM ${app_role};

-- RLS (ADR-0009)
ALTER TABLE staff_access_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_access_event FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON staff_access_event
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
