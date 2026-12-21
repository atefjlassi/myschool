-- F-102 design 3.1-3.3 (module student): families, guardians, students. Tenant-owned, RLS (ADR-0009),
-- composite tenant foreign keys (ADR-0014). Families and guardians are organization-level (ADR-0005 3):
-- no establishment_id (documented exception).
-- PII: family.address_text; guardian names/phone/email (adults); every student column except ids,
-- status and the archive columns (minors). Never logged, never in audit rows (ADR-0010, AC-31, AC-34).

-- 3.1 family: the billing account. No name (shown as the primary guardian's), no status, no code.
CREATE TABLE family (
    id           UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id    UUID         NOT NULL CONSTRAINT fk_family_tenant REFERENCES organization (id),
    address_text VARCHAR(300) CONSTRAINT ck_family_address_text CHECK (btrim(address_text) <> ''),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by   UUID,
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by   UUID,
    -- bumped by every family-level write, guardian writes included (design 6.8)
    version      BIGINT       NOT NULL DEFAULT 0,
    -- target of composite FKs (guardian, student; later F-104/F-105)
    CONSTRAINT uq_family_tenant_id UNIQUE (tenant_id, id)
);

ALTER TABLE family ENABLE ROW LEVEL SECURITY;
ALTER TABLE family FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON family
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- 3.2 guardian: a record, not an account (F-301 links accounts later).
CREATE TABLE guardian (
    id                UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id         UUID         NOT NULL,
    family_id         UUID         NOT NULL,
    last_name_fr      VARCHAR(100) CONSTRAINT ck_guardian_last_name_fr CHECK (btrim(last_name_fr) <> ''),
    first_name_fr     VARCHAR(100) CONSTRAINT ck_guardian_first_name_fr CHECK (btrim(first_name_fr) <> ''),
    last_name_ar      VARCHAR(100) CONSTRAINT ck_guardian_last_name_ar CHECK (btrim(last_name_ar) <> ''),
    first_name_ar     VARCHAR(100) CONSTRAINT ck_guardian_first_name_ar CHECK (btrim(first_name_ar) <> ''),
    relationship      VARCHAR(20)  NOT NULL
        CONSTRAINT ck_guardian_relationship
            CHECK (relationship IN ('FATHER', 'MOTHER', 'LEGAL_GUARDIAN', 'GRANDPARENT', 'OTHER')),
    -- E.164, same rule as organization.phone
    phone             VARCHAR(16)  CONSTRAINT ck_guardian_phone CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    email             VARCHAR(254) CONSTRAINT ck_guardian_email CHECK (email = lower(email) AND btrim(email) <> ''),
    is_primary        BOOLEAN      NOT NULL DEFAULT false,
    -- derived by student.internal.domain.NameNormalizer (design 4.3); name_norm_version = its rules
    search_text       VARCHAR(600) NOT NULL,
    sort_key_fr       VARCHAR(210),
    sort_key_ar       VARCHAR(210),
    name_norm_version SMALLINT     NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by        UUID,
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by        UUID,
    version           BIGINT       NOT NULL DEFAULT 0,
    -- AC-5: each script complete or absent, at least one complete
    CONSTRAINT ck_guardian_name_fr_pair CHECK ((last_name_fr IS NULL) = (first_name_fr IS NULL)),
    CONSTRAINT ck_guardian_name_ar_pair CHECK ((last_name_ar IS NULL) = (first_name_ar IS NULL)),
    CONSTRAINT ck_guardian_name_present CHECK (last_name_fr IS NOT NULL OR last_name_ar IS NOT NULL),
    -- AC-3 / AC-14: the primary guardian has a phone
    CONSTRAINT ck_guardian_primary_phone CHECK (NOT is_primary OR phone IS NOT NULL),
    CONSTRAINT uq_guardian_tenant_id UNIQUE (tenant_id, id),
    -- guardians belong to the family aggregate
    CONSTRAINT fk_guardian_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id) ON DELETE CASCADE
);

-- Q4 / AC-9 / AC-16: one phone = one guardian in the organization (NULLs distinct: many without phone)
CREATE UNIQUE INDEX uq_guardian_tenant_phone ON guardian (tenant_id, phone);
-- at most one primary per family (exactly one: constraint trigger below)
CREATE UNIQUE INDEX uq_guardian_family_primary ON guardian (tenant_id, family_id) WHERE is_primary;
CREATE INDEX ix_guardian_tenant_family ON guardian (tenant_id, family_id);

