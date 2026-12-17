# F-006 — One staff account per organization

- **Release:** R0
- **Status:** approved (2026-12-17), requested by the user; decision in ADR-0013 · **design approved (Gate 2, 2026-12-17)**
- **Modules:** `identity` (memberships, invitations, Keycloak lookup), database (new migration), dev seed; frontend: invitation pages, platform console, e2e
- **Builds on:** F-002 (memberships, tenant switch), F-004 (invitations, console) — ADR-0003, 0009, 0011, 0013
- **Roles:** `PLATFORM_ADMIN` (invites), invitees (accept); all tenant users indirectly

## Why
A school's staff account must belong to that school only. A teacher working in two private schools must use two accounts with two emails, so no school sees the other through a shared account. Parents keep one account across their children's schools, and anyone keeps switching between establishments inside one organization.

## User stories
- As an owner, I want my staff accounts to be used only for my organization, so another school cannot reach my data or see who works for me through them.
- As a platform admin, I want to know immediately when the email I invite already belongs to another organization's staff (or to an account elsewhere for a staff role), so I ask for another email.
- As an invitee, I want a clear message when my account cannot join this organization, telling me to use another email.
- As a parent with children in two schools, I keep one account and switch between them.

## Acceptance criteria
**Rule (staff roles: `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`; family roles: `PARENT`, `STUDENT`)**
- **AC-1** Given an account with a staff role in organization A, when a membership of any role in organization B is written, then it is refused.
- **AC-2** Given an account with any role in organization A, when a staff membership in organization B is written, then it is refused.
- **AC-3** Given an account with only family roles in A, when a family membership in B is written, then it succeeds.
- **AC-4** Given an account in A, when any other role in A is added (e.g. a teacher who is also a parent at A), then it succeeds.
- **AC-5** AC-1/AC-2 hold in the database itself: two concurrent transactions that would together break the rule cannot both commit (IT with parallel inserts), and `myschool_app` still cannot read other tenants' memberships (isolation harness extended).

**Invitations**
- **AC-6** Accepting an invitation whose role and the accepting account's memberships break the rule returns `409 invitation.accountInOtherOrganization`; no membership is written, the invitation stays `PENDING`, the active organization does not change, and an `invitation.accepted` audit row with outcome `denied` is recorded (no email in it).
- **AC-7** The accept page shows that error in FR and AR: « Ce compte appartient déjà à une autre organisation. Demandez une invitation avec une autre adresse e-mail. » / « هذا الحساب مرتبط بمؤسسة أخرى. اطلب دعوة بعنوان بريد إلكتروني آخر. » with a logout button (so the person can sign in with the other account).
- **AC-8** Platform console: creating or resending an `OWNER` invitation for an email whose Keycloak account already has a membership in another organization returns `409 invitation.accountInOtherOrganization`; the console shows it next to the email field (FR) and sends no email.
- **AC-9** An email with no Keycloak account, or an account with no membership elsewhere, is invited as today (F-004 AC-2 unchanged).

**Switcher and seed**
- **AC-10** The tenant switcher appears only for accounts with ≥ 2 organizations (unchanged rule); with AC-1/AC-2 that is only family-only accounts. `GET /me` is unchanged.
- **AC-11** Dev seed: `teacher@myschool.local` is replaced by `teacher.a@myschool.local` (TEACHER @ A) and `teacher.b@myschool.local` (TEACHER @ B); a new `parent@myschool.local` is PARENT @ A and @ B. README dev-users table updated.
- **AC-12** F-002 tests that switched tenants with the teacher (stub e2e `tenant-switch.spec.ts`, full-stack AC-25, backend ITs) use `parent@` instead and still pass; a new test proves `teacher.a@` sees no switcher.

