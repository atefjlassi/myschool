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

-- F-102 (design 3.6, Gate 2 Q9): the prototype's sample families and students in Les Oliviers (one
-- establishment in this seed, so every student is in it). Invented names; invented phones in the
-- +216 20 000 1xx range [VERIFY not real numbers] plus one foreign number. 10 families (f1 and f3 with 2
-- guardians), 12 students 00001..00012 (00008 and 00012 archived), next matricule 00013. El Amal: nothing.
INSERT INTO family (id, tenant_id, address_text) VALUES
    ('0193b1c2-7a00-7000-8000-000000000a01', '0193b1c2-7a00-7000-8000-00000000000a', '12 rue des Jasmins, Cité El Ghazala, Ariana'),
    ('0193b1c2-7a00-7000-8000-000000000a02', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a03', '0193b1c2-7a00-7000-8000-00000000000a', 'Résidence Les Pins, appartement 4, Ennasr 2'),
    ('0193b1c2-7a00-7000-8000-000000000a04', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a05', '0193b1c2-7a00-7000-8000-00000000000a', 'نهج الحرية عدد 8، أريانة'),
    ('0193b1c2-7a00-7000-8000-000000000a06', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a07', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a08', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a09', '0193b1c2-7a00-7000-8000-00000000000a', NULL),
    ('0193b1c2-7a00-7000-8000-000000000a10', '0193b1c2-7a00-7000-8000-00000000000a', NULL)
ON CONFLICT DO NOTHING;

-- search_text / sort keys are recomputed below (placeholder ' ' on insert)
INSERT INTO guardian (id, tenant_id, family_id, last_name_fr, first_name_fr, last_name_ar, first_name_ar,
                      relationship, phone, email, is_primary, search_text, name_norm_version) VALUES
    ('0193b1c2-7a00-7000-8000-000000000b01', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a01',
     'Ben Salah', 'Mohamed', 'بن صالح', 'محمد', 'FATHER', '+21620000101', 'm.bensalah@example.tn', true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b02', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a01',
     'Trabelsi', 'Amel', 'الطرابلسي', 'أمل', 'MOTHER', '+21620000102', NULL, false, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b03', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a02',
     'Gharbi', 'Karim', 'الغربي', 'كريم', 'FATHER', '+21620000103', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b04', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a03',
     'Hammami', 'Sami', 'الحمامي', 'سامي', 'FATHER', '+33600000104', 'sami.hammami@example.fr', false, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b05', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a03',
     'Ayari', 'Ines', 'العياري', 'إيناس', 'MOTHER', '+21620000105', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b06', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a04',
     'Mansouri', 'Hela', NULL, NULL, 'MOTHER', '+21620000106', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b07', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a05',
     NULL, NULL, 'الزواري', 'نبيل', 'FATHER', '+21620000107', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b08', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a06',
     'Dridi', 'Riadh', 'الدريدي', 'رياض', 'FATHER', '+21620000108', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b09', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a07',
     'Sassi', 'Olfa', 'الساسي', 'ألفة', 'MOTHER', '+21620000109', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b10', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a08',
     'Ferchichi', 'Mourad', 'الفرشيشي', 'مراد', 'FATHER', '+21620000110', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b11', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a09',
     'Chaabane', 'Sonia', 'شعبان', 'سنية', 'MOTHER', '+21620000111', NULL, true, ' ', 1),
    ('0193b1c2-7a00-7000-8000-000000000b12', '0193b1c2-7a00-7000-8000-00000000000a', '0193b1c2-7a00-7000-8000-000000000a10',
     'Bouslama', 'Walid', 'بوسلامة', 'وليد', 'FATHER', '+21620000112', NULL, true, ' ', 1)
ON CONFLICT DO NOTHING;

INSERT INTO student (id, tenant_id, family_id, establishment_id, matricule, last_name_fr, first_name_fr,
                     last_name_ar, first_name_ar, birth_date, gender, notes, status, archived_on, archive_reason,
                     search_text, name_norm_version)
SELECT s.id::uuid, '0193b1c2-7a00-7000-8000-00000000000a'::uuid, s.family_id::uuid,
       '0193b1c2-7a00-7000-8000-000000000501'::uuid, s.matricule, s.lnfr, s.fnfr, s.lnar, s.fnar,
       s.birth_date::date, s.gender, s.notes, s.status, s.archived_on::date, s.archive_reason, ' ', 1
  FROM (VALUES
    ('0193b1c2-7a00-7000-8000-000000000c01', '0193b1c2-7a00-7000-8000-000000000a01', '00001', 'Ben Salah', 'Yassine', 'بن صالح', 'ياسين', '2016-03-14', 'MALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c02', '0193b1c2-7a00-7000-8000-000000000a01', '00002', 'Ben Salah', 'Mariem', 'بن صالح', 'مريم', '2013-09-02', 'FEMALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c03', '0193b1c2-7a00-7000-8000-000000000a02', '00003', 'Gharbi', 'Ahmed', 'الغربي', 'أحمد', '2017-01-20', 'MALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c04', '0193b1c2-7a00-7000-8000-000000000a02', '00004', 'Gharbi', 'Lina', 'الغربي', 'لينا', '2019-05-11', 'FEMALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c05', '0193b1c2-7a00-7000-8000-000000000a03', '00005', 'Hammami', 'Selim', 'الحمامي', 'سليم', '2015-10-03', 'MALE', 'Arrivé en cours d''année (novembre 2026).', 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c06', '0193b1c2-7a00-7000-8000-000000000a04', '00006', 'Mansouri', 'Adam', NULL, NULL, '2018-11-30', 'MALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c07', '0193b1c2-7a00-7000-8000-000000000a05', '00007', NULL, NULL, 'الزواري', 'سلمى', NULL, 'FEMALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c08', '0193b1c2-7a00-7000-8000-000000000a06', '00008', 'Dridi', 'Nour', 'الدريدي', 'نور', '2015-06-08', 'FEMALE', NULL, 'ARCHIVED', '2026-11-15', 'LEFT'),
    ('0193b1c2-7a00-7000-8000-000000000c09', '0193b1c2-7a00-7000-8000-000000000a07', '00009', 'Sassi', 'Aziz', 'الساسي', 'عزيز', '2012-04-22', 'MALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c10', '0193b1c2-7a00-7000-8000-000000000a07', '00010', 'Sassi', 'Eya', 'الساسي', 'آية', '2018-02-09', 'FEMALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c11', '0193b1c2-7a00-7000-8000-000000000a08', '00011', 'Ferchichi', 'Rayen', 'الفرشيشي', 'ريان', '2014-02-17', 'MALE', NULL, 'ACTIVE', NULL, NULL),
    ('0193b1c2-7a00-7000-8000-000000000c12', '0193b1c2-7a00-7000-8000-000000000a09', '00012', 'Chaabane', 'Malek', 'شعبان', 'مالك', '2011-12-01', 'MALE', NULL, 'ARCHIVED', '2026-10-01', 'TRANSFERRED')
  ) AS s(id, family_id, matricule, lnfr, fnfr, lnar, fnar, birth_date, gender, notes, status, archived_on, archive_reason)
ON CONFLICT DO NOTHING;

-- Same rules as student.internal.domain.NameNormalizer.fold (version 1); LocalSeedIT compares both.
CREATE OR REPLACE FUNCTION pg_temp.f102_fold(t text) RETURNS text
    LANGUAGE sql IMMUTABLE AS
$$
SELECT btrim(regexp_replace(
           translate(
               replace(replace(replace(lower(
                   translate(
                       regexp_replace(normalize(coalesce(t, ''), NFD),
                                      '[\u0300-\u036f\u064b-\u065f\u0670\u06d6-\u06ed\u0640]', '', 'g'),
                       'ٱةىیک', 'اهييك')),
                   'œ', 'oe'), 'æ', 'ae'), 'ß', 'ss'),
               '''-', ' '),
           '\s+', ' ', 'g'))
$$;

CREATE OR REPLACE FUNCTION pg_temp.f102_key(last_name text, first_name text) RETURNS text
    LANGUAGE sql IMMUTABLE AS
$$
SELECT CASE WHEN last_name IS NOT NULL AND first_name IS NOT NULL
            THEN replace(pg_temp.f102_fold(last_name), ' ', '') || '|' || replace(pg_temp.f102_fold(first_name), ' ', '')
       END
$$;

CREATE OR REPLACE FUNCTION pg_temp.f102_sort(last_name text, first_name text) RETURNS text
    LANGUAGE sql IMMUTABLE AS
$$
SELECT CASE WHEN last_name IS NOT NULL AND first_name IS NOT NULL
            THEN pg_temp.f102_fold(last_name) || ' ' || pg_temp.f102_fold(first_name)
       END
$$;

UPDATE guardian
   SET search_text = ' ' || pg_temp.f102_fold(concat_ws(' ', last_name_fr, first_name_fr, last_name_ar, first_name_ar)) || ' ',
       sort_key_fr = pg_temp.f102_sort(last_name_fr, first_name_fr),
       sort_key_ar = pg_temp.f102_sort(last_name_ar, first_name_ar),
       name_norm_version = 1
 WHERE tenant_id = '0193b1c2-7a00-7000-8000-00000000000a';

UPDATE student
   SET search_text = ' ' || pg_temp.f102_fold(concat_ws(' ', last_name_fr, first_name_fr, last_name_ar, first_name_ar)) || ' ',
       name_key_fr = pg_temp.f102_key(last_name_fr, first_name_fr),
       name_key_ar = pg_temp.f102_key(last_name_ar, first_name_ar),
       sort_key_fr = pg_temp.f102_sort(last_name_fr, first_name_fr),
       sort_key_ar = pg_temp.f102_sort(last_name_ar, first_name_ar),
       name_norm_version = 1
 WHERE tenant_id = '0193b1c2-7a00-7000-8000-00000000000a';

INSERT INTO used_matricule (tenant_id, matricule_key, student_id)
SELECT tenant_id, upper(matricule), id FROM student WHERE tenant_id = '0193b1c2-7a00-7000-8000-00000000000a'
ON CONFLICT DO NOTHING;

INSERT INTO student_numbering (tenant_id, next_number) VALUES ('0193b1c2-7a00-7000-8000-00000000000a', 13)
ON CONFLICT DO NOTHING;

-- F-111: a teacher is always in one school. teacher.a@ teaches 5B1 and 7B1 at Les Oliviers. teacher.b@ keeps an access
-- without a school (El Amal has none yet): it opens nothing, so they see the page without a class. Only what still
-- exists is used: a database changed by hand must not stop the application from starting.
UPDATE membership m
   SET establishment_id = e.id
  FROM establishment e
 WHERE m.id = '0193b1c2-7a00-7000-8000-000000000303'
   AND m.establishment_id IS NULL
   AND m.status = 'ACTIVE'
   AND e.id = '0193b1c2-7a00-7000-8000-000000000501';

INSERT INTO teacher_class (id, tenant_id, user_id, establishment_id, academic_year_id, school_class_id, from_date)
SELECT v.id::uuid, c.tenant_id, m.user_id, c.establishment_id, c.academic_year_id, c.id, DATE '2026-09-15'
  FROM (VALUES ('0193b1c2-7a00-7000-8000-000000000f01', '0193b1c2-7a00-7000-8001-000000000808'),
               ('0193b1c2-7a00-7000-8000-000000000f02', '0193b1c2-7a00-7000-8001-000000000810')) AS v(id, class_id)
  JOIN school_class c ON c.id = v.class_id::uuid AND c.active
  JOIN membership m ON m.id = '0193b1c2-7a00-7000-8000-000000000303'
                   AND m.status = 'ACTIVE'
                   AND m.establishment_id = c.establishment_id
ON CONFLICT DO NOTHING;

-- F-201: 7B of Les Oliviers has the usual subjects, the other levels are empty (to try "Remplir"). Only when 7B has
-- none yet: this file runs again after each change, and must not touch what was typed by hand.
-- The keys are those of TextFolding (LocalSeedIT compares them).
INSERT INTO subject (tenant_id, establishment_id, catalog_subject_id, name_fr, name_ar, name_fr_key, name_ar_key)
SELECT o.tenant_id, o.establishment_id, s.id, s.label_fr, s.label_ar,
       lower(translate(s.label_fr, 'ÉÈÊÀÂÇÎÔÛéèêàâçîôû', 'EEEAACIOUeeeaaciou')),
       translate(s.label_ar, 'أإآةىؤئ', 'اااهيوي')
  FROM offered_level o
  JOIN catalog_level_subject u ON u.level_id = o.catalog_level_id AND u.section_id IS NOT DISTINCT FROM o.catalog_section_id
  JOIN catalog_subject s ON s.id = u.subject_id
 WHERE o.id = '0193b1c2-7a00-7000-8000-000000000710'
   AND NOT EXISTS (SELECT 1 FROM level_subject l WHERE l.offered_level_id = o.id)
ON CONFLICT DO NOTHING;

INSERT INTO level_subject (tenant_id, establishment_id, academic_year_id, offered_level_id, subject_id, counted,
                           coefficient, sort_order)
SELECT o.tenant_id, o.establishment_id, o.academic_year_id, o.id, s.id, true, u.coefficient, u.sort_order
  FROM offered_level o
  JOIN catalog_level_subject u ON u.level_id = o.catalog_level_id AND u.section_id IS NOT DISTINCT FROM o.catalog_section_id
  JOIN subject s ON s.tenant_id = o.tenant_id AND s.establishment_id = o.establishment_id
                AND s.catalog_subject_id = u.subject_id
 WHERE o.id = '0193b1c2-7a00-7000-8000-000000000710'
   AND NOT EXISTS (SELECT 1 FROM level_subject l WHERE l.offered_level_id = o.id)
ON CONFLICT DO NOTHING;

-- teacher.a@ gives Mathématiques and Informatique in 7B1; nothing is said yet for 5B1.
INSERT INTO teacher_class_subject (tenant_id, teacher_class_id, school_class_id, offered_level_id, level_subject_id,
                                   from_date)
SELECT t.tenant_id, t.id, t.school_class_id, l.offered_level_id, l.id, t.from_date
  FROM teacher_class t
  JOIN school_class c ON c.id = t.school_class_id
  JOIN level_subject l ON l.offered_level_id = c.offered_level_id AND l.active
  JOIN subject s ON s.id = l.subject_id
  JOIN catalog_subject u ON u.id = s.catalog_subject_id AND u.code IN ('MATHEMATICS', 'COMPUTING')
 WHERE t.id = '0193b1c2-7a00-7000-8000-000000000f02'
   AND t.to_date IS NULL
   AND NOT EXISTS (SELECT 1 FROM teacher_class_subject x WHERE x.teacher_class_id = t.id)
ON CONFLICT DO NOTHING;
