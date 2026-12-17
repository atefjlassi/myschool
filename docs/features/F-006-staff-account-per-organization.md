# F-006 — One staff account per organization

- **Release:** R0
- **Status:** approved (2026-12-17), requested by the user; decision in ADR-0013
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