## Business rules
- Staff/family classification is fixed by role (above); a future role must be classified when added (enforced by a test listing all roles).
- The check uses the **account** (Keycloak user id = our user id), not the email text: an account whose email changes keeps its memberships.
- Memberships that are later removed (F-107) free the account: an account with no membership left may join another organization.
- Tenant-sent staff invitations (F-107) do **not** check at creation (privacy, ADR-0013 §3.4); only acceptance refuses.
- Existing data: none in production. The design must state how the migration behaves if a violating row exists (fail the migration with a clear message; dev seed is fixed first).

## Data
- New migration (never edit committed ones): the database guard of ADR-0013 §3.1. Mechanism chosen in design; requirements: race-safe, works for `myschool_app` (non-owner, NOBYPASSRLS), does not widen what `myschool_app` can read across tenants.
- No new PII. Seed changes as AC-11.

## API
- New problem code `invitation.accountInOtherOrganization` (409) on:
  - `POST /api/v1/invitations/{token}/accept`
  - `POST /api/v1/platform/organizations/{organizationId}/invitations`
  - `POST /api/v1/platform/organizations/{organizationId}/invitations/{invitationId}/resend`
- Contract change first in `docs/api/openapi.yaml` (example + description); no new endpoints.

## UI
- Accept page (FR/AR): error state of AC-7 with a logout action.
- Console invite form and resend action (FR): field error « Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse. »
- Glossary: "Staff role / Rôle du personnel / دور الإطار" and "Family role / Rôle familial / دور عائلي".

## Out of scope
- Merging or splitting existing accounts, or moving an account between organizations.
- Login by phone for parents (ADR-0003, R3).
- Tenant-side staff management (F-107); it reuses this rule.
- Cross-organization views for a promoteur with several legal entities (already out of scope since F-002).

## Open questions
- None blocking. Database mechanism and the migration's behaviour on violating rows are decided in design (Gate 2).

## Design

Status: draft for Gate 2 (2026-12-17). Module: `identity` only. There are no new endpoints and no new module events. `MembershipChanged` is unchanged.

### 0. Corrections to the inputs
- **Account id.** "Keycloak user id = our user id" (Business rules) is wrong. `app_user.id` and `app_user.keycloak_sub` are different UUIDs (seed: `…0204` and `…0104`). The rule uses **`app_user.id`**. The console maps Keycloak id → `app_user.keycloak_sub` → `app_user.id`. A Keycloak account without an `app_user` row has never signed in, so it has no memberships and the invitation is allowed (AC-9).
- **Dev users.** The dev users are in `docker/keycloak/myschool-users-0.json`, not `myschool-realm.json`. Their `id` is our `keycloak_sub`.
- **Audit outcome.** AC-6 asks for outcome `denied`. Today `AuditLog.failure()` records every non-403 `ApiProblemException` as `error` (§5.4).
- **Fixture impact.** The backend fixture `TenantFixture.TEACHER_AB` (TEACHER @A and @B) breaks the rule. It is used by about 10 ITs (MembershipRlsIT, MeControllerIT, ActiveTenantControllerIT, ArchivedOrganizationIT, MembershipConstraintsIT, MembershipRepositoryIT, AuthoritiesIT, Platform*IT). See §8.

### 1. Role classification (single source per language)
- **Java.** `Role.isStaff()` returns true for `OWNER, DIRECTOR, SECRETARY, ACCOUNTANT, TEACHER` and false for `PARENT, STUDENT`. Implement it as an exhaustive `switch` with no `default`, so adding an enum value without classifying it does not compile. It lives in `identity.internal.domain.Role`.
- **SQL.** `membership_role_is_staff(role text) RETURNS boolean`, `IMMUTABLE`, `LANGUAGE sql`/`plpgsql`. It uses a `CASE` over the 7 roles and raises `22023` for any other value. A role added to `ck_membership_role` without being classified then fails on its first write.
- **Tests.**
  - `RoleTest.isStaff_everyRole_classifiedAsAdr0013`: an explicit `EnumMap` of all 7 roles to their expected category, plus an assertion that the map covers `Role.values()`.
  - `RoleClassificationIT`: for every `Role`, the SQL function equals `isStaff()`. The `ck_membership_role` values parsed from `pg_constraint` equal `Role.values()`. An unknown role raises.

