-- F-002 AC-14: local development seed. Loaded ONLY by the `local` profile
-- (application-local.yml adds classpath:db/seed/local to spring.flyway.locations). Never in other environments.
--
-- keycloak_sub values are the fixed user ids of docker/keycloak/myschool-users-0.json.
-- Dev passwords: README (dev-only).
--
-- FORCE RLS also applies to the owner role: bypass for this script's transaction only
-- (Flyway runs each migration in its own transaction; is_local = true ends with it).
SELECT set_config('app.platform', 'on', true);

-- F-004: slug, phone and plan are required (V202612161010). Existing dev rows (backfilled with
-- 'org-<id>' slugs) get the readable slugs and plan below. Les Oliviers expires in 10 days: owner.a
-- sees the expiry banner (AC-11).
INSERT INTO organization (id, slug, legal_name_fr, legal_name_ar, status, phone, plan_max_students, plan_expires_on) VALUES
    ('0193b1c2-7a00-7000-8000-00000000000a', 'les-oliviers', 'École Les Oliviers', 'مدرسة الزياتين', 'ACTIVE',
     '+21671000001', 300, current_date + 10),
    ('0193b1c2-7a00-7000-8000-00000000000b', 'el-amal', 'École El Amal', 'مدرسة الأمل', 'ACTIVE',
     '+21671000002', 150, DATE '2027-09-30')
ON CONFLICT DO NOTHING;

UPDATE organization SET slug = 'les-oliviers', phone = '+21671000001', plan_max_students = 300,
                        plan_expires_on = current_date + 10
 WHERE id = '0193b1c2-7a00-7000-8000-00000000000a' AND slug LIKE 'org-%';
UPDATE organization SET slug = 'el-amal', phone = '+21671000002', plan_max_students = 150,
                        plan_expires_on = DATE '2027-09-30'
 WHERE id = '0193b1c2-7a00-7000-8000-00000000000b' AND slug LIKE 'org-%';

