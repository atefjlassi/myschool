-- F-111 (module teaching): which teacher has which class (ADR-0029). Tenant-owned, RLS (ADR-0009), composite tenant
-- foreign keys (ADR-0014).
-- PII: the link between an adult and a class. Audit rows hold ids only.

-- Target of the class key: a class of another year is refused by the database.
ALTER TABLE school_class
    ADD CONSTRAINT uq_school_class_tenant_year_id UNIQUE (tenant_id, academic_year_id, id);

-- A link is closed with a date, never deleted: absences and marks need to know who taught when.
CREATE TABLE teacher_class (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    -- the person, not the membership: an access is replaced, never edited (ADR-0028)
    user_id          UUID        NOT NULL CONSTRAINT fk_teacher_class_user REFERENCES app_user (id),
    establishment_id UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    school_class_id  UUID        NOT NULL,
    from_date        DATE        NOT NULL,
    -- last day; NULL = the teacher has the class
    to_date          DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_teacher_class_dates CHECK (to_date >= from_date),
    CONSTRAINT fk_teacher_class_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    -- AC-18: a class that has or had a teacher cannot be deleted
    CONSTRAINT fk_teacher_class_school_class
        FOREIGN KEY (tenant_id, academic_year_id, school_class_id)
            REFERENCES school_class (tenant_id, academic_year_id, id)
);

-- AC-8: at most once at a time
CREATE UNIQUE INDEX uq_teacher_class_open ON teacher_class (tenant_id, school_class_id, user_id) WHERE to_date IS NULL;
CREATE INDEX ix_teacher_class_user ON teacher_class (tenant_id, user_id) WHERE to_date IS NULL;

ALTER TABLE teacher_class ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_class FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON teacher_class
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
