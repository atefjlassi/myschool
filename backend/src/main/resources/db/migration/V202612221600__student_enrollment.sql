-- F-103 (module student): enrollment of students in a school year, a level and a class. Tenant-owned, RLS
-- (ADR-0009), composite tenant foreign keys (ADR-0014).
-- PII: the link between a minor and a class. Never logged; audit rows hold ids and codes only (AC-24).

-- Target of the placement's class key: a class of another year or level is refused by the database (AC-2).
ALTER TABLE school_class
    ADD CONSTRAINT uq_school_class_tenant_year_level_id UNIQUE (tenant_id, academic_year_id, offered_level_id, id);

CREATE TABLE enrollment (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    student_id       UUID        NOT NULL,
    -- where the year took place, not where the student's file is today (ADR-0014 1b (g), AC-12)
    establishment_id UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    enrolled_on      DATE        NOT NULL,
    ended_on         DATE,
    end_reason       VARCHAR(24)
        CONSTRAINT ck_enrollment_end_reason CHECK (end_reason IN ('ARCHIVED', 'ESTABLISHMENT_CHANGED')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    -- bumped by every change of its placements
    version          BIGINT      NOT NULL DEFAULT 0,
    -- AC-3: one enrollment per student and school year (race backstop, 409 enrollment.alreadyEnrolled)
    CONSTRAINT uq_enrollment_student_year UNIQUE (tenant_id, student_id, academic_year_id),
    CONSTRAINT uq_enrollment_tenant_year_id UNIQUE (tenant_id, academic_year_id, id),
    CONSTRAINT ck_enrollment_end CHECK ((ended_on IS NULL) = (end_reason IS NULL) AND ended_on >= enrolled_on),
    CONSTRAINT fk_enrollment_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_enrollment_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

ALTER TABLE enrollment ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollment FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON enrollment
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- Level and class over time, without gap or overlap inside an enrollment (service rule, under the student's
-- row lock). to_date is the last day, inclusive; NULL = the current placement.
CREATE TABLE enrollment_placement (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    enrollment_id    UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    offered_level_id UUID        NOT NULL,
    -- NULL: enrolled at the level, class not chosen yet
    school_class_id  UUID,
    from_date        DATE        NOT NULL,
    to_date          DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_enrollment_placement_dates CHECK (to_date >= from_date),
    CONSTRAINT fk_enrollment_placement_enrollment
        FOREIGN KEY (tenant_id, academic_year_id, enrollment_id)
            REFERENCES enrollment (tenant_id, academic_year_id, id),
    -- AC-17: a level or class with an enrollment, past ones included, cannot be deleted
    CONSTRAINT fk_enrollment_placement_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id),
    CONSTRAINT fk_enrollment_placement_school_class
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id, school_class_id)
            REFERENCES school_class (tenant_id, academic_year_id, offered_level_id, id)
);

CREATE UNIQUE INDEX uq_enrollment_placement_open ON enrollment_placement (tenant_id, enrollment_id) WHERE to_date IS NULL;
CREATE INDEX ix_enrollment_placement_enrollment ON enrollment_placement (tenant_id, enrollment_id);
CREATE INDEX ix_enrollment_placement_class ON enrollment_placement (tenant_id, school_class_id) WHERE to_date IS NULL;
CREATE INDEX ix_enrollment_placement_level ON enrollment_placement (tenant_id, offered_level_id) WHERE to_date IS NULL;

ALTER TABLE enrollment_placement ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollment_placement FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON enrollment_placement
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