INSERT INTO app_user (id, keycloak_sub, email, display_name, preferred_locale) VALUES
    ('0193b1c2-7a00-7000-8000-000000000201', '0193b1c2-7a00-7000-8000-000000000101', 'admin@myschool.local', 'Admin Plateforme', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000202', '0193b1c2-7a00-7000-8000-000000000102', 'owner.a@myschool.local', 'Sami Trabelsi', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000203', '0193b1c2-7a00-7000-8000-000000000103', 'secretary.b@myschool.local', 'Leila Mansour', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000204', '0193b1c2-7a00-7000-8000-000000000104', 'teacher.a@myschool.local', 'Karim Haddad', 'ar'),
    ('0193b1c2-7a00-7000-8000-000000000205', '0193b1c2-7a00-7000-8000-000000000105', 'teacher.b@myschool.local', 'Nour Ben Salah', 'fr'),
    ('0193b1c2-7a00-7000-8000-000000000206', '0193b1c2-7a00-7000-8000-000000000106', 'parent@myschool.local', 'Mounir Gharbi', 'fr')
ON CONFLICT DO NOTHING;

-- F-006: teacher@ became teacher.a@ (ON CONFLICT DO NOTHING keeps old values; UserProvisioner also
-- overwrites the email from the token).
UPDATE app_user SET email = 'teacher.a@myschool.local' WHERE id = '0193b1c2-7a00-7000-8000-000000000204';

-- admin@myschool.local has no membership (PLATFORM_ADMIN comes from the Keycloak realm role).
INSERT INTO membership (id, tenant_id, user_id, role, establishment_id, status) VALUES
    ('0193b1c2-7a00-7000-8000-000000000301', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000202', 'OWNER', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000302', '0193b1c2-7a00-7000-8000-00000000000b', '0193b1c2-7a00-7000-8000-000000000203', 'SECRETARY', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000303', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000204', 'TEACHER', NULL, 'ACTIVE'),
    -- F-006: teacher.b TEACHER @B only; parent PARENT @A and @B (family-only account keeps the switcher)
    ('0193b1c2-7a00-7000-8000-000000000305', '0193b1c2-7a00-7000-8000-00000000000b', '0193b1c2-7a00-7000-8000-000000000205', 'TEACHER', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000306', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000206', 'PARENT', NULL, 'ACTIVE'),
    ('0193b1c2-7a00-7000-8000-000000000307', '0193b1c2-7a00-7000-8000-00000000000b', '0193b1c2-7a00-7000-8000-000000000206', 'PARENT', NULL, 'ACTIVE')
ON CONFLICT DO NOTHING;

-- F-004: one pending OWNER invitation for El Amal, sent to an address with no Keycloak account yet
-- (exercises the account-setup flow). LOCAL ONLY fixed dev token (README):
--   http://localhost:3000/fr/invitations/dev-only-invitation-token-el-amal-owner-b00
-- Only its SHA-256 is stored, like every invitation. Valid one year from seeding (dev convenience).
INSERT INTO invitation (id, tenant_id, email, role, language, token_hash, status, expires_at, sent_count, last_sent_at) VALUES
    ('0193b1c2-7a00-7000-8000-000000000401', '0193b1c2-7a00-7000-8000-00000000000b', 'owner.b@myschool.local',
     'OWNER', 'fr', 'a2cc54e1a94e2fa01a4553bc59184c8badcf51922b5c0ecd22ce55c63da992ef', 'PENDING',
     now() + interval '365 days', 1, now())
ON CONFLICT DO NOTHING;

-- F-101 (design 3.8, Gate 2 Q7): Les Oliviers is fully set up, so owner.a's existing flows are not
-- redirected to the wizard: 1 establishment (primary + preparatory), year 2026-2027 with 3 terms,
-- offered levels 1B..9B copied from catalog release 1, 2 classes per level, Cantine + Transport, every
-- setup step + DONE completed. El Amal has nothing: the owner.b invitation leads to an empty wizard.
INSERT INTO establishment (id, tenant_id, name_fr, name_ar, cycles, address_fr, address_ar, phone,
                           director_name_fr, director_name_ar) VALUES
    ('0193b1c2-7a00-7000-8000-000000000501', '0193b1c2-7a00-7000-8000-00000000000a',
     'École Les Oliviers', 'مدرسة الزياتين', ARRAY['PRIMARY', 'PREPARATORY']::varchar[],
     '12 rue des Oliviers, Tunis', '12 نهج الزياتين، تونس', '+21671000011',
     'Sami Trabelsi', 'سامي الطرابلسي')
ON CONFLICT DO NOTHING;

INSERT INTO academic_year (id, tenant_id, establishment_id, label, start_date, end_date) VALUES
    ('0193b1c2-7a00-7000-8000-000000000601', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', '2026-2027', DATE '2026-09-15', DATE '2027-06-30')
ON CONFLICT DO NOTHING;

INSERT INTO term (id, tenant_id, establishment_id, academic_year_id, ordinal, start_date, end_date) VALUES
    ('0193b1c2-7a00-7000-8000-000000000611', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', '0193b1c2-7a00-7000-8000-000000000601', 1,
     DATE '2026-09-15', DATE '2026-12-19'),
    ('0193b1c2-7a00-7000-8000-000000000612', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', '0193b1c2-7a00-7000-8000-000000000601', 2,
     DATE '2027-01-04', DATE '2027-03-13'),
    ('0193b1c2-7a00-7000-8000-000000000613', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', '0193b1c2-7a00-7000-8000-000000000601', 3,
     DATE '2027-03-29', DATE '2027-06-30')
ON CONFLICT DO NOTHING;

-- Offered levels 1B..9B: catalog sort_order 4..12 gives ids ...0704..0712
INSERT INTO offered_level (id, tenant_id, establishment_id, academic_year_id, catalog_level_id, catalog_version,
                           label_fr, label_ar, short_code, sort_order)
SELECT ('0193b1c2-7a00-7000-8000-0000000007' || lpad(l.sort_order::text, 2, '0'))::uuid,
       '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000501',
       '0193b1c2-7a00-7000-8000-000000000601', l.id, 1, l.label_fr, l.label_ar, l.short_code, l.sort_order * 100
  FROM catalog_level l
 WHERE l.code IN ('PRIMARY_1', 'PRIMARY_2', 'PRIMARY_3', 'PRIMARY_4', 'PRIMARY_5', 'PRIMARY_6',
                  'PREPARATORY_7', 'PREPARATORY_8', 'PREPARATORY_9')
ON CONFLICT DO NOTHING;

-- 2 classes per level: {code}{n}, e.g. 1B1, 1B2
INSERT INTO school_class (id, tenant_id, establishment_id, academic_year_id, offered_level_id, name, capacity)
SELECT ('0193b1c2-7a00-7000-800' || n || '-0000000008' || lpad((o.sort_order / 100)::text, 2, '0'))::uuid,
       o.tenant_id, o.establishment_id, o.academic_year_id, o.id, o.short_code || n, 30
  FROM offered_level o
 CROSS JOIN (VALUES (1), (2)) AS c(n)
 WHERE o.academic_year_id = '0193b1c2-7a00-7000-8000-000000000601'
ON CONFLICT DO NOTHING;

INSERT INTO school_service (id, tenant_id, establishment_id, type, name_fr, name_ar, sort_order) VALUES
    ('0193b1c2-7a00-7000-8000-000000000901', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', 'CANTEEN', 'Cantine', 'المطعم المدرسي', 1),
    ('0193b1c2-7a00-7000-8000-000000000902', '0193b1c2-7a00-7000-8000-00000000000a',
     '0193b1c2-7a00-7000-8000-000000000501', 'TRANSPORT', 'Transport', 'النقل المدرسي', 2)
ON CONFLICT DO NOTHING;

INSERT INTO setup_progress (tenant_id, establishment_id, step, completed_at, completed_by)
SELECT '0193b1c2-7a00-7000-8000-00000000000a'::uuid, s.establishment_id, s.step, now(),
       '0193b1c2-7a00-7000-8000-000000000202'::uuid
  FROM (VALUES (NULL::uuid, 'ORGANIZATION'),
               (NULL::uuid, 'ESTABLISHMENTS'),
               ('0193b1c2-7a00-7000-8000-000000000501'::uuid, 'ACADEMIC_YEAR'),
               ('0193b1c2-7a00-7000-8000-000000000501'::uuid, 'LEVELS'),
               ('0193b1c2-7a00-7000-8000-000000000501'::uuid, 'CLASSES'),
               ('0193b1c2-7a00-7000-8000-000000000501'::uuid, 'SERVICES'),
               (NULL::uuid, 'DONE')) AS s(establishment_id, step)
ON CONFLICT DO NOTHING;
