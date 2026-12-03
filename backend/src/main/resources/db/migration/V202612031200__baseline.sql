-- F-001 baseline: empty schema marker.
-- Real tables start in F-002 (multi-tenancy) / F-004 (platform console).
-- Intentionally needs no privileges (e.g. ownership of schema public), so it runs on
-- managed databases where the application user does not own the database.
SELECT 1;