### 2. Database guard (P0 class) — `V202612171000__identity_account_binding.sql`

**Decision.** Adopt the hypothesis with three changes:
- (a) Serialize on a per-user row of a new table, not on `app_user`.
- (b) Split it into a per-user header and per-(user, organization) counts.
- (c) Raise a named constraint violation instead of a custom SQLSTATE.

**2.1 Tables.** Both are global, owned by `identity`, with no PII (UUIDs and counts only).

| Table | Columns | Constraints |
|---|---|---|
| `account_binding` (header, one row per user) | `user_id UUID PK FK app_user(id)`, `tenant_count INT NOT NULL DEFAULT 0`, `staff_tenant_id UUID NULL FK organization(id)`, `lock_version BIGINT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` | `ck_account_binding_staff_single_org CHECK (staff_tenant_id IS NULL OR tenant_count = 1)`, `CHECK (tenant_count >= 0)` |
| `account_binding_tenant` | `user_id UUID FK app_user(id)`, `tenant_id UUID FK organization(id)`, `staff_count INT NOT NULL`, `family_count INT NOT NULL`, `updated_at` | `PK (user_id, tenant_id)`, `CHECK (staff_count >= 0 AND family_count >= 0)`. A row whose counts are both 0 is deleted. |

- Neither table has `created_by`, `updated_by` or `version`. They are derived bookkeeping maintained only by the trigger and are never an entity. They are explicitly not "tenant-owned business tables".
- The PKs are the only indexes. Every access is by `user_id` or by `(user_id, tenant_id)`.

**2.2 Privileges and RLS (does not widen `myschool_app`).**
- `REVOKE ALL ON account_binding, account_binding_tenant FROM PUBLIC, ${app_role}`. This is required because `V202612141000` default privileges grant CRUD on every new table.
- `ENABLE ROW LEVEL SECURITY` **without** `FORCE` and **without any policy**. This is a second barrier: a non-owner sees nothing even if a grant reappears. The owner (and therefore only the definer functions and migrations) bypasses it.
- `myschool_app` gets `42501` on any direct access.

**2.3 Functions.** All are owned by the Flyway user `myschool_owner`. Definer functions use `SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp` and schema-qualify every object (`public.account_binding`).
1. **`account_binding_apply()`**, the trigger function. Run `AFTER INSERT OR DELETE OR UPDATE OF role, status ON membership FOR EACH ROW`. The UPDATE trigger has `WHEN (OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status)`. It reads **only `OLD`/`NEW` and the two binding tables, never `membership`**. This matters because FORCE RLS on `membership` also filters the owner, so a definer function reading `membership` would see only the caller's tenant and self rows. Steps:
   1. `user_id := coalesce(NEW.user_id, OLD.user_id)`.
   2. **Lock.** `INSERT INTO account_binding(user_id) VALUES (…) ON CONFLICT (user_id) DO UPDATE SET lock_version = account_binding.lock_version + 1`. This takes a row lock that every writer for this user takes first.
   3. Apply deltas. If `OLD.status = 'ACTIVE'`, subtract 1 from `OLD`'s category in `(user, OLD.tenant_id)`. If `NEW.status = 'ACTIVE'`, upsert +1 for `NEW`'s category in `(user, NEW.tenant_id)`. Then delete the zero rows.
   4. Recompute from `account_binding_tenant WHERE user_id = …`. `n` is the number of organizations. `staff_tenant` is the organization with `staff_count > 0`, if any. If `n > 1` and any `staff_count > 0`, `RAISE EXCEPTION 'account is bound to another organization (ADR-0013)' USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_account_binding_staff_single_org', DETAIL = 'user_id=<uuid>'`. A user id is not PII here, but tenant ids are not put in the message.
   5. `UPDATE account_binding SET tenant_count = n, staff_tenant_id = …, updated_at = now()`. The CHECK constraint is the declarative backstop and has the same name.
