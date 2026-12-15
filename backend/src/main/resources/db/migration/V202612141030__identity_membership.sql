-- F-002 AC-8 / AC-3: membership of a user in a tenant (organization), tenant-owned with RLS.
-- establishment_id NULL = all establishments (FK added by F-101).
CREATE TABLE membership (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL CONSTRAINT fk_membership_tenant REFERENCES organization (id),
    user_id          UUID        NOT NULL CONSTRAINT fk_membership_user REFERENCES app_user (id),
    role             VARCHAR(20) NOT NULL
        CONSTRAINT ck_membership_role
            CHECK (role IN ('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'STUDENT')),
    establishment_id UUID,
    status           VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CONSTRAINT ck_membership_status CHECK (status IN ('ACTIVE', 'REVOKED')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    -- NULLS NOT DISTINCT: at most one organization-wide (NULL establishment) row per user/role.
    CONSTRAINT uq_membership_tenant_user_role_establishment
        UNIQUE NULLS NOT DISTINCT (tenant_id, user_id, role, establishment_id),
    -- OWNER is organization-wide (ADR-0003).
    CONSTRAINT ck_membership_owner_org_wide CHECK (role <> 'OWNER' OR establishment_id IS NULL)
);

-- /me and the authorities lookup start from the user.
CREATE INDEX ix_membership_user_tenant ON membership (user_id, tenant_id);

-- Row-level security (ADR-0002, policy shape from ADR-0009).
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON membership
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- A user may read (never write) their own memberships in every tenant:
-- /me organization list, tenant switch, authorities (ADR-0009 section 4).
CREATE POLICY membership_self_read ON membership FOR SELECT
    USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
