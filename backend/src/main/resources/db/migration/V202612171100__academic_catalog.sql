-- F-101 design 2.1 (module academic): national reference catalog (Tunisia). Global data: no tenant_id,
-- no RLS. Written only by migrations; no created_by/updated_*/version columns (documented exception,
-- like account_binding): corrections ship as a new catalog_release, rows are retired, never deleted.
CREATE TABLE catalog_release (
    version     SMALLINT     PRIMARY KEY CONSTRAINT ck_catalog_release_version CHECK (version > 0),
    released_on DATE         NOT NULL,
    description VARCHAR(200) NOT NULL
);

CREATE TABLE catalog_cycle (
    id              UUID         PRIMARY KEY,
    -- Same values as the closed enum platform.Cycle (CatalogSeedIT)
    code            VARCHAR(20)  NOT NULL
        CONSTRAINT uq_catalog_cycle_code UNIQUE
        CONSTRAINT ck_catalog_cycle_code CHECK (code IN ('PRESCHOOL', 'PRIMARY', 'PREPARATORY', 'SECONDARY')),
    label_fr        VARCHAR(120) NOT NULL,
    label_ar        VARCHAR(120) NOT NULL,
    sort_order      SMALLINT     NOT NULL,
    catalog_version SMALLINT     NOT NULL CONSTRAINT fk_catalog_cycle_release REFERENCES catalog_release (version)
);

CREATE TABLE catalog_level (
    id              UUID         PRIMARY KEY,
    cycle_id        UUID         NOT NULL CONSTRAINT fk_catalog_level_cycle REFERENCES catalog_cycle (id),
    code            VARCHAR(30)  NOT NULL CONSTRAINT uq_catalog_level_code UNIQUE,
    label_fr        VARCHAR(120) NOT NULL,
    label_ar        VARCHAR(120) NOT NULL,
    short_code      VARCHAR(10)  NOT NULL,
    section_mode    VARCHAR(10)  NOT NULL
        CONSTRAINT ck_catalog_level_section_mode CHECK (section_mode IN ('NONE', 'REQUIRED')),
    -- global order across cycles
    sort_order      SMALLINT     NOT NULL,
    catalog_version SMALLINT     NOT NULL CONSTRAINT fk_catalog_level_release REFERENCES catalog_release (version),
    retired_in      SMALLINT     CONSTRAINT fk_catalog_level_retired REFERENCES catalog_release (version)
);

CREATE INDEX ix_catalog_level_cycle ON catalog_level (cycle_id);

CREATE TABLE catalog_section (
    id              UUID         PRIMARY KEY,
    code            VARCHAR(30)  NOT NULL CONSTRAINT uq_catalog_section_code UNIQUE,
    label_fr        VARCHAR(120) NOT NULL,
    label_ar        VARCHAR(120) NOT NULL,
    short_code      VARCHAR(10)  NOT NULL,
    catalog_version SMALLINT     NOT NULL CONSTRAINT fk_catalog_section_release REFERENCES catalog_release (version)
);

CREATE TABLE catalog_level_section (
    level_id   UUID     NOT NULL CONSTRAINT fk_catalog_level_section_level REFERENCES catalog_level (id),
    section_id UUID     NOT NULL CONSTRAINT fk_catalog_level_section_section REFERENCES catalog_section (id),
    sort_order SMALLINT NOT NULL,
    CONSTRAINT pk_catalog_level_section PRIMARY KEY (level_id, section_id)
);

CREATE INDEX ix_catalog_level_section_section ON catalog_level_section (section_id);

-- AC-12: read-only for the application. The default privileges (V202612141000) granted DML; SELECT stays.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON catalog_release, catalog_cycle, catalog_level, catalog_section, catalog_level_section
    FROM ${app_role};
