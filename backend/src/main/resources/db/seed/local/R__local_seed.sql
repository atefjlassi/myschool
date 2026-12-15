-- F-002 AC-14: local development seed. Loaded ONLY by the `local` profile
-- (application-local.yml adds classpath:db/seed/local to spring.flyway.locations). Never in other environments.
--
-- keycloak_sub values are the fixed user ids of docker/keycloak/myschool-users-0.json.
-- Dev passwords: README (dev-only).
--
-- FORCE RLS also applies to the owner role: bypass for this script's transaction only
-- (Flyway runs each migration in its own transaction; is_local = true ends with it).
SELECT set_config('app.platform', 'on', true);

INSERT INTO organization (id, legal_name_fr, legal_name_ar, status) VALUES
    ('0193b1c2-7a00-7000-8000-00000000000a', 'École Les Oliviers', 'مدرسة الزياتين', 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-00000000000b', 'École El Amal', 'مدرسة الأمل', 'ACTIVE')
ON CONFLICT DO NOTHING;

INSERT INTO app_user (id, keycloak_sub, email, display_name, preferred_locale) VALUES
    ('0193b1c2-7a00-7000-8000-000000000201', '0193b1c2-7a00-7000-8000-000000000101', 'admin@myschool.local', 'Admin Plateforme', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000202', '0193b1c2-7a00-7000-8000-000000000102', 'owner.a@myschool.local', 'Sami Trabelsi', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000203', '0193b1c2-7a00-7000-8000-000000000103', 'secretary.b@myschool.local', 'Leila Mansour', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000204', '0193b1c2-7a00-7000-8000-000000000104', 'teacher@myschool.local', 'Karim Haddad', 'ar')
ON CONFLICT DO NOTHING;

-- admin@myschool.local has no membership (PLATFORM_ADMIN comes from the Keycloak realm role).
INSERT INTO membership (id, tenant_id, user_id, role, establishment_id, status) VALUES
    ('0193b1c2-7a00-7000-8000-000000000301', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000202', 'OWNER', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000302', '0193b1c2-7a00-7000-8000-00000000000b', '0193b1c2-7a00-7000-8000-000000000203', 'SECRETARY', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000303', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000204', 'TEACHER', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000304', '0193b1c2-7a00-7000-8000-00000000000b', '0193b1c2-7a00-7000-8000-000000000204', 'TEACHER', NULL, 'ACTIVE')
ON CONFLICT DO NOTHING;