2. **`membership_identity_immutable()`**: `BEFORE UPDATE OF tenant_id, user_id ON membership`. It raises `23514`/`ck_membership_identity_immutable` when either value changes. No code moves a membership (Hibernate `@TenantId` is not updatable). This keeps the delta logic one-user and deadlock-free.
3. **`account_binding_truncate()`**: `AFTER TRUNCATE ON membership FOR EACH STATEMENT`. It truncates both binding tables. The test fixture truncates with `CASCADE` from `app_user`, which also covers them through the FK.
4. **`account_binding_allows(p_user_id uuid, p_tenant_id uuid, p_role text) RETURNS boolean`**: `SECURITY DEFINER STABLE`, `EXECUTE` granted to `${app_role}`. It returns `NOT EXISTS (a row for p_user in another tenant with counts > 0 AND (membership_role_is_staff(p_role) OR that row or any other row has staff_count > 0))`. It returns no ids and no counts. This is the read path of §4 and §5; see Gate 2 Q1.
- `REVOKE EXECUTE` on the trigger functions from `PUBLIC` and `${app_role}`. Trigger firing does not need `EXECUTE`.

**2.4 Why this is race-safe.** Every write for user U first writes U's header row.
- **READ COMMITTED (the app default).** The second transaction waits on the row lock. Its next statements in the volatile plpgsql function then take a new snapshot, so the recompute sees the first transaction's committed counts and raises.
- **REPEATABLE READ / SERIALIZABLE.** `ON CONFLICT DO UPDATE` on a row changed or inserted after the snapshot raises `40001`. Either way, at most one commits.
- **Rejected alternatives:**
  - `SELECT … FROM app_user FOR UPDATE` **deadlocks**. Both inserters first take `FOR KEY SHARE` on `app_user` through the `fk_membership_user` RI trigger (which fires before ours, by name order), then both request `FOR UPDATE`.
  - `FOR NO KEY UPDATE` on `app_user` avoids that deadlock, but it under-protects in REPEATABLE READ (lock without a write gives no `40001`, and the recompute uses the old snapshot). It also contends with `UserProvisioner`'s upsert.
  - An advisory lock has the same REPEATABLE READ gap, plus hash namespace sharing.
- Multi-row statements touching several users lock headers in row order. A cross-order deadlock gives `40P01` and is retried by nobody, but no such path exists (the fixture runs single-threaded). This is accepted.

**2.5 Migration order (one transaction).**
1. Create tables, revokes, RLS and functions.
2. `LOCK TABLE membership IN SHARE ROW EXCLUSIVE MODE`, so no write slips between backfill and trigger creation.
3. `set_config('app.platform','on',true)`. The owner is subject to FORCE RLS, as in the seed.
4. Check for violations from `membership WHERE status = 'ACTIVE'` grouped by user. If any exist, `RAISE EXCEPTION 'F-006: % account(s) break ADR-0013 (staff role plus another organization): user ids %. Local dev: docker compose down -v (README). Other environments: fix memberships before migrating.'`, listing at most 10 ids.
5. Backfill `account_binding_tenant`, then `account_binding`.
6. Reset `app.platform` to `''`.
7. Create the three triggers.

**2.6 Seed vs migration (Flyway runs pending versioned migrations first, then changed `R__` repeatables; `db/seed/local` is only on the `local` profile path).**
- **Fresh DB** (CI, Testcontainers, `down -v`): the guard migration backfills nothing. Then the new `R__local_seed.sql` inserts through the trigger. This proves `parent@` in A+B and teacher.a/teacher.b pass.
- **Existing dev DB:** the guard migration runs **before** the changed seed and sees `teacher@` TEACHER @A+@B, so it **fails with the message above**. This is intended. Keycloak imports `myschool-users-0.json` only when the realm does not exist (docker-compose comment), so the new dev users already require `docker compose down -v`, which also resets Postgres. See Gate 2 Q4 for the alternative.
- Production and CI: no data, so it is a no-op.

