-- F-201 (module teaching): what a teacher gives in each of their classes (ADR-0031). Tenant-owned, RLS (ADR-0009),
-- composite tenant foreign keys (ADR-0014).
-- PII: the link between an adult, a class and a subject. Audit rows hold ids only.

-- Targets of the keys below. A class never changes level, and a link never changes class.
ALTER TABLE school_class
    ADD CONSTRAINT uq_school_class_tenant_level_id UNIQUE (tenant_id, offered_level_id, id);
ALTER TABLE teacher_class
    ADD CONSTRAINT uq_teacher_class_tenant_class_id UNIQUE (tenant_id, school_class_id, id);

-- Child of teacher_class: closed with a date, never deleted, like it. No row = "not said yet" (AC-15).
CREATE TABLE teacher_class_subject (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    teacher_class_id UUID        NOT NULL,
    -- the class and its level, so that the database refuses a subject of another level (ADR-0031 §5)
    school_class_id  UUID        NOT NULL,
    offered_level_id UUID        NOT NULL,
    level_subject_id UUID        NOT NULL,
    from_date        DATE        NOT NULL,
    -- last day; NULL = the teacher gives it
    to_date          DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_teacher_class_subject_dates CHECK (to_date >= from_date),
    CONSTRAINT fk_teacher_class_subject_teacher_class
        FOREIGN KEY (tenant_id, school_class_id, teacher_class_id)
            REFERENCES teacher_class (tenant_id, school_class_id, id),
    CONSTRAINT fk_teacher_class_subject_school_class
        FOREIGN KEY (tenant_id, offered_level_id, school_class_id)
            REFERENCES school_class (tenant_id, offered_level_id, id),
    -- AC-11: a subject that a teacher had is hidden, never deleted
    CONSTRAINT fk_teacher_class_subject_level_subject
        FOREIGN KEY (tenant_id, offered_level_id, level_subject_id)
            REFERENCES level_subject (tenant_id, offered_level_id, id)
);

CREATE UNIQUE INDEX uq_teacher_class_subject_open
    ON teacher_class_subject (tenant_id, teacher_class_id, level_subject_id) WHERE to_date IS NULL;
CREATE INDEX ix_teacher_class_subject_level_subject ON teacher_class_subject (tenant_id, level_subject_id);

ALTER TABLE teacher_class_subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_class_subject FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON teacher_class_subject
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
