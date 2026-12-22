-- F-109 (module student): import of students and families from an Excel file, second phone of a guardian.
-- Nothing is stored before the user saves (ADR-0016): one row per saved import, for the list and the undo.

CREATE TABLE student_import (
    id                   UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id            UUID         NOT NULL,
    establishment_id     UUID         NOT NULL,
    file_name            VARCHAR(200) NOT NULL CONSTRAINT ck_student_import_file_name CHECK (btrim(file_name) <> ''),
    student_count        INTEGER      NOT NULL CONSTRAINT ck_student_import_students CHECK (student_count > 0),
    new_family_count     INTEGER      NOT NULL CONSTRAINT ck_student_import_new_families CHECK (new_family_count >= 0),
    joined_family_count  INTEGER      NOT NULL CONSTRAINT ck_student_import_joined CHECK (joined_family_count >= 0),
    without_phone_count  INTEGER      NOT NULL CONSTRAINT ck_student_import_phones CHECK (without_phone_count >= 0),
    -- the import also enrolled its students (AC-9): its undo removes those enrollments
    with_enrollment      BOOLEAN      NOT NULL,
    undone_at            TIMESTAMPTZ,
    undone_by            UUID,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by           UUID,
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by           UUID,
    version              BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uq_student_import_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT fk_student_import_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)
);

CREATE INDEX ix_student_import_establishment ON student_import (tenant_id, establishment_id, created_at DESC);

ALTER TABLE student_import ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_import FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON student_import
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

ALTER TABLE family
    ADD COLUMN import_id UUID,
    ADD CONSTRAINT fk_family_import FOREIGN KEY (tenant_id, import_id) REFERENCES student_import (tenant_id, id);
CREATE INDEX ix_family_import ON family (tenant_id, import_id) WHERE import_id IS NOT NULL;

ALTER TABLE student
    ADD COLUMN import_id UUID,
    ADD CONSTRAINT fk_student_import FOREIGN KEY (tenant_id, import_id) REFERENCES student_import (tenant_id, id);
CREATE INDEX ix_student_import ON student (tenant_id, import_id) WHERE import_id IS NOT NULL;

-- Another number of the same person: not unique, found by the search and the phone lookup.
ALTER TABLE guardian
    ADD COLUMN second_phone VARCHAR(16)
        CONSTRAINT ck_guardian_second_phone CHECK (second_phone ~ '^\+[1-9][0-9]{7,14}$');
CREATE INDEX ix_guardian_tenant_second_phone ON guardian (tenant_id, second_phone) WHERE second_phone IS NOT NULL;

-- Decision 2 of F-109: only an import may leave the main guardian without a phone; the service requires it
-- everywhere else.
ALTER TABLE guardian DROP CONSTRAINT ck_guardian_primary_phone;
