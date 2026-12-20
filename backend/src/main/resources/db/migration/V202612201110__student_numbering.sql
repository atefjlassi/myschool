-- F-102 design 3.4 (module student): matricule settings and the registry of every matricule ever used.

-- One row per organization, created lazily (INSERT ... ON CONFLICT DO NOTHING) and locked FOR UPDATE by
-- each automatic numbering (design 5). Surrogate id: the design's "@Id = @TenantId column" variant is not
-- used (TenantAwareEntity owns both the @Id and the only @TenantId, enforced by TenantOwnedEntityArchTest).
CREATE TABLE student_numbering (
    id          UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id   UUID        NOT NULL CONSTRAINT fk_student_numbering_tenant REFERENCES organization (id),
    prefix      VARCHAR(6)  NOT NULL DEFAULT ''
        CONSTRAINT ck_student_numbering_prefix CHECK (prefix ~ '^[A-Z0-9-]{0,6}$'),
    -- minimum number of digits (Gate 1b: a larger number is not truncated)
    width       SMALLINT    NOT NULL DEFAULT 5 CONSTRAINT ck_student_numbering_width CHECK (width BETWEEN 4 AND 8),
    next_number BIGINT      NOT NULL DEFAULT 1 CONSTRAINT ck_student_numbering_next CHECK (next_number >= 1),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  UUID,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  UUID,
    version     BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT uq_student_numbering_tenant UNIQUE (tenant_id)
);

ALTER TABLE student_numbering ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_numbering FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON student_numbering
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- Registry: a matricule is never reissued (AC-23, AC-25, rule 7 "deleted ones included"). Rows are never
-- deleted; a changed matricule stays reserved for the same student. student_id has no FK on purpose (kept
-- after the student is deleted). Insert-only bookkeeping written with JdbcClient: no updated_*/version and
-- no entity (documented exception, like audit_event). PII: a matricule identifies a minor (never logged).
CREATE TABLE used_matricule (
    tenant_id     UUID        NOT NULL CONSTRAINT fk_used_matricule_tenant REFERENCES organization (id),
    -- upper(matricule)
    matricule_key VARCHAR(20) NOT NULL
        CONSTRAINT ck_used_matricule_key CHECK (matricule_key ~ '^[A-Z0-9/-]{1,20}$'),
    -- the student that holds or held it; NULL only between reservation and insert of a new student
    student_id    UUID,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by    UUID,
    CONSTRAINT pk_used_matricule PRIMARY KEY (tenant_id, matricule_key)
);

ALTER TABLE used_matricule ENABLE ROW LEVEL SECURITY;
ALTER TABLE used_matricule FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON used_matricule
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- never reissued: the app role cannot delete a reservation
REVOKE DELETE, TRUNCATE ON used_matricule FROM ${app_role};
