# ADR-0014 — Establishment scope, composite tenant foreign keys, establishments in `platform`

**Status:** accepted · 2026-12-17 · F-101; builds on ADR-0001 (modules), ADR-0002 (tenancy), ADR-0003 (memberships), ADR-0009 (RLS); design detail in `docs/features/F-101-establishment-setup.md` §1, §3.1 and §4

## Context
- F-101 adds the first establishment-scoped data (academic years, levels, classes, services). A `DIRECTOR` of E1 must not read or write E2 (AC-10); RLS isolates tenants only (F-002) and stays that way.
- PostgreSQL runs foreign-key checks without RLS. A plain `establishment_id REFERENCES establishment(id)` lets a tenant-A row point at a tenant-B row; Hibernate's `@TenantId` does not notice.
- Establishments are referenced by `identity` (membership FK, F-107 invitations), `academic`, `finance` and later `student`; the catalog is curriculum.

## Decision
### 1. Establishment scope is checked in one shared place
- `Role`, `AccessGrant(role, establishmentId | null)` and `AccessGrants` move to `shared.security`; identity's `CurrentUser` implements `AccessGrants` with the grants it already loads per request.
- Bean `establishmentAccess` (`shared.security.EstablishmentAccess`): `can(establishmentId, roles...)` and `scope(roles...)`. It fails closed when the principal is not `AccessGrants`.
- Every operation whose path contains `{establishmentId}` is annotated `@PreAuthorize("@establishmentAccess.can(#establishmentId, …)")` with the roles of its `x-roles`, and marked `x-establishment-scoped: true` in the contract. An ArchUnit rule fails on a controller method with an `establishmentId` parameter and no such check; one IT runs every flagged operation as a `DIRECTOR` of another establishment.
- Children always nest under `/establishments/{establishmentId}/…` and are loaded by `(id, establishmentId[, academicYearId])`; a mismatch is `404 <entity>.notFound`.
- Lists filter by `scope(...)`. Establishment scope is application-level; RLS stays tenant-only.

### 2. Composite tenant foreign keys
Every foreign key from a tenant-owned table to another tenant-owned table includes `tenant_id` on both sides (`FOREIGN KEY (tenant_id, x_id) REFERENCES x (tenant_id, id)`); parents expose `UNIQUE (tenant_id, id)` (or a wider key when a child must also match the establishment or year). `CompositeTenantFkIT` checks the whole schema. Existing single-column FKs to `organization(id)` are tenant roots and stay as they are. New code and migrations follow this rule.

### 3. Module placement
- Establishments and setup progress stay in `platform` (everyone may depend on it without a cycle; `backend/CLAUDE.md`). `platform.Cycle` is a closed enum mirrored by the catalog.
- The reference catalog and academic structure live in `academic`; school services in `finance`.
- `platform` never depends on `academic`: it asks through the SPI `SetupStepRequirement`, implemented by `academic`.
- Each module declares `allowedDependencies` explicitly (`platform`: shared; `identity`, `academic`, `finance`: platform, shared).

## Consequences
+ Cross-establishment access is denied in one audited-by-test place, and no endpoint can silently forget it.
+ Cross-tenant links are impossible at the database level, independent of RLS.
− Wider unique keys and composite FKs on every tenant table; migrations are a bit longer.
− `Role` moves to `shared` (mechanical change to F-006 code and tests).
− A `DIRECTOR` re-scoped or revoked keeps access until the grant cache expires (≤ 60 s, F-002 §5.3) on other instances.

## Amendment 2026-12-20 (F-102 Gate 2): §1b Record-scoped resources
- (a) Resources whose establishment is a mutable attribute (students) or derived from their children (families) use flat paths; the scope is part of the query that loads the record, and out-of-scope, unknown and other-tenant ids all answer `404 <entity>.notFound`.
- (b) Writes check the write-role scope on the loaded record (`403` if visible but not writable).
- (c) Families are visible to organization-wide grants and to grants covering the establishment of at least one of their students (archived included); out-of-scope students next to visible ones are projected as names + establishment only, built in one place.
- (d) An establishment in a request body is checked in the service (`403` out of scope).
- (e) These operations are marked `x-record-scope: STUDENT|FAMILY` in the contract and covered by a contract-driven IT, like `x-establishment-scoped`.
- (f) Establishment-bound references to students use the wide key `(tenant_id, establishment_id, student_id)`, so moving a referenced student to another establishment fails at the database.

## Amendment 2026-12-22 (F-103 Gate 2): §1b (g) Facts of a school year
- (g) An enrollment is a fact of its school year, not of where the student's file is today. It references the student by `(tenant_id, student_id)` and carries its own establishment through its academic year, so a student can move to another establishment while past years stay where they took place. The wide key of (f) stays for records bound to the student's **current** establishment.
- An enrollment is read with its student (read scope on the student). A write also needs the write role in the enrollment's establishment.

## Amendment 2026-12-23 (F-105 Gate 2): §1b (h) What a former school still sees
- (h) Money is received by an establishment, so payments, credit and what is due are read and written under `/establishments/{establishmentId}/…`, also when the family is not visible there by (c). The path decides the scope, not the family.
- A family is found there only when it has, in this establishment, a student today, an installment not cancelled, a payment or a credit. Otherwise `404 family.notFound`.
- When (c) hides the family, the answer holds the names, matricule and amounts of the students **with something in this establishment**, and the names of the guardians. Never a phone, an address, the student's file, the family page, or another child. `visible = false` tells the client to show no link.
- This projection is built in one place in `finance`, from `StudentApi` methods that return names only.
- (c) does not change: `/families/{familyId}` still answers `404` to a former school.
