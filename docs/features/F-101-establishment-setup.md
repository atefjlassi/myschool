# F-101 — Establishments & academic structure: setup wizard

- **Release:** R1
- **Status:** approved (2026-12-03) · constraints and design added 2026-12-17 · **design approved (Gate 2, 2026-12-17)**
- **Modules:** `platform` (catalog), `academic`
- **Roles:** `OWNER` (all establishments), `DIRECTOR` (own establishment, steps 3–6)

## Why
A new customer must go from "account created" to "ready to import students" in under an hour, without typing the whole Tunisian curriculum. The structure set here (establishments, year, levels, classes, services) is the skeleton every other feature hangs on.

## User stories
- As an owner, I'm guided through setup the first time I log in, and can stop and resume later.
- As an owner, I describe my organization and establishments once, so receipts and documents carry the right header.
- As an owner/director, I pick the levels and sections I offer from the national template instead of typing them.
- As an owner/director, I create my classes in bulk ("7ème année: 3 classes").
- As an owner/director, I declare the services I sell (cantine, transport, garderie…), priced later in F-104.

## Wizard steps
1. **Organization** — legal name FR/AR, tax ID, logo, address, phones (prefilled from F-004).
2. **Establishments** — one or more: name FR/AR, cycles offered, address, phone, director name, authorization number (optional), document header preview.
3. **Academic year** — per establishment: label (2026-2027), start/end dates, 3 trimesters with dates. "Copy from establishment X".
4. **Levels & sections** — catalog levels of the chosen cycles pre-ticked; untick what's not offered; sections for 2ème–4ème secondaire.
5. **Classes** — per offered level: count + naming pattern (default `{level}{section}{n}`, e.g. `7B1`, `4M2`), optional capacity; editable list after generation.
6. **Services** — pick from suggestions (Cantine, Transport, Garderie, Étude, Club) or custom; name FR/AR.
7. **Done** — checklist with next actions: invite staff (F-107), import students (F-109).