### 3. Seed (AC-11)

| Keycloak id (`keycloak_sub`) | `app_user.id` | Email | Memberships |
|---|---|---|---|
| `…0104` (kept) | `…0204` (kept) | `teacher.a@myschool.local` (was `teacher@`), locale `ar` | `…0303` TEACHER @A |
| `…0105` (new) | `…0205` | `teacher.b@myschool.local`, `fr` | `…0305` TEACHER @B |
| `…0106` (new) | `…0206` | `parent@myschool.local`, `fr` | `…0306` PARENT @A, `…0307` PARENT @B |

- `myschool-users-0.json`: rename `teacher@` to `teacher.a@` (username and email), and add teacher.b and parent with the dev password convention.
- `R__local_seed.sql`:
  - Insert the new users and memberships.
  - Drop membership `…0304`.
  - Add `UPDATE app_user SET email = 'teacher.a@…' WHERE id = '…0204'`, since `ON CONFLICT DO NOTHING` keeps old values. `UserProvisioner` also overwrites it from the token.
- README dev-users table.

### 4. Backend: accept (AC-6)
- **`AccountBindings`** (`identity.internal.domain`, `@Repository`, JdbcClient) exposes `boolean allows(UUID userId, UUID tenantId, Role role)` → `SELECT account_binding_allows(?, ?, ?)`. ArchUnit restricts callers to `identity.internal.invitation..` (and F-107 later).
- **Where the check goes.** In `PublicInvitationService.accept`, inside the existing `runInTenant` transaction, **after** the locked-row checks (REVOKED, ACCEPTED/idempotent same user, expired, organization open) and **after** `emailMatches`, and **before** `grantMembership`. Only the owner of the invited mailbox learns the binding bit. If `!allows(user.userId(), tenantId, invitation.getRole())`, throw `ApiProblemException(409, INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION, "Account is bound to another organization")`.
- **Race net.** `grantMembership`'s `saveAndFlush` (insert or reactivation) catches `DataIntegrityViolationException`. `AccountBindingViolation.matches(e)` walks the cause chain for a `PSQLException` whose `ServerErrorMessage.getConstraint()` is `ck_account_binding_staff_single_org`, or a Hibernate `ConstraintViolationException.getConstraintName()` with that name. On a match it throws the same 409. Either way the transaction rolls back: no membership, invitation stays `PENDING`, no `MembershipChanged`, no active-tenant switch (the BFF only switches on 200).
- **Audit.** The existing `auditLog.guard` writes `invitation.accepted` with `tenant_id`, actor `user_id`, `target_id = invitationId`, outcome **`denied`** (§5.4) and `error_code`. It contains no email.
- Logs: there is no new log line beyond the problem handler's (no email).
- `preview` and the anonymous `requestAccount` are unchanged (Gate 2 Q5).

### 5. Backend: console create/resend (AC-8, AC-9) and shared changes
1. **Create.** Inside `auditLog.guard`, after `requireOrganization` and **before** `runAsPlatformInTenant` (Keycloak is never called inside a DB transaction): `keycloak.findUserIdByEmail(normalized)`, then `appUserRepository.findByKeycloakSub(kcId)` (`app_user` has no RLS). If a user is found, check `AccountBindings.allows(userId, organizationId, role)` inside the `runAsPlatformInTenant` block, before `existsByEmailAndRoleAndStatus`. Refused: 409, no row, no email.
2. **Resend.** The same check, using the invitation's email and role. The rule "no Keycloak call inside a DB transaction" is kept in three steps:
   1. A short read-only `runAsPlatformInTenant` reads the pending invitation's email and role.
   2. Keycloak lookup and `app_user` mapping.
   3. The existing locked block re-checks `PENDING`, calls `allows`, then rotates the token.
   This costs one extra `platform.access` audit triplet per resend, which is acceptable.
