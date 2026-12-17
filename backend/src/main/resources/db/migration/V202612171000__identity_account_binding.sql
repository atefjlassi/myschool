-- F-006 / ADR-0013 (amendment 2026-12-17): one staff account per organization, enforced by the database.
-- An account (app_user.id) holding a staff role in an organization holds no role in any other one.
-- Design: docs/features/F-006-staff-account-per-organization.md section 2.
--
-- Two global bookkeeping tables (UUIDs and counts only, no PII), maintained ONLY by the SECURITY DEFINER
-- trigger on membership below. They are not tenant-owned business tables and never an entity: no
-- created_by / updated_by / version columns, no tenant_isolation policy (RlsCoverageIT documents it).
-- The app role cannot read or write them: REVOKE ALL + RLS enabled without any policy.
-- Writers of one user serialize on that user's account_binding row (race-safe, section 2.4).
--
-- RUNBOOK: never bulk-load or edit membership with triggers disabled (session_replication_role = replica,
-- ALTER TABLE ... DISABLE TRIGGER): the counts would drift and the guard would be wrong (P0 class).

-- ---------------------------------------------------------------- 1. Role classification (section 1)

-- Must match Role.isStaff() (RoleClassificationIT). An unclassified role fails on its first write.
CREATE FUNCTION membership_role_is_staff(p_role text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path = pg_catalog, pg_temp AS
$$
BEGIN
    CASE p_role
        WHEN 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER' THEN RETURN true;
        WHEN 'PARENT', 'STUDENT' THEN RETURN false;
        ELSE RAISE EXCEPTION 'membership role % is not classified as staff or family (ADR-0013)', p_role
            USING ERRCODE = 'invalid_parameter_value';
    END CASE;
END
$$;

-- ---------------------------------------------------------------- 2. Tables (section 2.1)

CREATE TABLE account_binding (
    user_id         UUID        PRIMARY KEY CONSTRAINT fk_account_binding_user REFERENCES app_user (id),
    tenant_count    INT         NOT NULL DEFAULT 0
        CONSTRAINT ck_account_binding_tenant_count CHECK (tenant_count >= 0),
    staff_tenant_id UUID        CONSTRAINT fk_account_binding_staff_tenant REFERENCES organization (id),
    lock_version    BIGINT      NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_account_binding_staff_single_org CHECK (staff_tenant_id IS NULL OR tenant_count = 1)
);

CREATE TABLE account_binding_tenant (
    user_id      UUID        NOT NULL CONSTRAINT fk_account_binding_tenant_user REFERENCES app_user (id),
    tenant_id    UUID        NOT NULL CONSTRAINT fk_account_binding_tenant_tenant REFERENCES organization (id),
    staff_count  INT         NOT NULL,
    family_count INT         NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_account_binding_tenant PRIMARY KEY (user_id, tenant_id),
    CONSTRAINT ck_account_binding_tenant_counts CHECK (staff_count >= 0 AND family_count >= 0)
);

-- ---------------------------------------------------------------- 3. Privileges and RLS (section 2.2)

-- The default privileges of V202612141000 granted CRUD on every new table to the app role.
REVOKE ALL ON account_binding, account_binding_tenant FROM PUBLIC, ${app_role};

-- Second barrier: no policy, so a non-owner sees nothing even if a grant reappears. Not FORCED: the owner
-- (migrations and the SECURITY DEFINER functions below) is not filtered.
ALTER TABLE account_binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_binding_tenant ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- 4. Functions (section 2.3)

-- Trigger on membership. Reads only OLD/NEW and the binding tables, never membership (FORCE RLS on
-- membership also filters the owner, so it would see only the caller's tenant and self rows).
CREATE FUNCTION account_binding_apply() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
    v_user         uuid;
    v_staff        boolean;
    v_tenants      int;
    v_staff_orgs   int;
    v_staff_tenant uuid;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_user := NEW.user_id;
    ELSE
        v_user := OLD.user_id;
    END IF;

    -- Lock: every writer for this user takes this row lock first (section 2.4).
    INSERT INTO public.account_binding AS b (user_id) VALUES (v_user)
    ON CONFLICT (user_id) DO UPDATE SET lock_version = b.lock_version + 1;

    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        IF OLD.status = 'ACTIVE' THEN
            v_staff := public.membership_role_is_staff(OLD.role);
            UPDATE public.account_binding_tenant
               SET staff_count  = staff_count - CASE WHEN v_staff THEN 1 ELSE 0 END,
                   family_count = family_count - CASE WHEN v_staff THEN 0 ELSE 1 END,
                   updated_at   = now()
             WHERE user_id = v_user AND tenant_id = OLD.tenant_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'account_binding drift: no count for an active membership (ADR-0013)'
                    USING ERRCODE = 'internal_error', DETAIL = 'user_id=' || v_user;
            END IF;
        END IF;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF NEW.status = 'ACTIVE' THEN
            v_staff := public.membership_role_is_staff(NEW.role);
            INSERT INTO public.account_binding_tenant AS t (user_id, tenant_id, staff_count, family_count)
            VALUES (v_user, NEW.tenant_id, CASE WHEN v_staff THEN 1 ELSE 0 END, CASE WHEN v_staff THEN 0 ELSE 1 END)
            ON CONFLICT (user_id, tenant_id) DO UPDATE
                SET staff_count  = t.staff_count + EXCLUDED.staff_count,
                    family_count = t.family_count + EXCLUDED.family_count,
                    updated_at   = now();
        END IF;
    END IF;

    DELETE FROM public.account_binding_tenant
     WHERE user_id = v_user AND staff_count = 0 AND family_count = 0;

    SELECT count(*),
           count(*) FILTER (WHERE staff_count > 0),
           (array_agg(tenant_id) FILTER (WHERE staff_count > 0))[1]
      INTO v_tenants, v_staff_orgs, v_staff_tenant
      FROM public.account_binding_tenant
     WHERE user_id = v_user;

    IF v_tenants > 1 AND v_staff_orgs > 0 THEN
        -- Tenant ids are deliberately not in the message. The constraint name is also in the text because
        -- Hibernate extracts it from the message ('constraint "<name>"'), not from the server fields.
        RAISE EXCEPTION 'account is bound to another organization (ADR-0013): violates check constraint "ck_account_binding_staff_single_org"'
            USING ERRCODE = 'check_violation',
                  CONSTRAINT = 'ck_account_binding_staff_single_org',
                  DETAIL = 'user_id=' || v_user;
    END IF;

    UPDATE public.account_binding
       SET tenant_count    = v_tenants,
           staff_tenant_id = CASE WHEN v_staff_orgs > 0 THEN v_staff_tenant END,
           updated_at      = now()
     WHERE user_id = v_user;

    RETURN NULL;
END
$$;

-- A membership never moves between tenants or users (Hibernate @TenantId is not updatable): this keeps
-- the delta logic single-user (deadlock-free).
CREATE FUNCTION membership_identity_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp AS
$$
BEGIN
    RAISE EXCEPTION 'membership tenant_id and user_id cannot change (ADR-0013): violates check constraint "ck_membership_identity_immutable"'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_membership_identity_immutable';
END
$$;

CREATE FUNCTION account_binding_truncate() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
    DELETE FROM public.account_binding_tenant;
    DELETE FROM public.account_binding;
    RETURN NULL;
END
$$;

-- Read path of the invitation pre-checks (ADR-0013 section 5, exception to ADR-0009 section 4):
-- would a p_role membership of p_user_id in p_tenant_id be allowed? One bit, no ids, no counts.
CREATE FUNCTION account_binding_allows(p_user_id uuid, p_tenant_id uuid, p_role text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp AS
$$
    SELECT NOT EXISTS (
        SELECT 1
          FROM public.account_binding_tenant other
         WHERE other.user_id = p_user_id
           AND other.tenant_id <> p_tenant_id
           AND (other.staff_count > 0 OR other.family_count > 0)
           AND (public.membership_role_is_staff(p_role)
                OR EXISTS (SELECT 1
                             FROM public.account_binding_tenant any_row
                            WHERE any_row.user_id = p_user_id
                              AND any_row.staff_count > 0)))
$$;

-- Trigger firing needs no EXECUTE; the default privileges granted it to the app role.
REVOKE EXECUTE ON FUNCTION account_binding_apply(), membership_identity_immutable(), account_binding_truncate()
    FROM PUBLIC, ${app_role};
REVOKE EXECUTE ON FUNCTION account_binding_allows(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_binding_allows(uuid, uuid, text) TO ${app_role};

-- ---------------------------------------------------------------- 5. Check and backfill (section 2.5)

-- No membership write may slip between the backfill and the trigger creation.
LOCK TABLE membership IN SHARE ROW EXCLUSIVE MODE;

-- FORCE RLS also applies to the owner: bypass for this transaction only (like the dev seed).
SELECT set_config('app.platform', 'on', true);

DO $$
DECLARE
    v_count int;
    v_ids   text;
BEGIN
    WITH per_user AS (
        SELECT user_id
          FROM membership
         WHERE status = 'ACTIVE'
         GROUP BY user_id
        HAVING count(DISTINCT tenant_id) > 1 AND bool_or(membership_role_is_staff(role))
    )
    SELECT (SELECT count(*) FROM per_user),
           (SELECT string_agg(user_id::text, ', ' ORDER BY user_id)
              FROM (SELECT user_id FROM per_user ORDER BY user_id LIMIT 10) first_ten)
      INTO v_count, v_ids;
    IF v_count > 0 THEN
        RAISE EXCEPTION 'F-006: % account(s) break ADR-0013 (staff role plus another organization): user ids %. Local dev: docker compose down -v (README). Other environments: fix memberships before migrating.',
            v_count, v_ids;
    END IF;
END
$$;

INSERT INTO account_binding_tenant (user_id, tenant_id, staff_count, family_count)
SELECT user_id,
       tenant_id,
       count(*) FILTER (WHERE membership_role_is_staff(role)),
       count(*) FILTER (WHERE NOT membership_role_is_staff(role))
  FROM membership
 WHERE status = 'ACTIVE'
 GROUP BY user_id, tenant_id;

INSERT INTO account_binding (user_id, tenant_count, staff_tenant_id)
SELECT user_id,
       count(*),
       (array_agg(tenant_id) FILTER (WHERE staff_count > 0))[1]
  FROM account_binding_tenant
 GROUP BY user_id;

SELECT set_config('app.platform', '', true);

-- ---------------------------------------------------------------- 6. Triggers

CREATE TRIGGER account_binding_on_insert_delete
    AFTER INSERT OR DELETE ON membership
    FOR EACH ROW EXECUTE FUNCTION account_binding_apply();

CREATE TRIGGER account_binding_on_update
    AFTER UPDATE OF role, status ON membership
    FOR EACH ROW
    WHEN (OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION account_binding_apply();

CREATE TRIGGER membership_identity_immutable
    BEFORE UPDATE OF tenant_id, user_id ON membership
    FOR EACH ROW
    WHEN (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id OR OLD.user_id IS DISTINCT FROM NEW.user_id)
    EXECUTE FUNCTION membership_identity_immutable();

CREATE TRIGGER account_binding_on_truncate
    AFTER TRUNCATE ON membership
    FOR EACH STATEMENT EXECUTE FUNCTION account_binding_truncate();
