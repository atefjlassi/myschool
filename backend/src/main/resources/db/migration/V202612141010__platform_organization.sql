-- F-002 AC-12: minimal organization (= tenant). Platform-owned: no tenant_id, no RLS (it IS the tenant).
-- Extended by F-004 (slug, tax id, contact, plan).
CREATE TABLE organization (
    id            UUID         PRIMARY KEY DEFAULT uuidv7(),
    legal_name_fr VARCHAR(200) NOT NULL,
    legal_name_ar VARCHAR(200),
    status        VARCHAR(20)  NOT NULL DEFAULT 'TRIAL'
        CONSTRAINT ck_organization_status CHECK (status IN ('TRIAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by    UUID,
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by    UUID,
    version       BIGINT       NOT NULL DEFAULT 0
);
