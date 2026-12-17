-- F-101 design 3.4 (module academic): academic years and their terms, per establishment. RLS.
-- ADR-0014: every reference to a tenant-owned parent is composite with tenant_id.
CREATE TABLE academic_year (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    establishment_id UUID        NOT NULL,
    label            VARCHAR(9)  NOT NULL CONSTRAINT ck_academic_year_label CHECK (label ~ '^[0-9]{4}-[0-9]{4}$'),
    start_date       DATE        NOT NULL,
    end_date         DATE        NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_academic_year_dates CHECK (end_date > start_date),
    CONSTRAINT uq_academic_year_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    -- 409 academicYear.duplicateLabel
    CONSTRAINT uq_academic_year_label UNIQUE (tenant_id, establishment_id, label),
    CONSTRAINT fk_academic_year_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)
);

CREATE INDEX ix_academic_year_establishment_start ON academic_year (tenant_id, establishment_id, start_date DESC);

ALTER TABLE academic_year ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_year FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON academic_year
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- Terms belong to the year's aggregate (CASCADE). Labels are rendered from the ordinal by the client.
CREATE TABLE term (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    establishment_id UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    -- the service enforces myschool.academic.terms-per-year (3)
    ordinal          SMALLINT    NOT NULL CONSTRAINT ck_term_ordinal CHECK (ordinal BETWEEN 1 AND 6),
    start_date       DATE        NOT NULL,
    end_date         DATE        NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_term_dates CHECK (end_date > start_date),
    CONSTRAINT uq_term_year_ordinal UNIQUE (tenant_id, academic_year_id, ordinal),
    CONSTRAINT fk_term_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_term_establishment_year ON term (tenant_id, establishment_id, academic_year_id);

ALTER TABLE term ENABLE ROW LEVEL SECURITY;
ALTER TABLE term FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON term
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
