-- F-101 design 3.5 (module academic): levels/sections offered in a year (copied from the catalog, AC-5)
-- and the year's classes. RLS; composite tenant FKs (ADR-0014).
CREATE TABLE offered_level (
    id                 UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id          UUID         NOT NULL,
    establishment_id   UUID         NOT NULL,
    academic_year_id   UUID         NOT NULL,
    -- templateRef (AC-5)
    catalog_level_id   UUID         NOT NULL CONSTRAINT fk_offered_level_catalog_level REFERENCES catalog_level (id),
    catalog_section_id UUID         CONSTRAINT fk_offered_level_catalog_section REFERENCES catalog_section (id),
    catalog_version    SMALLINT     NOT NULL CONSTRAINT fk_offered_level_catalog_release REFERENCES catalog_release (version),
    label_fr           VARCHAR(160) NOT NULL,
    label_ar           VARCHAR(160) NOT NULL,
    short_code         VARCHAR(10)  NOT NULL
        CONSTRAINT ck_offered_level_short_code CHECK (char_length(short_code) BETWEEN 1 AND 10),
    sort_order         INT          NOT NULL,
    active             BOOLEAN      NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by         UUID,
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by         UUID,
    version            BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uq_offered_level_pair
        UNIQUE NULLS NOT DISTINCT (tenant_id, academic_year_id, catalog_level_id, catalog_section_id),
    CONSTRAINT uq_offered_level_tenant_year_id UNIQUE (tenant_id, academic_year_id, id),
    -- the section must be offered at that level (MATCH SIMPLE: skipped without a section)
    CONSTRAINT fk_offered_level_level_section
        FOREIGN KEY (catalog_level_id, catalog_section_id) REFERENCES catalog_level_section (level_id, section_id),
    CONSTRAINT fk_offered_level_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

CREATE INDEX ix_offered_level_establishment_year ON offered_level (tenant_id, establishment_id, academic_year_id);

ALTER TABLE offered_level ENABLE ROW LEVEL SECURITY;
ALTER TABLE offered_level FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON offered_level
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- One name for both languages (a code such as 7B1, Gate 2 Q4).
CREATE TABLE school_class (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    establishment_id UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    offered_level_id UUID        NOT NULL,
    name             VARCHAR(30) NOT NULL CONSTRAINT ck_school_class_name CHECK (btrim(name) <> ''),
    capacity         SMALLINT    CONSTRAINT ck_school_class_capacity CHECK (capacity BETWEEN 1 AND 200),
    active           BOOLEAN     NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    -- target of later composite FKs (F-103 enrollment)
    CONSTRAINT uq_school_class_tenant_id UNIQUE (tenant_id, id),
    -- AC-8: an offered level with classes cannot be deleted
    CONSTRAINT fk_school_class_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id),
    CONSTRAINT fk_school_class_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

-- AC-7: unique per year, case-insensitive, inactive classes included (race backstop, 409 class.duplicateName)
CREATE UNIQUE INDEX uq_school_class_year_name ON school_class (tenant_id, academic_year_id, lower(name));
CREATE INDEX ix_school_class_tenant_offered_level ON school_class (tenant_id, offered_level_id);
CREATE INDEX ix_school_class_establishment_year ON school_class (tenant_id, establishment_id, academic_year_id);

ALTER TABLE school_class ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_class FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON school_class
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
