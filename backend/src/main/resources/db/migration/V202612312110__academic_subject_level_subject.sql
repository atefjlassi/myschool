-- F-201 (module academic): subjects of a school, and their coefficients in each level of a school year (ADR-0031).
-- Tenant-owned, RLS (ADR-0009), composite tenant foreign keys (ADR-0014). No personal data.

-- One subject of one school, for all its levels and years. Both names print on the report card.
CREATE TABLE subject (
    id                 UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id          UUID         NOT NULL,
    establishment_id   UUID         NOT NULL,
    -- templateRef: NULL for a subject created by the school
    catalog_subject_id UUID         CONSTRAINT fk_subject_catalog_subject REFERENCES catalog_subject (id),
    name_fr            VARCHAR(80)  NOT NULL CONSTRAINT ck_subject_name_fr CHECK (btrim(name_fr) <> ''),
    name_ar            VARCHAR(80)  NOT NULL CONSTRAINT ck_subject_name_ar CHECK (btrim(name_ar) <> ''),
    -- comparison form (shared.text.TextFolding): no capitals, no accents, Arabic letter variants folded
    name_fr_key        VARCHAR(160) NOT NULL,
    name_ar_key        VARCHAR(160) NOT NULL,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by         UUID,
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by         UUID,
    version            BIGINT       NOT NULL DEFAULT 0,
    -- target of the key of level_subject: a subject of another school is refused by the database
    CONSTRAINT uq_subject_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    -- AC-5 (race backstop, 409 subject.duplicateName)
    CONSTRAINT uq_subject_name_fr UNIQUE (tenant_id, establishment_id, name_fr_key),
    CONSTRAINT uq_subject_name_ar UNIQUE (tenant_id, establishment_id, name_ar_key),
    -- a school without levels can still be deleted
    CONSTRAINT fk_subject_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX uq_subject_catalog ON subject (tenant_id, establishment_id, catalog_subject_id)
    WHERE catalog_subject_id IS NOT NULL;

ALTER TABLE subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE subject FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON subject
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- One subject in one level of one school year.
CREATE TABLE level_subject (
    id               UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID         NOT NULL,
    establishment_id UUID         NOT NULL,
    academic_year_id UUID         NOT NULL,
    offered_level_id UUID         NOT NULL,
    subject_id       UUID         NOT NULL,
    -- AC-8: counts in the average
    counted          BOOLEAN      NOT NULL,
    -- NULL when it does not count, or is still to complete
    coefficient      NUMERIC(4,2),
    -- order on the report card
    sort_order       INT          NOT NULL,
    -- AC-11: false = taken out of the level after a teacher had it
    active           BOOLEAN      NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_level_subject_coefficient
        CHECK (coefficient IS NULL OR (counted AND coefficient > 0 AND coefficient <= 20)),
    CONSTRAINT uq_level_subject UNIQUE (tenant_id, offered_level_id, subject_id),
    -- target of the subjects of a teacher: a subject of another level is refused by the database
    CONSTRAINT uq_level_subject_tenant_level_id UNIQUE (tenant_id, offered_level_id, id),
    CONSTRAINT fk_level_subject_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    -- a level without classes can be unticked: its subjects go with it
    CONSTRAINT fk_level_subject_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_level_subject_subject
        FOREIGN KEY (tenant_id, establishment_id, subject_id)
            REFERENCES subject (tenant_id, establishment_id, id)
);

CREATE INDEX ix_level_subject_year ON level_subject (tenant_id, academic_year_id);
CREATE INDEX ix_level_subject_subject ON level_subject (tenant_id, subject_id);

ALTER TABLE level_subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE level_subject FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON level_subject
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