3. **Keycloak unavailable.** `503 identity.providerUnavailable` (fail closed, Gate 2 Q2).
4. **`AuditLog.failure`.** Treat `ProblemCodes.INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION` as `DENIED`, alongside 403, using a `DENIED_CODES` set in `shared.web.ProblemCodes`. This gives `denied` on accept, create and resend.
5. **`ProblemCodes.INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION = "invitation.accountInOtherOrganization"`**. Unmatched `DataIntegrityViolationException`s keep their current handling.

### 6. Contract (`docs/api/openapi.yaml`): non-breaking, additive
- `components.responses.Conflict.description`: append `` `invitation.accountInOtherOrganization` (ADR-0013: the account, or the Keycloak account of the invited email, already belongs to another organization in a way the staff/family rule forbids) ``.
- **`createInvitation`**: append to the description: "Refused with `409 invitation.accountInOtherOrganization` when the email's Keycloak account already has an active membership in another organization (ADR-0013); nothing is stored or sent. Keycloak unavailable: `503 identity.providerUnavailable`." Add `'503': $ref ServiceUnavailable`.
- **`resendInvitation`**: the same sentence. Add `'503'`.
- **`acceptInvitation`**: append "Refused with `409 invitation.accountInOtherOrganization` when the signed-in account holds a staff role in another organization, or the invited role is a staff role and the account belongs to another organization (ADR-0013). Nothing is written; the invitation stays pending." Optionally add an inline `409` example with this code.
- New responses on existing operations (`503` on create/resend) are additive for the generated TS client. This is **not breaking**, but the BFF must handle them (§7).

### 7. Frontend
- **`src/lib/api/problem.ts`**: add the code to the known codes list.
- **Accept (AC-7).**
  - `AcceptInvitationButton` shows `errors.api.invitation.accountInOtherOrganization` with the **logout form**, the same branch as `emailMismatch`. Make it a `LOGOUT_CODES` set.
  - `accept/actions.ts` needs no change: 409 is already returned as a code.
  - FR: « Ce compte appartient déjà à une autre organisation. Demandez une invitation avec une autre adresse e-mail. »
  - AR: « هذا الحساب مرتبط بمؤسسة أخرى. اطلب دعوة بعنوان بريد إلكتروني آخر. »
- **Console (AC-8).**
  - The invite action maps the code to `fieldErrors.email = 'invitation.accountInOtherOrganization'`, which `InviteOwnerForm` renders under the email field.
  - Resend: `InvitationList` shows the same text for that code.
  - Key `platform.invitations.errors.accountInOtherOrganization`. FR: « Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse. » AR (same key in `ar.json`): « هذا العنوان مرتبط بحساب في مؤسسة أخرى. استعمل عنوانا آخر. »
  - [VERIFY] the namespace `TextField` uses to translate field-error codes; put the key there if it differs.