ALTER TABLE guardian ENABLE ROW LEVEL SECURITY;
ALTER TABLE guardian FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON guardian
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- 3.3 student: establishment = where the file is kept (scope of DIRECTOR/SECRETARY/ACCOUNTANT).
CREATE TABLE student (
    id                UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id         UUID         NOT NULL,
    family_id         UUID         NOT NULL,
    establishment_id  UUID         NOT NULL,
    -- stored as typed; unique case-insensitively (index below + used_matricule registry)
    matricule         VARCHAR(20)  NOT NULL CONSTRAINT ck_student_matricule CHECK (matricule ~ '^[A-Za-z0-9/-]{1,20}$'),
    last_name_fr      VARCHAR(100) CONSTRAINT ck_student_last_name_fr CHECK (btrim(last_name_fr) <> ''),
    first_name_fr     VARCHAR(100) CONSTRAINT ck_student_first_name_fr CHECK (btrim(first_name_fr) <> ''),
    last_name_ar      VARCHAR(100) CONSTRAINT ck_student_last_name_ar CHECK (btrim(last_name_ar) <> ''),
    first_name_ar     VARCHAR(100) CONSTRAINT ck_student_first_name_ar CHECK (btrim(first_name_ar) <> ''),
    -- AC-7 range checked in the service (the bound moves with today)
    birth_date        DATE,
    gender            VARCHAR(6)   CONSTRAINT ck_student_gender CHECK (gender IN ('MALE', 'FEMALE')),
    -- rule 5: no medical data
    notes             VARCHAR(500) CONSTRAINT ck_student_notes CHECK (btrim(notes) <> ''),
    status            VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE'
        CONSTRAINT ck_student_status CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    archived_on       DATE,
    archive_reason    VARCHAR(12)
        CONSTRAINT ck_student_archive_reason CHECK (archive_reason IN ('LEFT', 'TRANSFERRED', 'OTHER')),
    -- derived by NameNormalizer (design 4.3)
    name_key_fr       VARCHAR(200),
    name_key_ar       VARCHAR(200),
    search_text       VARCHAR(600) NOT NULL,
    sort_key_fr       VARCHAR(210),
    sort_key_ar       VARCHAR(210),
    name_norm_version SMALLINT     NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by        UUID,
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by        UUID,
    version           BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_student_name_fr_pair CHECK ((last_name_fr IS NULL) = (first_name_fr IS NULL)),
    CONSTRAINT ck_student_name_ar_pair CHECK ((last_name_ar IS NULL) = (first_name_ar IS NULL)),
    CONSTRAINT ck_student_name_present CHECK (last_name_fr IS NOT NULL OR last_name_ar IS NOT NULL),
    CONSTRAINT ck_student_archive
        CHECK (((status = 'ARCHIVED') = (archived_on IS NOT NULL))
               AND ((archived_on IS NULL) = (archive_reason IS NULL))),
    CONSTRAINT uq_student_tenant_id UNIQUE (tenant_id, id),
    -- ADR-0014 1b (f): establishment-bound references (F-103 enrollment, F-104, F-105) use this wide key,
    -- FOREIGN KEY (tenant_id, establishment_id, student_id) REFERENCES student (tenant_id, establishment_id, id),
    -- so changing student.establishment_id while one exists fails with 23503 (AC-24).
    CONSTRAINT uq_student_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    CONSTRAINT fk_student_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id),
    -- deleting an establishment that has students -> 409 establishment.inUse (existing mapping)
    CONSTRAINT fk_student_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)
);

-- race backstop of the used_matricule registry (AC-26: unique per organization, case-insensitive)
CREATE UNIQUE INDEX uq_student_tenant_matricule ON student (tenant_id, upper(matricule));
CREATE INDEX ix_student_tenant_family ON student (tenant_id, family_id);
-- lists, scope filter, active counts (AC-17, AC-36)
CREATE INDEX ix_student_tenant_status_establishment ON student (tenant_id, status, establishment_id);
-- duplicate probe (AC-10)
CREATE INDEX ix_student_tenant_birth_date ON student (tenant_id, birth_date);

ALTER TABLE student ENABLE ROW LEVEL SECURITY;
ALTER TABLE student FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON student
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- 3.2 family invariants at commit: 1..4 guardians and exactly one primary. SECURITY INVOKER: under RLS
-- the function sees only the current tenant's rows, which are the rows it checks. The service checks
-- first; this is the backstop for bugs and races (SQLSTATE 23514 -> 500 server.error).
CREATE FUNCTION student_family_invariants() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
DECLARE
    v_tenant   UUID;
    v_families UUID[];
    v_family   UUID;
    v_total    INT;
    v_primary  INT;
BEGIN
    IF TG_TABLE_NAME = 'family' THEN
        v_tenant := NEW.tenant_id;
        v_families := ARRAY[NEW.id];
    ELSIF TG_OP = 'INSERT' THEN
        v_tenant := NEW.tenant_id;
        v_families := ARRAY[NEW.family_id];
    ELSIF TG_OP = 'DELETE' THEN
        v_tenant := OLD.tenant_id;
        v_families := ARRAY[OLD.family_id];
    ELSE
        v_tenant := NEW.tenant_id;
        v_families := ARRAY[OLD.family_id, NEW.family_id];
    END IF;

    FOREACH v_family IN ARRAY v_families LOOP
        -- a family deleted in the same transaction (guardians cascade) is not checked
        CONTINUE WHEN NOT EXISTS (SELECT 1 FROM family f WHERE f.tenant_id = v_tenant AND f.id = v_family);
        SELECT count(*), count(*) FILTER (WHERE g.is_primary)
          INTO v_total, v_primary
          FROM guardian g
         WHERE g.tenant_id = v_tenant AND g.family_id = v_family;
        IF v_total < 1 OR v_total > 4 OR v_primary <> 1 THEN
            RAISE EXCEPTION 'family violates constraint "ck_family_guardians" (1 to 4 guardians, exactly one primary)'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_family_guardians', TABLE = 'family';
        END IF;
    END LOOP;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER trg_guardian_family_invariants
    AFTER INSERT OR UPDATE OR DELETE ON guardian
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION student_family_invariants();

CREATE CONSTRAINT TRIGGER trg_family_invariants
    AFTER INSERT ON family
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION student_family_invariants();
