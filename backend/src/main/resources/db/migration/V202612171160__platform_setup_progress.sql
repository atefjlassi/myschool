-- F-101 design 3.7 (module platform): completed setup wizard steps (AC-1). Rows only record completion.
CREATE TABLE setup_progress (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL CONSTRAINT fk_setup_progress_tenant REFERENCES organization (id),
    -- NULL for organization steps
    establishment_id UUID,
    step             VARCHAR(20) NOT NULL
        CONSTRAINT ck_setup_progress_step
            CHECK (step IN ('ORGANIZATION', 'ESTABLISHMENTS', 'ACADEMIC_YEAR', 'LEVELS', 'CLASSES', 'SERVICES', 'DONE')),
    completed_at     TIMESTAMPTZ NOT NULL,
    -- app_user.id; no FK (like audit_event)
    completed_by     UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_setup_progress_scope
        CHECK ((step IN ('ORGANIZATION', 'ESTABLISHMENTS', 'DONE')) = (establishment_id IS NULL)),
    CONSTRAINT uq_setup_progress_step UNIQUE NULLS NOT DISTINCT (tenant_id, establishment_id, step),
    CONSTRAINT fk_setup_progress_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE setup_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE setup_progress FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON setup_progress
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
