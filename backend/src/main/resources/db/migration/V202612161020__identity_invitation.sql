-- F-004 AC-2..AC-6 / ADR-0011: invitation of a person to an organization (module identity).
-- Tenant-owned with RLS. PII: email. The raw token is never stored: only its SHA-256 (lowercase hex).
-- EXPIRED is derived (PENDING and expires_at <= now()), never stored.
CREATE TABLE invitation (
    id                    UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id             UUID         NOT NULL CONSTRAINT fk_invitation_tenant REFERENCES organization (id),
    email                 VARCHAR(320) NOT NULL,
    role                  VARCHAR(20)  NOT NULL
        CONSTRAINT ck_invitation_role
            CHECK (role IN ('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'STUDENT')),
    establishment_id      UUID,
    language              VARCHAR(2)   NOT NULL
        CONSTRAINT ck_invitation_language CHECK (language IN ('fr', 'ar')),
    token_hash            VARCHAR(64)  NOT NULL
        CONSTRAINT ck_invitation_token_hash CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    status                VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
        CONSTRAINT ck_invitation_status CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED')),
    expires_at            TIMESTAMPTZ  NOT NULL,
    sent_count            INTEGER      NOT NULL DEFAULT 1,
    last_sent_at          TIMESTAMPTZ  NOT NULL,
    account_email_sent_at TIMESTAMPTZ,
    accepted_at           TIMESTAMPTZ,
    accepted_by           UUID         CONSTRAINT fk_invitation_accepted_by REFERENCES app_user (id),
    revoked_at            TIMESTAMPTZ,
    revoked_by            UUID,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by            UUID,
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by            UUID,
    version               BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uq_invitation_token_hash UNIQUE (token_hash),
    -- OWNER is organization-wide (ADR-0003)
    CONSTRAINT ck_invitation_owner_org_wide CHECK (role <> 'OWNER' OR establishment_id IS NULL),
    CONSTRAINT ck_invitation_accepted CHECK ((status = 'ACCEPTED') = (accepted_at IS NOT NULL)),
    CONSTRAINT ck_invitation_revoked CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))
);

-- Console list, newest first
CREATE INDEX ix_invitation_tenant_created ON invitation (tenant_id, created_at DESC);

-- One pending invitation per person/role/organization (even if expired: the admin resends instead)
CREATE UNIQUE INDEX uq_invitation_pending ON invitation (tenant_id, email, role) WHERE status = 'PENDING';

-- Row-level security (ADR-0002, policy shape from ADR-0009)
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON invitation
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- The holder of the raw token may read (never write) exactly that row, without a tenant (ADR-0011).
-- app.invitation_token_hash is set transaction-locally only by identity's InvitationTokenLookup.
CREATE POLICY invitation_token_read ON invitation FOR SELECT
    USING (token_hash = NULLIF(current_setting('app.invitation_token_hash', true), ''));
