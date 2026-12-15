-- F-002 / ADR-0009: runtime role rights. Runs as the owner role (Flyway user).
-- The app role (${app_role}) is created per environment (docker/postgres/init/02-myschool-roles.sql,
-- Testcontainers, prod runbook), never by Flyway. Fail fast if it is missing.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${app_role}') THEN
        RAISE EXCEPTION 'Database role "${app_role}" does not exist: create it before running migrations (ADR-0009)';
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO ${app_role};

-- Every table/sequence/function created later by this (owner) role is granted automatically.
-- flyway_schema_history already exists and is deliberately NOT granted.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${app_role};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${app_role};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${app_role};
