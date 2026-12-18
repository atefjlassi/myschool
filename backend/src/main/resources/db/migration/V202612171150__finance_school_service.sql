-- F-101 design 3.6 (module finance): services an establishment sells (priced per year in F-104). RLS.
CREATE TABLE school_service (
    id               UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID         NOT NULL,
    establishment_id UUID         NOT NULL,
    type             VARCHAR(20)  NOT NULL
        CONSTRAINT ck_school_service_type CHECK (type IN ('CANTEEN', 'TRANSPORT', 'DAYCARE', 'STUDY', 'CLUB', 'OTHER')),
    name_fr          VARCHAR(100) NOT NULL CONSTRAINT ck_school_service_name_fr CHECK (btrim(name_fr) <> ''),
    name_ar          VARCHAR(100),
    active           BOOLEAN      NOT NULL DEFAULT true,
    sort_order       INT          NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT       NOT NULL DEFAULT 0,
    -- target of later composite FKs (F-104 prices/subscriptions)
    CONSTRAINT uq_school_service_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT fk_school_service_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)
);

-- 409 service.duplicateName
CREATE UNIQUE INDEX uq_school_service_establishment_name ON school_service (tenant_id, establishment_id, lower(name_fr));

ALTER TABLE school_service ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_service FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON school_service
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');