- **Glossary** (`docs/product/glossary`): Staff role / Rôle du personnel / دور الإطار; Family role / Rôle familial / دور عائلي.
- **Tests.**
  - Vitest:
    - `InvitationPreviewCard.test` gets the new code: message plus logout form, fr and ar.
    - `forms.test`: field error on invite, row error on resend.
    - `actions.test` (organizations): code mapped to `fieldErrors.email`.
  - Stub backend (`e2e/stub/api.mjs`, `data.mjs`):
    - `teacher@` becomes `teacher.a@` and `teacher.b@`; add `parent@` (A+B).
    - Accept returns 409 for a dedicated stub token.
    - Invite returns 409 for `bound@stub.local`.
  - e2e:
    - `tenant-switch.spec.ts` uses `parent@`, plus "teacher.a sees no switcher" (AC-12).
    - `invitation.spec.ts`: 409 state in fr **and** ar with logout.
    - `platform-console.spec.ts`: field error.
  - Full stack:
    - AC-25 in `fullstack.spec.ts` uses `parent@`.
    - New: admin invites `teacher.a@myschool.local` as OWNER of El Amal and gets the field error (real Keycloak and DB; covers §0's sub→id mapping).

### 8. Backend tests

| AC | Test |
|---|---|
| AC-1..4 | `AccountBindingGuardIT` (as `myschool_app` in tenant scope through the fixture). Matrix: staff A + any B refused (`23514`, constraint name); family A + staff B refused; family A + family B ok; teacher A + parent A ok; REVOKED A frees B; reactivating REVOKED A while in B refused; `PARENT→TEACHER` role update in A while in B refused; DELETE frees; tenant/user change refused; `account_binding_verify` (owner, recompute under `app.platform`) equals the tables after the matrix. |
| AC-5 race | `AccountBindingConcurrencyIT`: two `myschool_app` connections in tenants A and B, latch so both insert before either commits, for (TEACHER, TEACHER) and (TEACHER, PARENT). Exactly one commits; the other gets `23514` (READ COMMITTED) or `40001` (REPEATABLE READ variant). |
| AC-5 isolation | Extend `RlsCoverageIT` with an explicit exception for `account_binding_tenant` (has `tenant_id`): RLS on, not forced, **zero policies**, `has_table_privilege(app, …)` false for SELECT/INSERT/UPDATE/DELETE on both tables, no entity mapping. New `AccountBindingPrivilegesIT`: app role SELECT/INSERT/DELETE gives `42501`; trigger functions not executable; `pg_proc`: definer plus `proconfig` contains `search_path`, owner = Flyway user; `account_binding_allows` returns only a boolean. `MembershipRlsIT` (tenant B still cannot read A's rows) stays green after the fixture change. |
| Migration | `AccountBindingMigrationIT`: Flyway `target` = previous version, insert a violating pair as owner, migrate, then expect an exception with the message; a clean dataset is backfilled correctly. |
| Roles | §1 tests. |
| AC-6 | `InvitationAcceptIT`: bound account gets 409 with code; invitation `PENDING`; no membership; `setActiveTenant` never called; audit row `invitation.accepted` `denied` with `error_code` and no email anywhere in the row; family invitation (fixture-inserted PARENT invitation) for a parent of A succeeds. Race net: `@MockitoSpyBean AccountBindings` returns true, the trigger fires, and the response is still 409. |
| AC-8/9 | `PlatformInvitationControllerIT` (Keycloak mocked): create and resend for a bound account give 409, mailer never called, no row/rotation, audit `denied`; no Keycloak account gives 201; Keycloak account without `app_user` gives 201; Keycloak 503 gives 503. |
| AC-10..12 | `TenantFixture`: `TEACHER_AB` becomes `PARENT_AB` (PARENT @A+@B) plus `TEACHER_A`; update the switch, me, archived and RLS self-read ITs. `LocalSeedIT` gets the new expectations. `KeycloakRealmIT` and `KeycloakInvitationIT` use `teacher.a@` and `parent@` for the tenant-switch attribute test. `MeControllerIT`: `TEACHER_A` lists one organization. |

### 9. Risks and [VERIFY]
- **Counter drift (P0 class).** The counts are only as right as the trigger coverage. Mitigations: tenant/user immutability, the TRUNCATE trigger, an FK cascade on fixture truncation, and the verify recompute in ITs. Disabling triggers (`session_replication_role = replica`, `ALTER TABLE … DISABLE TRIGGER`) is owner/superuser-only. Add a runbook line: never bulk-load `membership` with triggers off.
- **Residual oracle.** Any enforcement of a cross-tenant invariant leaks one bit to whoever can attempt the write. `account_binding_allows` exposes exactly that bit and nothing more, and only for `myschool_app` code. This is an exception to ADR-0009 §4 ("self-read is the only cross-tenant read outside `runAsPlatform`"), so it needs recording (Q1).
- **Future tenant audit views (F-107).** An `invitation.accepted denied accountInOtherOrganization` row in org B tells B's viewers that this accepting account is bound elsewhere. Today audit is platform-read only (ADR-0010). F-107 must hide this code from tenant views or accept the leak (the invitee was told anyway).
- **[VERIFY]**
  - Flyway's user is the table owner in every environment (definer functions run as owner).
  - plpgsql statement snapshots under READ COMMITTED in PG 18; the concurrency IT is the proof.
  - The `TextField` error-key namespace.
  - The Keycloak `email` + `exact=true` search is case-insensitive in 26.8 (already relied on by F-004).

### Gate 2 questions (recommendation first)
1. **Cross-tenant read path for the pre-checks.** **Recommend:** the boolean `SECURITY DEFINER` function `account_binding_allows` (§2.3.4), used by accept and console. Record it in an **ADR-0013 amendment**: §3.1 mechanism, plus an explicit exception to ADR-0009 §4. Alternative: allow `identity.internal.invitation` to call `runAsPlatform`. That reverses ADR-0002 ("platform module only") and adds an audit triplet per invite.
2. **Keycloak down on console create/resend.** **Recommend:** fail closed with `503 identity.providerUnavailable` (as `requestAccount` does). Alternative: fail open, because accept still enforces the rule.
3. **Audit outcome for this 409.** **Recommend:** `denied` on accept, create and resend, through a `DENIED_CODES` set in `AuditLog.failure` (§5.4). Alternative: per-exception outcome override on `ApiProblemException`.
4. **Existing dev DBs.** **Recommend:** the migration fails with a clear message; devs run `docker compose down -v`, which Keycloak's new users need anyway. Alternative: a local-only versioned fix-up `db/seed/local/V202612170950__local_seed_f006.sql` that deletes membership `…0304` before the guard. This avoids the reset for Postgres but not for Keycloak.
5. **Anonymous account step (`requestAccount`) for an account bound elsewhere.** **Recommend:** unchanged. The person learns it at accept (ADR-0013 §3.2), and an anonymous endpoint should not reveal the bit.

### Gate 2 decisions (2026-12-17)
The user approved the design and all five recommendations:
1. `account_binding_allows` boolean definer function for the pre-checks; ADR-0013 amended (§5) with the ADR-0009 §4 exception.
2. Console create/resend fail closed: `503 identity.providerUnavailable` when Keycloak is down.
3. Audit outcome `denied` for `invitation.accountInOtherOrganization` via `DENIED_CODES` in `AuditLog.failure`.
4. Existing dev DBs: the migration fails with a clear message; `docker compose down -v` (README note).
5. `requestAccount` unchanged.

### Review follow-ups (2026-12-17)
- **`account_binding_allows` chaining (accepted residual risk):** the function takes any user and tenant id, so repeated calls from the app role could reveal which single organization an account belongs to. Not reachable through the API (callers pass the caller's own id or a platform-admin lookup; `AccountBindingsArchTest` restricts Java callers). Relevant only for SQL injection or a new caller; recorded in ADR-0013 §5.
- **Erasure (future INPDP feature):** `account_binding` rows are kept at `tenant_count = 0` and reference `app_user`. Deleting an `app_user` must first delete its `account_binding*` rows as the owner role (or a later migration adds `ON DELETE CASCADE` on both binding FKs; safe, since `fk_membership_user` already blocks deleting a user with memberships).
- **Data-only restores** (`pg_restore --data-only` into an existing schema): exclude `account_binding*` and restore with triggers enabled, or rebuild the binding tables from `membership` afterwards. A full restore is safe (triggers are created in post-data).
- **Referrer-Policy:** invitation pages use `strict-origin` (F-004 §6.6 updated): the token path is never sent as Referer, and the logout POST carries a real `Origin`.
