-- Runs once, on first start of an empty PostgreSQL volume.
-- Creates the Keycloak database and its owner. The password is a local-only default;
-- it must match KEYCLOAK_DB_PASSWORD in .env (see docker-compose.yml).
\set keycloak_password `echo "$KEYCLOAK_DB_PASSWORD"`
CREATE USER keycloak WITH PASSWORD :'keycloak_password';
CREATE DATABASE keycloak OWNER keycloak;
