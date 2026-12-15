-- Runs once, on first start of an empty PostgreSQL volume (ADR-0009). Also copied into the
-- Testcontainers PostgreSQL by the backend integration tests, so both use the same roles.
--
--   myschool_owner : owns the database, schema public (pg_database_owner) and every table -> Flyway
--   myschool_app   : runtime DataSource; owns nothing, DML only through default privileges
--
-- Neither role is SUPERUSER or BYPASSRLS, so FORCE ROW LEVEL SECURITY applies to both.
-- Names/passwords come from the environment (docker-compose.yml / .env); local-only defaults.
\set ON_ERROR_STOP on
\set db_name `echo "${POSTGRES_DB:-myschool}"`
\set owner_user `echo "${MYSCHOOL_DB_OWNER_USER:-myschool_owner}"`
\set owner_password `echo "$MYSCHOOL_DB_OWNER_PASSWORD"`
\set app_user `echo "${MYSCHOOL_DB_APP_USER:-myschool_app}"`
\set app_password `echo "$MYSCHOOL_DB_APP_PASSWORD"`

CREATE ROLE :"owner_user" WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'owner_password';
CREATE ROLE :"app_user" WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'app_password';

-- PostgreSQL 15+: schema public is owned by pg_database_owner, i.e. by the database owner.
ALTER DATABASE :"db_name" OWNER TO :"owner_user";
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db_name" TO :"owner_user";
GRANT CONNECT ON DATABASE :"db_name" TO :"app_user";
