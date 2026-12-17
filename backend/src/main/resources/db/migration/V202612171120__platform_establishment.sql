-- F-101 design 3.2 (module platform): establishments of an organization. Tenant-owned, RLS.
-- PII (adult staff / possibly a mobile): phone, director_name_fr/ar; never logged or audited.
CREATE TABLE establishment (
    id                   UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id            UUID          NOT NULL CONSTRAINT fk_establishment_tenant REFERENCES organization (id),
    name_fr              VARCHAR(200)  NOT NULL CONSTRAINT ck_establishment_name_fr CHECK (btrim(name_fr) <> ''),
    name_ar              VARCHAR(200),
    -- Same values as platform.Cycle; sorted and de-duplicated by the service
    cycles               VARCHAR(20)[] NOT NULL
        CONSTRAINT ck_establishment_cycles
            CHECK (cardinality(cycles) BETWEEN 1 AND 4
                   AND cycles <@ ARRAY['PRESCHOOL', 'PRIMARY', 'PREPARATORY', 'SECONDARY']::varchar[]),
    address_fr           VARCHAR(300),
    address_ar           VARCHAR(300),
    phone                VARCHAR(16)   CONSTRAINT ck_establishment_phone CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    director_name_fr     VARCHAR(200),
    director_name_ar     VARCHAR(200),
    -- ministry authorization to operate a private school; free text ([VERIFY] format)
    authorization_number VARCHAR(50),
    created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by           UUID,
    updated_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by           UUID,
    version              BIGINT        NOT NULL DEFAULT 0,
    -- ADR-0014: target of composite tenant foreign keys
    CONSTRAINT uq_establishment_tenant_id UNIQUE (tenant_id, id)
);

-- 409 establishment.duplicateName
CREATE UNIQUE INDEX uq_establishment_tenant_name ON establishment (tenant_id, lower(name_fr));
-- list order (wizard order)
CREATE INDEX ix_establishment_tenant_created ON establishment (tenant_id, created_at);

ALTER TABLE establishment ENABLE ROW LEVEL SECURITY;
ALTER TABLE establishment FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON establishment
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- F-101 design 3.3 (module identity): the establishment of a scoped membership must exist in the same
-- tenant (ADR-0014 composite FK). MATCH SIMPLE: NULL = all establishments, not checked.
ALTER TABLE membership
    ADD CONSTRAINT fk_membership_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id);

CREATE INDEX ix_membership_tenant_establishment ON membership (tenant_id, establishment_id)
    WHERE establishment_id IS NOT NULL;
