-- F-002 review: the Hibernate tenant sentinels (TenantContext.NO_TENANT and TenantContext.ROOT) must never
-- be organization ids, otherwise "no tenant" or "root" would match a real tenant's rows.
ALTER TABLE organization
    ADD CONSTRAINT ck_organization_id_not_tenant_sentinel
        CHECK (id NOT IN ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff'));