## Acceptance criteria
- **AC-1** Given an owner logs in and setup is incomplete, then they land on the wizard at the first incomplete step; each step is saved on "Next"; they can leave and resume.
- **AC-2** An establishment requires name FR and at least one cycle; name AR is required before any document is printed (warn, don't block).
- **AC-3** Given establishments ≥ 2, step 3 offers "copy academic year from…"; copied dates are editable.
- **AC-4** Academic year: end > start; exactly 3 terms, contiguous or with gaps, non-overlapping, inside the year. Violations return field-level errors.
- **AC-5** Given cycles chosen in step 2, step 4 pre-ticks all catalog levels of those cycles; saving creates `OfferedLevel` copies with a `templateRef` to the catalog entry.
- **AC-6** For 2ème–4ème année secondaire, at least one section must be ticked per offered level.
- **AC-7** Bulk class creation generates names from the pattern, rejects duplicates within the same establishment+year (`409 class.duplicateName`), and allows renaming/deleting each generated class before and after saving.
- **AC-8** A class, offered level or service cannot be deleted once referenced (enrollment, subscription); the UI offers "deactivate" instead.
- **AC-9** After the wizard, every step's data is editable from Settings pages with the same validations.
- **AC-10** A `DIRECTOR` can only see/edit their own establishment(s); only `OWNER` can create establishments or edit organization info.
- **AC-11** Everything (forms, catalog labels) is displayed in FR and AR; switching language keeps the wizard state.
- **AC-12** Tenant isolation: catalog is shared read-only; all copied data is tenant-owned and invisible to other tenants.

### Amendment: settings and setup wizard (UI redesign step 4, approved 2026-12-22)
Screens approved in `docs/design/ui-redesign/`. Contract drafted in `docs/api/openapi.yaml`, additions only.

- **AC-1a** (replaces the forced redirect of AC-1) The wizard has "Terminer plus tard" on every step. Home no longer redirects: it shows a card with the steps done, the next step and "Reprendre la configuration". Accepting the first invitation still opens the wizard. A DIRECTOR sees the card for the steps of their own establishments.
- **AC-3a** The dates of a new academic year are pre-filled and editable: from the establishment configured before it when there is one, otherwise from the published national calendar of that year. "Revenir aux dates habituelles" restores the national ones. A year without a published calendar gets 15 September and 30 June, with empty terms.
- **AC-3b** National calendars are reference data (catalog, one entry per school year), added by a catalog release, never in code.
- **AC-7a** The wizard creates the classes of all levels from one table (number and capacity per level) in one request: all or nothing.
- **AC-8a** In Settings, unticking a level that has classes deactivates it with its classes (after a confirmation); a level without classes is removed. F-103 AC-17 will refuse it while the level has active pupils.
- **AC-8b** (2026-12-29, IMP-003) In Settings, a changed level row is marked "Non enregistré" and has its own "Enregistrer" and "Annuler"; a level is saved with its sections, and without what is not saved in the other rows, which stay on the screen. A bar at the bottom, always visible, says how many changes are not saved and saves them all. Leaving the page asks first. The setup wizard does not change.
- **AC-13** One rule for the current school year everywhere (home, wizard, settings, later enrollment): the year containing today; otherwise the next one to start; otherwise the most recent. This changes design §6.2, which preferred the previous year.

## Reference catalog (Tunisia) — accepted as below; labels can be corrected later via a new `catalogVersion`
| Cycle | Levels |
|---|---|
| Préscolaire | Petite section (3 ans), Moyenne section (4 ans), Grande section / Année préparatoire (5 ans) |
| Primaire | 1ère → 6ème année de base |
| Préparatoire (collège) | 7ème → 9ème année de base |
| Secondaire | 1ère année secondaire (tronc commun); 2ème: Lettres, Sciences, Économie et services, Technologies de l'informatique; 3ème/4ème: Lettres, Mathématiques, Sciences expérimentales, Sciences techniques, Sciences de l'informatique, Économie et gestion, Sport |

Subjects and coefficients are part of the catalog but are **used in R2**; F-101 copies only levels and sections.

## Data
Catalog (no tenant): `CatalogCycle`, `CatalogLevel`, `CatalogSection`, `catalogVersion`.
Tenant-owned: `Establishment`, `AcademicYear`, `Term`, `OfferedLevel(levelRef, sectionRef, labelFr, labelAr, active)`, `SchoolClass(name, capacity, active)`, `Service(nameFr, nameAr, type, active)`, `SetupProgress(step, completedAt)`.

## Out of scope
Prices and fee plans (F-104), staff invitations (F-107), subjects & coefficients (R2), yearly rollover (F-108), timetables.

## Decisions
1. Step 2 asks "Same director and receipt book for all cycles?" — yes (default) creates one establishment with several cycles; no creates one establishment per cycle.
2. Preschool-only customers are supported with levels by age only; no preschool-specific features in R1.

## Constraints from F-002/F-004/F-006 (2026-12-17)
This spec was approved before F-002, F-004 and F-006 were built. The following assumptions change. The design below applies them.

1. **The organization already exists and the platform owns it.** `organization` (module `platform`, no `tenant_id`, no RLS) already has `legal_name_fr/ar`, `tax_id`, `phone`, `email`, `address_fr/ar`, `slug`, `plan_*` and `status`. The platform admin edits them (`PATCH /api/v1/platform/organizations/{id}`, F-004 §5.1). Step 1 therefore **edits** existing data and does not create any. The owner gets a tenant endpoint (`/api/v1/organization`, scoped by the token's tenant) that can change only the legal/contact subset. `slug`, `plan*` and `status` stay platform-only. Both endpoints share the same `version` (optimistic lock). For whether `legalNameFr` is owner-editable, see Gate 2 Q2.
2. **Logo: there is no file storage.** F-004 deferred the logo "to F-101". F-101 still has no storage design, and uploads by tenants need sanitising (image re-encoding, no SVG, size limits). Proposal: **defer the logo again**, to the first feature that prints a document (F-105 receipts), together with a file-storage ADR. Step 1 drops the logo field. The step 2 header preview shows a neutral logo placeholder. See Gate 2 Q3.
3. **Bilingual director name.** Non-negotiable 4 requires the director name printed on documents to be FR + AR: `directorNameFr`, `directorNameAr`.
4. **Establishment-scoped memberships.** `membership.establishment_id` exists, but nothing enforces it ("FK added by F-101", F-002 §3.4). The authorities (`ROLE_<role>`) ignore it, although `Grant(role, establishmentId)` already carries it. F-101 adds:
   - the FK (composite with `tenant_id`, §3.3);
   - a cross-module establishment-scope check (§4). This is new and is recorded in a proposed ADR-0014 (Gate 2 Q1).

   F-101 creates no `DIRECTOR` membership. The console invites only `OWNER`, and staff invitations come with F-107. Until F-107, AC-10 is exercised by tests only (ITs, the stub e2e).
5. **Setup entry.** Since F-004, invitation acceptance redirects an `OWNER` to `/{locale}/setup`, which is a placeholder page. F-101 replaces it with the wizard. AC-1 ("lands on the wizard") also needs a redirect from the home page while setup is incomplete (§8.3). The `/auth/callback` landing goes through the home page.
6. **Suspended or archived organizations** already block writes and access through `TenantResolutionFilter` (F-004 AC-8/AC-9). Every wizard write is a `POST`, `PUT`, `PATCH` or `DELETE`, so it is covered without new code.
7. **Plan limits do not apply.** `planMaxStudents` counts students (F-102/F-103). F-101 creates none, and nothing in the plan limits establishments or classes.
8. **One account per organization (ADR-0013)** does not apply: F-101 writes no membership.
9. **Audit (ADR-0010).** `audit_event` exists, and tenant users cannot read it (tenant-facing audit is F-005). No minors' data is involved yet. The design audits only organization/establishment changes and setup completion (§9).
10. **Design system (ADR-0012).** The UI uses TailAdmin tokens, Base UI `render` (never `asChild`) and the existing `components/ui` set (`button`, `badge`, `dialog`, `field`, `input`, `label`, `native-select`). F-101 adds `checkbox`, `table` and a feature-level stepper.
11. **Spec corrections found while designing:**
    - **Modules line.** The catalog belongs in `academic`, not `platform`. This matches `backend/CLAUDE.md` (`academic` owns cycles, levels and sections). Establishments stay in `platform` (§1).
    - **Data line.** It omits the parent links. `OfferedLevel` belongs to an `AcademicYear` (ADR-0005, glossary "offers this year"). `SchoolClass` belongs to an `OfferedLevel`. `Service` belongs to an `Establishment`. A `Term` has an ordinal.
    - **AC-7.** The scope "same establishment+year" is simply "same academic year", because a year belongs to one establishment.
    - **AC-8.** In F-101 the only real reference is `OfferedLevel ← SchoolClass`. Enrollment (F-103) and subscription (F-104) protect classes and services through foreign keys when they arrive.
    - **AC-2.** "Name AR is required before any document is printed": F-101 only warns. Blocking belongs to the printing features (F-105).
    - **Class naming pattern.** `{level}{section}{n}` becomes `{code}{n}`, where `{code}` is the offered level's short code (`7B`, `4M`). The generated names are the same, and the short code stays editable (§7.5).
    - **Subjects/coefficients** are not seeded in F-101. F-201 adds them with its own catalog release (§2.2).
    - **Three trimesters** match the 2025-2026 national calendar (base and secondary). The term count stays a configuration property (§6.2).

## Design

Architect, 2026-12-17. Status: **draft for Gate 2**. This section defines the contract to add to `docs/api/openapi.yaml` after Gate 2 (§10). No ADR has been written yet; ADR-0014 is proposed in Gate 2 Q1. Each item marked **[VERIFY]** must be proven by its named test, or checked by the person named, before the PR is merged.

### 1. Module placement and dependencies (ADR-0001)

| Module | Owns in F-101 | Public API added (root package) |
|---|---|---|
| `shared` | establishment-scope check (§4), `Role` (moved from `identity.internal.domain`), `PresentFieldsAdvice` (moved from `platform.internal.web`, needed by every module's PATCH) | `shared.security.Role`, `AccessGrant`, `AccessGrants`, `EstablishmentAccess` (bean `establishmentAccess`), `EstablishmentScope` |
| `platform` | `establishment`, `setup_progress`, the owner's organization profile endpoint | `EstablishmentApi` (`findSummary`, `findAll`, `exists`), `EstablishmentSummary`, `Cycle` enum, `SetupStep` enum, SPI `SetupStepRequirement` |
| `academic` | reference catalog (`catalog_*`), `academic_year`, `term`, `offered_level`, `school_class` | `AcademicStructureApi` (for F-103/F-109: `currentYear(establishmentId, date)`, `offeredLevels(yearId)`, `classes(yearId)`, `findClass(id)`), `ClassRef`, `OfferedLevelRef`, `AcademicYearRef` |
| `finance` | `school_service` (the "services" of step 6; priced in F-104) | `SchoolServiceApi.findActive(establishmentId)` (F-104) |
| `identity` | FK from `membership` to `establishment` (migration only); `CurrentUser` implements `shared.security.AccessGrants` | none |

**Why establishments stay in `platform`:** `backend/CLAUDE.md` assigns them there, and `identity` (membership FK, F-107 establishment-scoped invitations) and `academic`/`finance`/`student` all depend on them. `platform` is the only module everyone may depend on without a cycle. **Why the catalog is in `academic`:** it is curriculum (cycles → levels → sections, later subjects/coefficients in R2). `platform` does not need it: the establishment's `cycles` is the closed enum `platform.Cycle` (`PRESCHOOL`, `PRIMARY`, `PREPARATORY`, `SECONDARY`; fixed by law, not school-varying). `catalog_cycle.code` uses the same four values (CHECK + a test). **Why services are in `finance`:** they exist to be priced and subscribed (F-104, F-105); `academic` has no use for them (Gate 2 Q5).

**Explicit Modulith dependencies** (`@ApplicationModule(allowedDependencies = …)` added to each `package-info.java`; `ModularityTest` fails otherwise):
| Module | `allowedDependencies` |
|---|---|
| `shared` | OPEN (unchanged) |
| `platform` | `shared` |
| `identity` | `platform`, `shared` |
| `academic` | `platform`, `shared` |
| `finance` | `platform`, `shared` (F-104 will add `academic`, `student`) |
**[VERIFY]** in `ModularityTest` that naming the OPEN `shared` module is accepted/needed; if the build rejects it, omit `shared` from the lists.

**SPI instead of a cycle:** `platform` must check "academic year exists" before marking step `ACADEMIC_YEAR` complete (§5) but cannot depend on `academic`. `platform` declares `SetupStepRequirement { SetupStep step(); boolean isSatisfied(UUID establishmentId); }` and `academic` implements it for `ACADEMIC_YEAR`, `LEVELS`, `CLASSES` (pattern of F-004's `ActiveStudentCounts`). Steps without an implementation are always satisfiable (`SERVICES` may be empty).

**Events:** none. Every write is a synchronous user action within one module. Deleting an establishment is protected by foreign keys, not by events (§3.6). `SetupCompleted` is not published until a listener exists (`communication`, later).

### 2. Reference catalog (module `academic`; global, no `tenant_id`, no RLS; read-only for the app)

#### 2.1 Tables
| Table | Columns | Constraints |
|---|---|---|
| `catalog_release` | `version SMALLINT PK`, `released_on DATE`, `description VARCHAR(200)` | |
| `catalog_cycle` | `id UUID PK`, `code VARCHAR(20)`, `label_fr VARCHAR(120)`, `label_ar VARCHAR(120)`, `sort_order SMALLINT`, `catalog_version SMALLINT FK catalog_release` | `UNIQUE (code)`; `CHECK (code IN ('PRESCHOOL','PRIMARY','PREPARATORY','SECONDARY'))` |
| `catalog_level` | `id`, `cycle_id FK`, `code VARCHAR(30)`, `label_fr`, `label_ar`, `short_code VARCHAR(10)`, `section_mode VARCHAR(10)` (`NONE`\|`REQUIRED`), `sort_order SMALLINT` (global order), `catalog_version`, `retired_in SMALLINT NULL FK catalog_release` | `UNIQUE (code)` |
| `catalog_section` | `id`, `code VARCHAR(30)`, `label_fr`, `label_ar`, `short_code VARCHAR(10)`, `catalog_version` | `UNIQUE (code)` |
| `catalog_level_section` | `level_id FK`, `section_id FK`, `sort_order SMALLINT` | `PK (level_id, section_id)` |

- All labels are `NOT NULL` in FR and AR (AC-11).
- No `created_by`, `updated_*` or `version` columns. This is a documented exception, like `account_binding`: the rows are reference data written only by migrations. The entities are `@Immutable`.
- Each `id` is a fixed UUID written in the migration and never reused. The API exposes both `id` and `code`.
- **Read-only (AC-12):** the migration runs `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON catalog_release, catalog_cycle, catalog_level, catalog_section, catalog_level_section FROM ${app_role}`, which leaves `SELECT` from the default privileges. Corrections ship as a new migration that inserts a `catalog_release` row and updates the changed rows with the new `catalog_version`. A row is never deleted: it gets `retired_in` instead.
- `offered_level` copies `catalog_version`, so a later feature can show "the template changed since you copied it" (ADR-0005). That diff UI is out of scope.

#### 2.2 Seed data (`catalog_release` 1)
Every label below goes into the migration. A Tunisian teacher or school director must proofread the Arabic labels marked **[VERIFY]** before the PR is merged. They can still be corrected afterwards by catalog release 2.

**Cycles**
| code | label_fr | label_ar | sort |
|---|---|---|---|
| `PRESCHOOL` | Préscolaire | المرحلة ما قبل المدرسية **[VERIFY]** | 1 |
| `PRIMARY` | Primaire | المرحلة الابتدائية | 2 |
| `PREPARATORY` | Préparatoire (collège) | المرحلة الإعدادية | 3 |
| `SECONDARY` | Secondaire | المرحلة الثانوية | 4 |

**Levels**
| code | cycle | label_fr | label_ar | short_code | section_mode |
|---|---|---|---|---|---|
| `PRESCHOOL_PS` | PRESCHOOL | Petite section (3 ans) | القسم الصغير (3 سنوات) **[VERIFY]** | PS | NONE |
| `PRESCHOOL_MS` | PRESCHOOL | Moyenne section (4 ans) | القسم المتوسط (4 سنوات) **[VERIFY]** | MS | NONE |
| `PRESCHOOL_GS` | PRESCHOOL | Grande section / Année préparatoire (5 ans) | السنة التحضيرية (5 سنوات) | GS | NONE |
| `PRIMARY_1` … `PRIMARY_6` | PRIMARY | 1ère … 6ème année de base | السنة الأولى / الثانية / الثالثة / الرابعة / الخامسة / السادسة أساسي | 1B … 6B **[VERIFY]** | NONE |
| `PREPARATORY_7` … `_9` | PREPARATORY | 7ème … 9ème année de base | السنة السابعة / الثامنة / التاسعة أساسي | 7B, 8B, 9B | NONE |
| `SECONDARY_1` | SECONDARY | 1ère année secondaire (tronc commun) | السنة الأولى ثانوي (جذع مشترك) | 1S | NONE |
| `SECONDARY_2` | SECONDARY | 2ème année secondaire | السنة الثانية ثانوي | 2 | REQUIRED |
| `SECONDARY_3` | SECONDARY | 3ème année secondaire | السنة الثالثة ثانوي | 3 | REQUIRED |
| `SECONDARY_4` | SECONDARY | 4ème année secondaire | السنة الرابعة ثانوي | 4 | REQUIRED |

**Sections** (with the levels they are offered at, from `catalog_level_section`)
| code | label_fr | label_ar | short_code | levels |
|---|---|---|---|---|
| `LETTERS` | Lettres | آداب | L | 2, 3, 4 |
| `SCIENCES` | Sciences | علوم | S | 2 |
| `ECONOMY_SERVICES` | Économie et services | اقتصاد وخدمات | ES | 2 |
| `IT_TECHNOLOGIES` | Technologies de l'informatique | تكنولوجيا الإعلامية | TI | 2 |
| `MATHEMATICS` | Mathématiques | رياضيات | M | 3, 4 |
| `EXPERIMENTAL_SCIENCES` | Sciences expérimentales | علوم تجريبية | SE | 3, 4 |
| `TECHNICAL_SCIENCES` | Sciences techniques | العلوم التقنية | T | 3, 4 |
| `COMPUTER_SCIENCE` | Sciences de l'informatique | علوم الإعلامية | I | 3, 4 |
| `ECONOMICS_MANAGEMENT` | Économie et gestion | اقتصاد وتصرف | EG | 3, 4 |
| `SPORT` | Sport | رياضة | SP | 3, 4 (**[VERIFY]**: is Sport also a section at 2ème?) |

The seed has 4 cycles, 16 levels, 10 sections and 18 level–section pairs (`CatalogSeedIT` asserts these counts). The short codes are suggestions that schools can override per offered level. **[VERIFY]** the common Tunisian abbreviations with the same reviewer.

### 3. Tenant-owned schema

Conventions from F-002 §3:
- IDs are UUIDv7. Timestamps are `TIMESTAMPTZ`. Enums are `VARCHAR` + `CHECK`.
- Every table has the audit columns and `version`, extends `TenantAwareEntity`, and has RLS `ENABLE` + `FORCE` with the ADR-0009 `tenant_isolation` policy (text in F-004 §2.3). `RlsCoverageIT` covers these tables automatically because they have `tenant_id`.
- There is no money and there are no marks, so no `NUMERIC` columns.

#### 3.1 Composite tenant foreign keys (new rule, part of ADR-0014)
PostgreSQL runs referential-integrity checks **without RLS**. A plain `establishment_id REFERENCES establishment(id)` would therefore accept a row in tenant A that points at tenant B's establishment. That is a cross-tenant link, and Hibernate's `@TenantId` would not notice it.
- **Rule:** every reference to a tenant-owned parent is composite and includes `tenant_id`, for example `FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)`.
- **Parents** expose `UNIQUE (tenant_id, id)`, or a wider unique key when a child also has to match the establishment or the year.
- **Child rows** carry `establishment_id` wherever they are establishment-scoped. The same composite FKs force it to equal the parent's value.

`CompositeTenantFkIT` checks the catalogue: every FK from a table with `tenant_id` to another table with `tenant_id` includes `tenant_id` on both sides.

#### 3.2 `establishment` (module `platform`)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id`, `tenant_id` | UUID | no | `tenant_id` FK → `organization(id)` |
| `name_fr` | VARCHAR(200) | no | printed on documents |
| `name_ar` | VARCHAR(200) | yes | warn when missing (AC-2) |
| `cycles` | VARCHAR(20)[] | no | `CHECK (cardinality(cycles) BETWEEN 1 AND 4 AND cycles <@ ARRAY['PRESCHOOL','PRIMARY','PREPARATORY','SECONDARY']::varchar[])`. The service sorts and de-duplicates it. **[VERIFY]** Hibernate 7 `@JdbcTypeCode(SqlTypes.ARRAY)` mapping of `List<Cycle>` in `EstablishmentRepositoryIT`; fallback: a child table `establishment_cycle` |
| `address_fr`, `address_ar` | VARCHAR(300) | yes | |
| `phone` | VARCHAR(16) | yes | E.164, same CHECK as `organization.phone`. **PII class** (may be a mobile number): never in logs or audit |
| `director_name_fr`, `director_name_ar` | VARCHAR(200) | yes | printed on documents. **PII** (adult staff): never in logs or audit |
| `authorization_number` | VARCHAR(50) | yes | ministry authorization to operate a private school; free text, format **[VERIFY]** |
| audit + `version` | | | |

- **Constraints:** `UNIQUE (tenant_id, id)`.
- **Indexes:** a unique index `(tenant_id, lower(name_fr))` (409 `establishment.duplicateName`); `INDEX (tenant_id, created_at)`, which also gives the wizard order.

#### 3.3 `membership` FK (module `identity`, migration only)
- `ALTER TABLE membership ADD CONSTRAINT fk_membership_establishment FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id)`. This is `MATCH SIMPLE`, so `NULL` (all establishments) is not checked. Existing rows are all `NULL`.
- Partial index `ix_membership_tenant_establishment ON membership (tenant_id, establishment_id) WHERE establishment_id IS NOT NULL`, for the FK check when an establishment is deleted.
- The account-binding triggers (F-006) do not fire: they react only to `role`/`status` changes and to inserts/deletes.

#### 3.4 `academic_year` and `term` (module `academic`)
**`academic_year`:**
- **Columns:** `id`, `tenant_id`, `establishment_id`, `label VARCHAR(9)`, `start_date DATE`, `end_date DATE`, audit + `version`.
- **Constraints:**
  - `CHECK (label ~ '^[0-9]{4}-[0-9]{4}$')`
  - `CHECK (end_date > start_date)`
  - `UNIQUE (tenant_id, establishment_id, id)`
  - `UNIQUE (tenant_id, establishment_id, label)` → 409 `academicYear.duplicateLabel`
  - FK `(tenant_id, establishment_id)` → `establishment` (`RESTRICT`)
- **Index:** `(tenant_id, establishment_id, start_date DESC)`.
- No year status in F-101: the "closed/read-only" state of past years comes with F-108 rollover, in its own migration.

**`term`:**
- **Columns:** `id`, `tenant_id`, `establishment_id`, `academic_year_id`, `ordinal SMALLINT`, `start_date`, `end_date`, audit + `version`.
- **Constraints:**
  - `CHECK (ordinal BETWEEN 1 AND 6)`; the service enforces the configured count (§6.2)
  - `CHECK (end_date > start_date)`
  - `UNIQUE (tenant_id, academic_year_id, ordinal)`
  - FK `(tenant_id, establishment_id, academic_year_id)` → `academic_year (tenant_id, establishment_id, id)` `ON DELETE CASCADE` (terms belong to the year's aggregate)
- Term labels are not stored: the frontend renders "Trimestre 1 / الثلاثي الأول" from the ordinal.

#### 3.5 `offered_level` and `school_class` (module `academic`)
**`offered_level`** (copied from the catalog, AC-5):
- **Columns:** `id`, `tenant_id`, `establishment_id`, `academic_year_id`, `catalog_level_id` FK `catalog_level` (= `templateRef`), `catalog_section_id` NULL FK `catalog_section`, `catalog_version SMALLINT`, `label_fr VARCHAR(160)`, `label_ar VARCHAR(160)`, `short_code VARCHAR(10)`, `sort_order INT`, `active BOOLEAN DEFAULT true`, audit + `version`.
- **Copying from the catalog:**
  - `label_fr = level.label_fr` (+ ` — ` + `section.label_fr` when there is a section).
  - `label_ar` is built the same way from the AR labels.
  - `short_code = level.short_code || coalesce(section.short_code, '')`, for example `4M`.
  - `sort_order = level.sort_order * 100 + level_section.sort_order`.
- **Constraints:**
  - `UNIQUE NULLS NOT DISTINCT (tenant_id, academic_year_id, catalog_level_id, catalog_section_id)`
  - `UNIQUE (tenant_id, academic_year_id, id)`
  - FK `(catalog_level_id, catalog_section_id)` → `catalog_level_section (level_id, section_id)`; `MATCH SIMPLE` skips it when there is no section
  - FK `(tenant_id, establishment_id, academic_year_id)` → `academic_year` (`RESTRICT`)
  - `CHECK (char_length(short_code) BETWEEN 1 AND 10)`

**`school_class`:**
- **Columns:** `id`, `tenant_id`, `establishment_id`, `academic_year_id`, `offered_level_id`, `name VARCHAR(30)`, `capacity SMALLINT NULL`, `active BOOLEAN DEFAULT true`, audit + `version`.
- **Constraints:**
  - `CHECK (capacity BETWEEN 1 AND 200)`
  - FK `(tenant_id, academic_year_id, offered_level_id)` → `offered_level (tenant_id, academic_year_id, id)` `RESTRICT`. Deleting a used offered level fails, which gives AC-8.
  - FK `(tenant_id, establishment_id, academic_year_id)` → `academic_year`
- **Indexes:**
  - unique index `uq_school_class_year_name ON (tenant_id, academic_year_id, lower(name))`, covering inactive classes too, for AC-7
  - `INDEX (tenant_id, offered_level_id)`

`name` is one value used in both languages (a class code such as `7B1`); see Gate 2 Q4.

#### 3.6 `school_service` (module `finance`)
**Code name:** `SchoolService`. This avoids clashing with Spring's `@Service` and mirrors `SchoolClass`. The glossary row "Service" gets the code-name note in the implementation PR.
- **Columns:** `id`, `tenant_id`, `establishment_id`, `type VARCHAR(20)`, `name_fr VARCHAR(100)`, `name_ar VARCHAR(100) NULL`, `active`, `sort_order INT`, audit + `version`.
- **Constraints:**
  - `CHECK (type IN ('CANTEEN','TRANSPORT','DAYCARE','STUDY','CLUB','OTHER'))`
  - FK `(tenant_id, establishment_id)` → `establishment` (`RESTRICT`)
  - unique index `(tenant_id, establishment_id, lower(name_fr))` → 409 `service.duplicateName`
- Services are per establishment, not per year. F-104 prices them per year.

**Deleting an establishment:** it is refused by the `RESTRICT` FKs from `academic_year`, `school_service` and `membership` → 409 `establishment.inUse`. The establishment's `setup_progress` rows go with it (`CASCADE`).

#### 3.7 `setup_progress` (module `platform`)
- **Columns:** `id`, `tenant_id`, `establishment_id NULL`, `step VARCHAR(20)`, `completed_at TIMESTAMPTZ`, `completed_by UUID`, audit + `version`.
- **Constraints:**
  - `CHECK (step IN ('ORGANIZATION','ESTABLISHMENTS','ACADEMIC_YEAR','LEVELS','CLASSES','SERVICES','DONE'))`
  - `CHECK ((step IN ('ORGANIZATION','ESTABLISHMENTS','DONE')) = (establishment_id IS NULL))`
  - `UNIQUE NULLS NOT DISTINCT (tenant_id, establishment_id, step)`
  - FK `(tenant_id, establishment_id)` → `establishment` `ON DELETE CASCADE`
- Rows only record completion. There is no "uncomplete" (a later edit in Settings does not reopen the wizard).

#### 3.8 Migrations (in order; timestamps set at implementation, after `V202612171000`)
| File | Content |
|---|---|
| `V202612181000__academic_catalog.sql` | the five `catalog_*` tables, `REVOKE` writes from `${app_role}` |
| `V202612181010__academic_catalog_release_1.sql` | release 1 data (§2.2), fixed ids |
| `V202612181020__platform_establishment.sql` | `establishment` + RLS; `fk_membership_establishment` + partial index |
| `V202612181030__academic_year_term.sql` | `academic_year`, `term` + RLS |
| `V202612181040__academic_offered_level_school_class.sql` | `offered_level`, `school_class` + RLS |
| `V202612181050__finance_school_service.sql` | `school_service` + RLS |
| `V202612181060__platform_setup_progress.sql` | `setup_progress` + RLS |
| `db/seed/local/R__local_seed.sql` (edited) | org A "Les Oliviers": 1 establishment (PRIMARY + PREPARATORY, AR names), year 2026-2027 (2026-09-15 → 2027-06-30, 3 terms), offered levels 1B…9B, 2 classes per level, Cantine + Transport, every step + `DONE` complete, so `owner.a`'s existing flows are not redirected. Org B "El Amal": nothing, so the seeded `owner.b@` invitation leads to an empty wizard (manual test path). **No Keycloak user change, so no `docker compose down -v`.** |

### 4. Establishment scope (AC-10) — proposed ADR-0014

- **Grants in `shared`:**
  - `shared.security.Role` is the enum moved from `identity.internal.domain`, with `isStaff()` and `authority()`. The F-006 tests move with it.
  - `AccessGrant(Role role, @Nullable UUID establishmentId)` is shared.
  - `AccessGrants { Set<AccessGrant> grants(); }` is an interface implemented by identity's `CurrentUser` principal. `Grant` is replaced by `AccessGrant`.
  - The grants are the ones `TenantResolutionFilter` already loads, cached 60 s (F-002 §5.3). A revoked or re-scoped `DIRECTOR` therefore loses access within 60 s, or immediately on the same instance when `MembershipChanged` fires.
- **The check:** the bean `shared.security.EstablishmentAccess` is named `establishmentAccess` for SpEL. It reads the current `Authentication` principal and **fails closed** (false / empty) if that principal is not `AccessGrants`.
  - `boolean can(UUID establishmentId, String... roles)` is true if some grant has a role in `roles` and `establishmentId` either `null` (organization-wide) or equal to the requested id.
  - `EstablishmentScope scope(String... roles)` returns `ALL` or `Only(Set<UUID>)`.
- **Endpoint rule:** every operation whose path contains `{establishmentId}` carries `@PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")`, with the roles of its `x-roles`.
  - Outcomes: a `DIRECTOR` of E1 calling E2 gets `403 auth.forbidden`. An id that is accessible but does not exist in the tenant gets `404 establishment.notFound`, because the lookup is tenant-filtered by Hibernate and RLS. Another tenant's id is a `404` too: an `OWNER` has `null` scope and still cannot see it.
  - The contract marks these operations `x-establishment-scoped: true` (§10).
  - `EstablishmentScopedEndpointArchTest` fails if a controller method has an `establishmentId` parameter without that expression.
- **Child resources:** paths always nest under `/establishments/{establishmentId}/…`, so the path check covers every child. Services load a child by `(id, establishmentId[, academicYearId])` and answer `404 <entity>.notFound` on a mismatch, so a `DIRECTOR` cannot reach E2's class through E1's path.
- **Lists and setup progress:** `GET /establishments` and `GET /setup-progress` filter by `scope(...)`.
- **`OWNER` and `DIRECTOR` rights:** only `OWNER` can create, update or delete an establishment or edit the organization (spec Roles and AC-10). A `DIRECTOR` reads their establishment(s) and writes steps 3–6 (year, levels, classes, services). A `DIRECTOR` with `establishment_id NULL` (allowed by F-002) acts on every establishment but still cannot do the `OWNER`-only actions.
- **Scope of the change:** RLS still isolates tenants only (F-002 business rule). Establishment scope is application-level, and the composite FKs (§3.1) keep the data consistent.

### 5. Setup progress (AC-1)
- **Order:** `ORGANIZATION`, `ESTABLISHMENTS`, then for each establishment (by `created_at`) `ACADEMIC_YEAR`, `LEVELS`, `CLASSES`, `SERVICES`, then `DONE`.
- **`nextStep`:** the first step in that order with no row, computed by `platform.internal.service.SetupProgressService`. It is null once `DONE` exists.
  - For a `DIRECTOR`: only the establishment steps of their scope count. Organization steps and `DONE` are omitted.
- **Completing a step:** `POST /api/v1/setup-progress/completed-steps {step, establishmentId?}` is idempotent: when the row already exists, the response is `200` with unchanged progress. Checks, in order:
  1. **Role:** `OWNER` for organization steps and `DONE`; `OWNER` or an in-scope `DIRECTOR` for establishment steps (otherwise `403 auth.forbidden`).
  2. **Shape:** the presence of `establishmentId` must match the step (otherwise `400 request.invalid`).
  3. **Requirements:**
     - `ESTABLISHMENTS` needs at least 1 establishment.
     - `ACADEMIC_YEAR`, `LEVELS` and `CLASSES` are checked by the `academic` SPI implementation: a year with the configured number of terms; at least 1 active offered level in the current year; at least 1 active class in the current year.
     - `DONE` needs every other step complete for every establishment.
     - A failure gives `409 setup.stepIncomplete`, or `409 setup.incomplete` for `DONE`.
- **Audit and response:** `DONE` writes the audit event `setup.completed` (§9). The response is the full `SetupProgress`.
- **Late establishments:** an establishment added after `DONE` gets no wizard redirect; since 2026-12-22 its settings card opens the wizard on its own missing steps. Its data is entered in Settings (AC-9), and the Settings establishment page shows the same checklist from `GET /setup-progress`.

### 6. Validation rules

#### 6.1 Organization profile (step 1, owner)
- **Editable fields:** `legalNameAr`, `taxId`, `phone`, `email`, `addressFr`, `addressAr`, plus `legalNameFr` if Gate 2 Q2 says so. The rules are those of the F-004 schema (lengths, E.164, tax-id loose pattern, lowercase email).
- **Platform-owned fields:** `slug`, `plan*` and `status` are not in the schema. Unknown properties are ignored, as everywhere, and `OrganizationProfileIT` pins that they stay unchanged.
- **Merge PATCH:** absent = unchanged, `null` clears. `version` is required → `409 resource.conflict`.
- **Implementation constraint:** the id always comes from `TenantContext.requireTenant()`, never from the request. `OrganizationProfileArchTest`: the service has no `UUID organizationId` parameter.

#### 6.2 Academic year and terms (AC-4); `400 request.invalid` with field errors
| Rule | Field / code |
|---|---|
| label `^\d{4}-\d{4}$` and second year = first + 1 | `label` / `academicYear.labelFormat` |
| `endDate > startDate`; duration ≤ 400 days | `endDate` / `academicYear.endBeforeStart`, `academicYear.tooLong` |
| exactly `myschool.academic.terms-per-year` terms (default **3**), ordinals 1..N each once | `terms` / `term.count`, `terms[i].ordinal` / `term.ordinal` |
| each term `endDate > startDate` | `terms[i].endDate` / `term.endBeforeStart` |
| each term inside `[year.startDate, year.endDate]` | `terms[i].startDate|endDate` / `term.outsideYear` |
| ordered by ordinal, non-overlapping (`terms[i].startDate > terms[i-1].endDate`), gaps allowed | `terms[i].startDate` / `term.overlap` |
| no date overlap with another year of the same establishment | `409 academicYear.overlap` |
| duplicate label in the establishment | `409 academicYear.duplicateLabel` |

- `POST` creates the year and its terms. `PUT` replaces the whole aggregate, with the year's `version`; terms are matched by ordinal. `DELETE …?version=` gives `409 academicYear.inUse` when offered levels exist.
- **Current year** (`AcademicStructureApi.currentYear`): the year containing the date; otherwise the next one to start; otherwise the most recent (AC-13, changed 2026-12-22).

#### 6.3 Offered levels (AC-5, AC-6, AC-8)
`PUT …/offered-levels` takes the **desired selection** `{levels: [{catalogLevelId, catalogSectionIds: []}]}`. The server computes the difference in one transaction:
- **Validation:** an unknown or retired level gives `catalog.unknownLevel`. A section not offered at that level gives `offeredLevel.sectionNotAllowed`. A `REQUIRED` level with no section gives `offeredLevel.sectionRequired` (AC-6). A `NONE` level with sections gives `offeredLevel.sectionNotAllowed`. These are field errors on `levels[i]`.
- **Pairs not yet offered** are created by copying from the catalog (§3.5). **Pairs already offered are left untouched** (`active`, labels and `version` unchanged): an inactive pair stays inactive even when it is in the selection; it is reactivated only with `PATCH {active: true}` (review fix, 2026-12-18). A concurrent save that inserts the same pair loses with `409 resource.conflict`.
- **Pairs no longer selected** are deleted. If one of them has classes, the whole request fails with `409 offeredLevel.inUse`, with `errors[{field: "offeredLevels[<id>]", code: "offeredLevel.inUse"}]`. The UI then offers "Désactiver" (AC-8).
- **No version** on this bulk call: it sets the desired state, and the last write wins. Gate 2 Q8.
- **Per item:** `PATCH …/offered-levels/{id}` changes `labelFr`, `labelAr`, `shortCode` and `active`, with `version`. Deactivating an offered level also deactivates its classes in the same transaction; the UI confirms first ("3 classes seront désactivées"). Reactivating does not cascade. `DELETE …?version=` → `409 offeredLevel.inUse`.

#### 6.4 Classes (AC-7, AC-8)
- **Batch create:** `POST …/school-classes {classes: [{offeredLevelId, name, capacity?}]}` with 1..200 items, **atomic**.
- **Names:** `trim`, whitespace collapsed, 1..30 characters, `^[\p{L}\p{N} ._/-]+$` → `validation.format`.
- **Duplicates:** checked case-insensitively, inside the batch and against existing classes of the year (inactive ones included) → `409 class.duplicateName` with `errors[{field: "classes[i].name", code: "class.duplicateName"}]`. The unique index is the race backstop, and the same 409 is mapped from its constraint name.
- **Other rules:** `offeredLevelId` must belong to the year and be active (`classes[i].offeredLevelId` / `class.offeredLevelInvalid`). Capacity is 1..200. There are at most 300 classes per year (`409 collection.limitExceeded`).
- **Per item:** `PATCH …/school-classes/{id}` changes `name`, `capacity` (`null` clears it) and `active`, with `version`; renaming runs the same duplicate check. `DELETE …?version=`: nothing references classes in F-101; F-103's enrollment FK will make it `409 class.inUse` (the mapping exists from F-101).

#### 6.5 Services (step 6)
- **Fields:** `type` (required), `nameFr` (1..100), `nameAr` (optional; the UI warns when it is missing, like AC-2).
- **Rules:** duplicate `nameFr` in the establishment → `409 service.duplicateName`. At most 50 services per establishment.
- **Changes:** `PATCH` with `version`; `DELETE` → `409 service.inUse` once F-104 subscriptions reference the service.
- **Suggestions** (Cantine, Transport, Garderie, Étude, Club) are frontend messages keyed by `type` with FR/AR defaults (`المطعم المدرسي`, `النقل المدرسي`, `المحضنة` **[VERIFY]**, `دروس المراجعة` **[VERIFY]**, `نادي`). They are not stored in the database.

#### 6.6 Establishments (AC-2)
- **Required:** `nameFr` (1..200) and at least one cycle → field error `cycles` / `validation.required`.
- **Not required:** `nameAr`. The response does not compute a "document readiness" flag; the frontend warns from the null fields.
- **Rules:** duplicate `nameFr` → `409 establishment.duplicateName`. `DELETE` → `409 establishment.inUse` (§3.6).
- **Decision 1** ("same director and receipt book for all cycles?" → no) is a frontend helper. It calls `POST /establishments` once per cycle, with the default names `"{nameFr} — {cycle label}"`, which the owner can edit. A partial failure leaves the created establishments visible in the list, so the owner retries the rest.

**Mapping "in use" errors (AC-8):** each delete runs `deleteAndFlush` inside its transaction. A `DataIntegrityViolationException` caused by a foreign-key violation (SQLState `23503`) becomes `409 <entity>.inUse` in that entity's service. There is no global registry: whatever references the row, now or in a later feature, blocks the delete.

### 7. API (to add to `openapi.yaml` after Gate 2)

New tags: `organization-profile`, `catalog`, `establishments`, `academic-years`, `offered-levels`, `school-classes`, `school-services`, `setup`. All paths are tenant-required (`/api/v1/**`). `{establishmentId}` operations carry `x-establishment-scoped: true`.

| Method | Path | operationId | `x-roles` |
|---|---|---|---|
| GET | `/api/v1/organization` | `getOrganizationProfile` | OWNER, DIRECTOR |
| PATCH | `/api/v1/organization` | `updateOrganizationProfile` | OWNER |
| GET | `/api/v1/catalog/cycles` | `getCatalog` | OWNER, DIRECTOR |
| GET | `/api/v1/establishments` | `listEstablishments` (`page`, `size`, `sort` ∈ `nameFr|createdAt`, default `createdAt,asc`) | OWNER, DIRECTOR |
| POST | `/api/v1/establishments` | `createEstablishment` | OWNER |
| GET | `/api/v1/establishments/{establishmentId}` | `getEstablishment` | OWNER, DIRECTOR |
| PATCH | same | `updateEstablishment` | OWNER |
| DELETE | same `?version=` | `deleteEstablishment` | OWNER |
| GET, POST | `/api/v1/establishments/{establishmentId}/academic-years` | `listAcademicYears`, `createAcademicYear` | OWNER, DIRECTOR |
| GET, PUT, DELETE | `…/academic-years/{academicYearId}` | `getAcademicYear`, `replaceAcademicYear`, `deleteAcademicYear` | OWNER, DIRECTOR |
| GET, PUT | `…/academic-years/{academicYearId}/offered-levels` | `listOfferedLevels`, `setOfferedLevels` | OWNER, DIRECTOR |
| PATCH, DELETE | `…/offered-levels/{offeredLevelId}` | `updateOfferedLevel`, `deleteOfferedLevel` | OWNER, DIRECTOR |
| GET, POST | `…/academic-years/{academicYearId}/school-classes` | `listSchoolClasses`, `createSchoolClasses` | OWNER, DIRECTOR |
| PATCH, DELETE | `…/school-classes/{schoolClassId}` | `updateSchoolClass`, `deleteSchoolClass` | OWNER, DIRECTOR |
| GET, POST | `/api/v1/establishments/{establishmentId}/school-services` | `listSchoolServices`, `createSchoolService` | OWNER, DIRECTOR |
| PATCH, DELETE | `…/school-services/{schoolServiceId}` | `updateSchoolService`, `deleteSchoolService` | OWNER, DIRECTOR |
| GET | `/api/v1/setup-progress` | `getSetupProgress` | OWNER, DIRECTOR |
| POST | `/api/v1/setup-progress/completed-steps` | `completeSetupStep` | OWNER, DIRECTOR (step rules §5) |

- **Path conventions:**
  - `/api/v1/organization` is a **singleton** (the token's tenant). It is the only non-plural path, chosen because an id in the path would be redundant and could be misused.
  - The service collection path is `/school-services`, matching the code name, so the paths stay unambiguous with Spring and the generated types.
- **Collection sizes:** the year-scoped collections are small and bounded (years ≤ 50, offered levels ≤ 100, classes ≤ 300, services ≤ 50), so they return `{ content: [...] }` without paging. This is a documented exception to the pagination rule; the caps are enforced on create.
- **Writes:** all writes return the written resource (`201` on create, `200` on PATCH/PUT, `204` on DELETE).

**Schemas** (all ids `uuid`, dates `date`):
- `OrganizationProfile` {id, legalNameFr, legalNameAr?, taxId?, phone, email?, addressFr?, addressAr?, status, updatedAt, version}; `OrganizationProfileUpdateRequest` {version, legalNameAr?, taxId?, phone?, email?, addressFr?, addressAr? (+ legalNameFr per Q2)}.
- `Catalog` {catalogVersion, cycles: [CatalogCycle {id, code: Cycle, labelFr, labelAr, levels: [CatalogLevel {id, code, labelFr, labelAr, shortCode, sectionMode: NONE|REQUIRED, sections: [CatalogSection {id, code, labelFr, labelAr, shortCode}]}]}]}. The response is sent with `Cache-Control: private, max-age=3600` and an `ETag` = release.
- `Cycle` enum; `Establishment` {id, nameFr, nameAr?, cycles[], addressFr?, addressAr?, phone?, directorNameFr?, directorNameAr?, authorizationNumber?, createdAt, updatedAt, version}; `EstablishmentCreateRequest`; `EstablishmentUpdateRequest` (merge, `version` required); `EstablishmentPage`.
- `AcademicYear` {id, establishmentId, label, startDate, endDate, terms: [Term {id, ordinal, startDate, endDate}], version}; `AcademicYearRequest` {label, startDate, endDate, terms[] {ordinal, startDate, endDate}, version (PUT only)}; `AcademicYearList`.
- `OfferedLevel` {id, academicYearId, catalogLevelId, catalogSectionId?, catalogVersion, labelFr, labelAr, shortCode, sortOrder, active, version}; `OfferedLevelSelection` {levels: [{catalogLevelId, catalogSectionIds[]}]}; `OfferedLevelUpdateRequest`; `OfferedLevelList`.
- `SchoolClass` {id, academicYearId, offeredLevelId, name, capacity?, active, version}; `SchoolClassBatchRequest` {classes[1..200]}; `SchoolClassUpdateRequest`; `SchoolClassList`.
- `SchoolServiceType` enum; `SchoolService` {id, establishmentId, type, nameFr, nameAr?, active, version}; create/update requests; `SchoolServiceList`.
- `SetupStep` enum; `SetupProgress` {completed, completedAt?, nextStep?: {step, establishmentId?}, organizationSteps: [{step, completedAt?}], establishments: [{establishmentId, nameFr, nameAr?, steps: [{step, completedAt?}]}]}; `SetupStepCompletion` {step, establishmentId?}.

**ProblemDetail codes added:**
- **404:** `establishment.notFound`, `academicYear.notFound`, `offeredLevel.notFound`, `class.notFound`, `service.notFound`.
- **409:** `establishment.duplicateName`, `establishment.inUse`, `academicYear.duplicateLabel`, `academicYear.overlap`, `academicYear.inUse`, `offeredLevel.inUse`, `class.duplicateName`, `class.inUse`, `service.duplicateName`, `service.inUse`, `setup.stepIncomplete`, `setup.incomplete`, `collection.limitExceeded`, plus the existing `resource.conflict`.
- **Field codes (400):** `academicYear.labelFormat`, `academicYear.endBeforeStart`, `academicYear.tooLong`, `term.count`, `term.ordinal`, `term.endBeforeStart`, `term.outsideYear`, `term.overlap`, `catalog.unknownLevel`, `offeredLevel.sectionRequired`, `offeredLevel.sectionNotAllowed`, `class.offeredLevelInvalid`.
- **Schema change:** the `ProblemDetail.errors` description widens from "validation only" to "validation, or the items concerned by a 409".

### 8. Frontend (Next.js BFF)

#### 8.1 Files
```
src/app/[locale]/(app)/
├── page.tsx                                   # + OWNER and !progress.completed → redirect /{locale}/setup (AC-1)
├── setup/
│   ├── layout.tsx                             # requireSession; roles ∩ {OWNER, DIRECTOR} else forbidden(); getSetupProgress → WizardStepper
│   ├── page.tsx                               # redirect(stepHref(progress.nextStep) ?? 'done')  (replaces the F-004 placeholder)
│   ├── organization/page.tsx                  # OWNER only
│   ├── establishments/page.tsx                # OWNER only: list, add/edit dialog, "same director?" helper, DocumentHeaderPreview
│   ├── [establishmentId]/academic-year/page.tsx   # + "Copier depuis…" when ≥ 2 establishments (AC-3)
│   ├── [establishmentId]/levels/page.tsx
│   ├── [establishmentId]/classes/page.tsx
│   ├── [establishmentId]/services/page.tsx
│   ├── done/page.tsx                          # checklist: invite staff (F-107, disabled "bientôt"), import students (F-109, disabled until built)
│   └── actions.ts                             # step actions: save → completeSetupStep → redirect(next)
└── settings/                                  # AC-9, same forms in mode 'settings' (no stepper, "Enregistrer")
    ├── layout.tsx, page.tsx                   # OWNER, DIRECTOR; tabs
    ├── organization/page.tsx                  # OWNER
    ├── establishments/page.tsx, [establishmentId]/page.tsx
    ├── establishments/[establishmentId]/{academic-years,levels,classes,services}/page.tsx
    └── actions.ts                             # thin wrappers over features/setup/mutations.ts
src/features/setup/
├── data.ts            # server-only readers (catalog cached per request with React cache())
├── mutations.ts       # server-only: API calls + ProblemDetail → {fieldErrors, formError} (shared by both actions.ts)
├── steps.ts           # pure: STEP_ORDER, stepHref(step, establishmentId), previousHref
├── schemas.ts         # zod mirrors of §6 (phone normalisation reused from features/platform/schemas)
├── class-names.ts     # pure generateClassNames(pattern, code, count) with {code} {n} {letter}
├── catalog-label.ts   # label(entity, locale)
├── use-form-draft.ts  # client: sessionStorage draft per (tenant, step, establishment) for AC-11; cleared on save and on logout
└── components: WizardStepper, WizardNav, OrganizationProfileForm, EstablishmentForm, EstablishmentList,
    DocumentHeaderPreview, AcademicYearForm (+ CopyFromEstablishment), LevelsPicker, ClassGenerator,
    ClassTable, SchoolServicesForm, InUseDialog (delete → offer "Désactiver"), DoneChecklist, ActiveBadge
src/components/ui/checkbox.tsx, table.tsx      # from TailAdmin/Base UI (ADR-0012 §5)
messages/{fr,ar}.json                          # setup.*, settings.*, catalog-independent labels, errors.api.<new codes>
```
- `nav-items.ts`: `settings` becomes a real item for `['OWNER', 'DIRECTOR']`.
- The stub e2e backend implements the new contract (§11).

#### 8.2 Resume logic (AC-1)
- The server reads `GET /setup-progress` and redirects to `stepHref(nextStep)`.
- Visiting a later step directly is allowed: steps are links, and the stepper marks steps completed/current/pending.
- The step pages for an establishment validate `establishmentId` against the scoped progress list (`notFound()` otherwise).
- `LEVELS` and `CLASSES` need the establishment's current year. If there is none, the page redirects to that establishment's `academic-year` step.

#### 8.3 Landing
- **Replaced by AC-1a (2026-12-22): home shows a card, no redirect.** `(app)/page.tsx` (home) redirects an `OWNER` whose `progress.completed` is false. Other roles and other pages never redirect, so an owner can still use the app before finishing.
- The invitation accept action already redirects to `/{locale}/setup` (F-004 §6.5).
- The redirect costs one `GET /setup-progress` per home render for owners (cheap; Gate 2 Q9).

#### 8.4 Step forms
- **Organization:**
  - The fields of §6.1. FR and AR are edited side by side; AR inputs get `dir="rtl"`.
  - `legalNameFr` is read-only with the hint "Contactez le support pour le modifier", unless Gate 2 Q2 decides otherwise.
  - The logo slot shows "Bientôt".
- **Establishments:**
  - Card list plus a dialog form. Cycles are checkboxes with labels from the catalog.
  - Decision 1 helper: shown when at least 2 cycles are ticked on the first creation.
  - Warnings (`warning` callout, not a badge) when `nameAr`, the director's AR name or the organization's `legalNameAr` is missing (AC-2).
  - `DocumentHeaderPreview`: an FR block (`dir="ltr"`) and an AR block (`dir="rtl"`) on opposite logical sides, like Tunisian letterheads, with a logo placeholder. The FR/AR columns stack on narrow screens.
- **Academic year:**
  - Label, start, end, and 3 term rows with native `<input type="date">` (ISO values, Latin digits). The zod rules mirror §6.2; the server remains the authority.
  - "Copier depuis…" (AC-3) reads the source establishment's current year (`GET`, its scope is checked as usual) and prefills the form. The copy stays editable, and nothing is written until "Suivant".
  - Defaults: start on 15 September and end on 30 June of the label years. No term defaults: the dates come from the ministry circular each year.
- **Levels:**
  - Grouped by cycle. When the year has no offered levels yet, every level of the establishment's cycles is pre-ticked (AC-5). Levels of other cycles are shown collapsed.
  - Sections of `REQUIRED` levels are **not** pre-ticked. A ticked level with no section shows `offeredLevel.sectionRequired` inline (AC-6).
  - Saving calls `setOfferedLevels`. On `offeredLevel.inUse`, an `InUseDialog` offers "Désactiver".
  - Labels and short codes are editable in a secondary "Personnaliser" table (Settings and wizard).
- **Classes:**
  - One row per active offered level: count (0..30), pattern (default `{code}{n}`; `{letter}` for A, B, C…), optional capacity.
  - "Générer" fills an editable `ClassTable` client-side (rename, delete, capacity). Client-side duplicate detection is UX only.
  - "Suivant" posts the batch. A `class.duplicateName` field error highlights the rows.
  - After saving, rows edit or delete in place (`PATCH`/`DELETE`). Active/inactive is shown with `Badge` success/gray, with a label (ADR-0012 §3).
- **Services:** suggestion chips by type (FR/AR names prefilled from messages), custom rows, and the `nameAr` warning. "Suivant" with zero services is allowed.
- **Done:** posts `DONE`. On `setup.incomplete` it lists the missing steps with links.

#### 8.5 Server Actions
Each action:
1. `requireSession()`; the role check is cosmetic, since the backend decides.
2. Checks `session.activeTenantId` against the form's hidden `tenantId` (F-002 §6).
3. Validates with zod, then calls the API.
4. Maps `ProblemDetail` codes to field errors (including indexed `classes[i].name` and `levels[i]`) or to a form error. `resource.conflict` gives "Les données ont changé, rechargez".
5. Calls `revalidatePath('/[locale]/setup', 'layout')` and the matching settings path.
6. Wizard actions then call `completeSetupStep` and `redirect(stepHref(progress.nextStep))`.

There is no TanStack Query: every read happens in a Server Component.

#### 8.6 FR/AR (AC-11)
- Catalog labels come from the API, chosen by locale. All other strings are in `messages/fr.json` and `ar.json`; the parity test is unchanged.
- Switching language uses `router.replace(pathname, { locale })`. The URL keeps the step, and saved data comes from the server.
- Unsaved input survives the remount through `use-form-draft`:
  - It stores data in `sessionStorage`, never `localStorage`, and the data contains no minors' data. The establishment phone or director name may be in it, which is acceptable in the same tab's session storage.
  - It is cleared on successful save and by the logout form handler.
- RTL: logical utilities only (`no-physical-css` test). Stepper connectors and the "Suivant"/"Précédent" chevrons use `rtl:rotate-180`. Numbers and dates go through next-intl `fr-TN`/`ar-TN`.

### 9. Audit (ADR-0010)
| Action | Module | Tenant / target | Transaction |
|---|---|---|---|
| `organization.updated` (owner edit; `platform_scope = false`) | platform | org / `ORGANIZATION` | same tx (`record`) |
| `establishment.created` / `.updated` / `.deleted` | platform | org / `ESTABLISHMENT` | same tx |
| `setup.completed` (`DONE`) | platform | org / `ORGANIZATION` | same tx |

- **Not audited:** academic years, terms, offered levels, classes, services and individual step completions. They are structural data with no personal or financial content, and tenant-facing audit (F-005) will decide what tenants see.
- **Failures:** `403` from `@PreAuthorize` on tenant paths is not audited (same as the existing tenant endpoints). `guard` is used only on the three audited services, for `error` outcomes.
- **Content:** ids and codes only. Director names, phones and addresses never appear (`AuditNoPiiTest` gets the new actions).
- **Visibility:** the platform audit page shows owner edits, because `organization.updated` with `platform_scope = false` is still readable under platform scope.

### 10. Contract summary
- **Additive only:** about 27 operations, the schemas of §7, the new problem codes, and the extension `x-establishment-scoped` (documented in the `info` description next to `x-roles`). `OpenApiRolesTest` also asserts that every path with `{establishmentId}` has `x-establishment-scoped: true` and only membership roles.
- **Not breaking:** no existing path, schema property or response changes. `/me` is unchanged.
- **Behavioural changes:**
  - `PATCH /platform/organizations/{id}` can now return `409 resource.conflict` because the owner may have edited the row (same `version`).
  - Deleting an establishment that a membership references is refused.
- **Code-level refactors, not breaking for clients:** `Role` and `PresentFieldsAdvice` move to `shared`. `Grant` becomes `AccessGrant`.

### 11. Tests

**Backend** (harness: `@TenantIsolationTest`, `TenantFixture`, `TestJwtIssuer`). The fixture gains `DIRECTOR_A1`: a DIRECTOR of establishment E1 in org A, an establishment-scoped membership inserted by the fixture.
| AC | Tests |
|---|---|
| 1 | `SetupProgressIT` (next-step order across 2 establishments; idempotent completion; `ESTABLISHMENTS` without an establishment → 409 `setup.stepIncomplete`; `ACADEMIC_YEAR` through the academic SPI; `DONE` with a missing step → 409 `setup.incomplete` + audit `setup.completed` when ok; DIRECTOR sees only E1 and cannot complete org steps/DONE → 403) |
| 2 | `EstablishmentControllerIT` (nameFr + ≥ 1 cycle required, invalid cycle → 400, duplicate name → 409, nameAr optional, merge PATCH, stale version → 409, delete with year/service/membership → 409 `establishment.inUse`, delete clean → 204 + progress rows gone, audit rows created/updated/deleted without PII) |
| 3 | stub e2e "copy from" step (frontend); backend: DIRECTOR of E1 reading E2's year → 403 |
| 4 | `AcademicYearValidatorTest` (parameterised matrix of §6.2, incl. gaps ok, touching terms → overlap, 2/4 terms, outside year, label 2026-2028); `AcademicYearControllerIT` (create/replace/delete, overlap and duplicate label 409, field error paths `terms[1].startDate`, delete with offered levels → 409) |
| 5 | `OfferedLevelControllerIT` (selection creates copies with `catalogLevelId`/`catalogSectionId`/`catalogVersion` and composed FR/AR labels + short code; re-PUT is idempotent; reactivation; removal of unreferenced deletes) |
| 6 | same IT: SECONDARY_3 without section → 400 `offeredLevel.sectionRequired`; MATHEMATICS on SECONDARY_2 → `offeredLevel.sectionNotAllowed`; section on PRIMARY_1 → not allowed |
| 7 | `SchoolClassControllerIT` (batch atomic; duplicate in batch and vs existing incl. inactive and case/space variants → 409 `class.duplicateName` with indexed errors, nothing created; rename to a duplicate → 409; concurrent batch race → unique index mapped to the same 409; inactive offered level → `class.offeredLevelInvalid`; 301st class → `collection.limitExceeded`) |
| 8 | `OfferedLevelControllerIT` (removal of a level with classes → 409 `offeredLevel.inUse`; deactivate cascades to classes); `SchoolServiceControllerIT` (CRUD, duplicate 409, deactivate); `InUseMappingTest` (FK SQLState 23503 → `<entity>.inUse`, other integrity errors untouched) |
| 9 | the Settings use the same endpoints; covered by the ITs above plus the frontend settings tests |
| 10 | `EstablishmentScopeSecurityIT`: parameterised over **every** operation with `x-establishment-scoped` parsed from `openapi.yaml` → DIRECTOR_A1 on E2 → 403, OWNER of A on E2 → not 403, SECRETARY/TEACHER → 403; owner-only operations (create/update/delete establishment, PATCH organization) → DIRECTOR 403; `EstablishmentAccessTest` (null scope, exact match, wrong role, non-`AccessGrants` principal → false); `EstablishmentScopedEndpointArchTest`; `OpenApiRolesTest` extension |
| 11 | `CatalogSeedIT` (counts 4/16/10/18; every label FR and AR non-blank; codes of `catalog_cycle` = `Cycle.values()`); frontend tests below |
| 12 | `CatalogPrivilegesIT` (`myschool_app` SELECT ok; INSERT/UPDATE/DELETE → `42501`); `AcademicStructureRlsIT` (for each new tenant table: native `SELECT *` as A returns only A; insert into B from A fails `WITH CHECK`); `CompositeTenantFkIT` (catalogue rule of §3.1, plus: as owner with platform bypass, inserting a class/year/membership in A that references B's parent fails with `23503`); HTTP isolation in each controller IT (owner B on A's ids → 404); `RlsCoverageIT` (automatic); `ModularityTest` with `allowedDependencies` |

Also:
- `OrganizationProfileIT`: owner GET/PATCH; plan/slug/status in the body are ignored and unchanged; DIRECTOR PATCH → 403; suspended → 403 `organization.suspended`; owner and admin race on the same `version` → 409; audit `organization.updated` with `platform_scope = false`.
- `LocalSeedIT` updated (org A structure plus `DONE`; org B empty).
- `RoleTest` and `RoleClassificationIT` move with `Role`.

**Frontend (Vitest)**
- `steps.test.ts`: order, hrefs, DIRECTOR filtering.
- `class-names.test.ts`: `{code}{n}` → `7B1…7B3`; `{letter}` → `4MA…`; a pattern without `{n}`/`{letter}` and count > 1 → error; 30-char limit.
- `schemas.test.ts`: the AC-4 matrix in zod, AC-6, phone normalisation.
- Components, rendered in `fr` and `ar`: `WizardStepper.test.tsx` (`aria-current`, RTL), `DocumentHeaderPreview.test.tsx`, `LevelsPicker.test.tsx` (pre-tick by cycles; sections required message), `ClassGenerator.test.tsx`, `InUseDialog.test.tsx`.
- `use-form-draft.test.ts`: saved, restored after locale change, cleared on save.
- `actions.test.ts` (setup and settings): zod, API calls, error mapping incl. indexed field errors, complete + redirect.
- `(app)/page` redirect test (OWNER incomplete → `/setup`; DIRECTOR never).
- `nav-items.test.ts` updated; messages parity; `no-physical-css`.

**Playwright, stub (CI)**
- `e2e/stub/api.mjs` gains in-memory catalog (release 1 JSON fixture shared with a unit test that compares it to the migration codes), establishments, years, offered levels, classes, services and setup progress, implementing the §6 rules that the UI relies on (duplicate names, in-use, step requirements). Stub users: an owner of a fresh organization, and a director of one establishment.
- `setup-wizard.spec.ts` (fr):
  1. Fresh owner lands on `/fr/setup/organization` and fills each step.
  2. 2 establishments through the Decision 1 helper.
  3. Copy the year from establishment 1.
  4. Untick a level; a 3ème level with no section shows an error.
  5. Generate classes, rename one to a duplicate (error), then fix it.
  6. Add services, then Done.
  7. Home no longer redirects.
- Resume: leave after step 3, log in again, land on step 4.
- `setup-wizard-ar.spec.ts`: steps 1–4 in `ar` (`dir=rtl`, Arabic catalog labels); switching language mid-form keeps the input (AC-11).
- `settings.spec.ts`: rename a class; delete an in-use offered level → deactivate dialog; the director sees only their establishment and no organization tab.

**Full stack (local, `npm run e2e:fullstack`)**
- `fullstack/setup.spec.ts` is the one real happy path:
  1. Admin creates an organization and invites an owner (Mailpit).
  2. The owner sets a password, accepts and lands on `/fr/setup`.
  3. The owner completes every step with the real catalog.
  4. Logout and login land on home, not the wizard.
- It asserts in the database (owner connection) that `offered_level.catalog_level_id` points to catalog rows and that every row has the new organization's `tenant_id`.

### 12. Risks and [VERIFY]
1. **Composite FKs are the only cross-tenant reference guard**, because RI checks bypass RLS. They are new and must cover every later table. Mitigation: `CompositeTenantFkIT` checks the rule across the whole catalogue, not table by table.
2. **Arabic catalog labels, short codes, Sport at 2ème, the AR service suggestions and the authorization number format** need a Tunisian school reviewer before merge **[VERIFY]**. A wrong label afterwards costs a catalog release, not a code change.
3. **`Role` moves to `shared`.** This touches F-006 code and tests (mechanical refactor; the ArchUnit tests move with it).
4. **Hibernate 7 `varchar[]` mapping** for `cycles` **[VERIFY]** (fallback: child table).
5. **Modulith `allowedDependencies` with the OPEN `shared` module** **[VERIFY]**.
6. **Last write wins** on the offered-level selection (two editors at once). Tolerable for setup data.
7. **Authorities cache (60 s):** a re-scoped DIRECTOR can keep the old establishment for up to 60 s on another instance. Same as F-002; we run a single instance in R1.
8. **Term count** is fixed by configuration (3; trimesters confirmed for the 2025-2026 national calendar). A switch to semesters would be a configuration change plus the term validator. Term weights (R2) stay configurable data.
9. **Logo deferred again** (F-004 deferred it to F-101). The receipts feature F-105 must carry the file-storage decision, or headers ship without a logo.
10. **Native date inputs** render per browser locale. The `ar` UX must be checked in the AR e2e screenshots; a picker component can come later (ADR-0012 §5).

### Gate 2 questions (recommendation first)
1. **Establishment-scope mechanism and composite tenant FKs → new ADR-0014.** **Recommend:** accept and write ADR-0014 "Establishment access scope and tenant-safe references". Draft decision:
   - (a) Membership grants are exposed to all modules through `shared.security` (`Role`, `AccessGrant`, `AccessGrants`, `EstablishmentAccess`). Establishment checks are `@PreAuthorize("@establishmentAccess.can(#establishmentId, …)")` on every `{establishmentId}` operation, marked `x-establishment-scoped` in the contract and enforced by ArchUnit and a contract-driven IT.
   - (b) RLS stays tenant-only.
   - (c) Every FK between tenant-owned tables includes `tenant_id`, because RI checks bypass RLS.
   - (d) Establishments stay in `platform`; `Cycle` is a `platform` enum mirrored by the `academic` catalog.

   *Alternative:* encode establishment grants as Spring authorities strings (`EST_DIRECTOR_<uuid>`). That needs no shared types, but it is stringly-typed and harder to audit.
2. **What the OWNER may edit in step 1.** **Recommend:** `legalNameAr`, `taxId`, `phone`, `email`, `addressFr/Ar`. `legalNameFr` stays read-only for the owner, because it identifies the customer contract and is the console search key; support changes it in the console. *Alternative:* `legalNameFr` editable by the owner too (audited as `organization.updated`).
3. **Logo.** **Recommend:** defer to F-105 (first printed document) with a file-storage ADR. F-101 shows a placeholder. *Alternative:* minimal storage now (`organization_logo` table, `bytea` ≤ 256 KB, PNG/JPEG re-encoded server-side, no SVG), with an ADR-0015 in this feature. That adds about 1 endpoint, image-processing code and a sanitisation review.
4. **Class name language.** **Recommend:** a single `name` (a code like `7B1`, `4M2`) used in both languages. *Alternative:* an optional `nameAr`, which needs a second pattern and more fields for little value.
5. **Owner of services.** **Recommend:** `finance` (`school_service`), since F-104/F-105 price, subscribe and invoice them. *Alternative:* `academic` (spec Modules line), which would make finance depend on academic for its core catalogue.
6. **Term count.** **Recommend:** configuration property `myschool.academic.terms-per-year = 3` (platform-wide), DB allows 1..6. *Alternative:* per-establishment setting now, which no customer needs yet.
7. **Dev seed.** **Recommend:**
   - org A fully set up (`DONE`), so existing flows are unchanged;
   - org B empty, reached through the seeded `owner.b` invitation;
   - **no new Keycloak dev user** (no `docker compose down -v`); DIRECTOR is covered by ITs and stub e2e.

   *Alternative:* add `director.a@myschool.local` (another `down -v`).
8. **Offered-level selection without version (last write wins).** **Recommend:** accept. *Alternative:* require the year's `version` and bump it on every selection change.
9. **Wizard landing.** **Recommend:** only the home page redirects an OWNER with incomplete setup. Other pages stay reachable, and an establishment added after `DONE` is handled in Settings. *Alternative:* redirect from the `(app)` layout on every page until `DONE`.
10. **Audit scope.** **Recommend:** only `organization.updated`, `establishment.*` and `setup.completed`. *Alternative:* also audit academic years/classes/services now (cheap, but noise until F-005 defines tenant audit).

### Gate 2 decisions (2026-12-17)
The user approved the design and all ten recommendations:
1. ADR-0014 written and accepted (establishment scope check, composite tenant FKs, establishments in `platform`).
2. The owner edits `legalNameAr`, `taxId`, `phone`, `email` and the addresses; `legalNameFr` stays platform-only.
3. Logo deferred to F-105, with a file-storage ADR.
4. One class `name` (code, e.g. `7B1`) for both languages.
5. Services owned by `finance` (`school_service`).
6. Term count: platform-wide setting, 3; the database allows 1–6.
7. No new Keycloak director user in the seed.
8. Offered-level bulk save: last write wins, no `version`.
9. Wizard redirect from the home page only.
10. Audit only organization, establishment and setup completion.
