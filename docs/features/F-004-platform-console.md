# F-004 — Platform console: organizations, plan & lifecycle, owner invitation

- **Release:** R0
- **Status:** approved (2026-12-03) · amended 2026-12-15: password reset + policy (AC-14…16) and **minimal audit log folded in from F-005** (AC-17…21), both requested by the user
- **Modules:** `platform`, `identity`, `shared` (audit); Keycloak realm (`docker/keycloak/`)
- **Builds on:** F-002 (tenancy, RLS, `runAsPlatform`, memberships, Keycloak admin client) — ADR-0002, 0003, 0008, 0009
- **Roles:** `PLATFORM_ADMIN` (us); `OWNER` (accepts invitation)

## Why
Onboarding is assisted: we create each customer after a demo. We need a minimal console to create an organization, set what they bought, invite the owner and suspend non-paying customers without losing their data.

## User stories
- As a platform admin, I create an organization with its legal info and plan, so the customer can start setup.
- As a platform admin, I invite the owner by email (and get a copyable link to send by WhatsApp/SMS), so they can log in.
- As a platform admin, I see all organizations with status, plan, student count and expiry, so I can follow up.
- As a platform admin, I change an organization's status, so I can activate, suspend or archive it.
- As an owner, I open my invitation link, set my password (or log in if I already have an account) and land in the setup wizard.
- As any user, when I forget my password, I receive a reset email in my language (FR/AR) and choose a new one.
- As the platform, I enforce a minimum password strength so school accounts are not trivially guessable.
- As a platform admin, I can see who did what on the platform (organization changes, invitations, cross-tenant access), so every sensitive action is traceable.

## Acceptance criteria
- **AC-1** Given I am platform admin, when I create an organization with legal name (FR required, AR optional), contact phone and plan (max students, expiry date), then it is created with status `TRIAL` and a unique slug.
- **AC-2** Given an organization, when I invite an owner with an email, then an invitation (single use, valid 7 days) is created, an email is sent in the chosen language (FR/AR), and the invitation link is shown to me to copy.
- **AC-3** Given the invitee has no account, when they open a valid link, then they set a password and are logged in with an `OWNER` membership on that organization.
- **AC-4** Given the invitee already has an account (other organization), when they open the link and log in, then an `OWNER` membership is added — no second account is created.
- **AC-5** Given an expired or already-used link, when opened, then a clear FR/AR message is shown and nothing is created.
- **AC-6** Given I am platform admin, I can resend or revoke a pending invitation.
- **AC-7** Status transitions allowed: `TRIAL→ACTIVE`, `TRIAL|ACTIVE→SUSPENDED`, `SUSPENDED→ACTIVE`, `SUSPENDED→ARCHIVED`, `ARCHIVED→SUSPENDED` (2026-12-29, IMP-001: the console says "Réactiver"; data and users are back, read-only, until it is activated). Others return `409` with code `organization.invalidTransition`.
- **AC-8** Given an organization is `SUSPENDED`, when any tenant user calls a write endpoint, then `403` with code `organization.suspended`; reads still work; the UI shows a banner.
- **AC-9** Given an organization is `ARCHIVED`, tenant users cannot log in to it; data is kept.
- **AC-10** The organization list shows name, status, plan max students, current active students, expiry date, created date; filter by status; search by name.
- **AC-11** Given expiry date is within 15 days, the owner sees a banner in the app (no automatic suspension in R1).
- **AC-12** Non-platform-admin users get `403` on every `/api/v1/platform/**` endpoint.
- **AC-13** Every create/status change/invitation is recorded in the audit log with the admin's identity.
- **AC-14** *Password reset.* The Keycloak realm has `resetPasswordAllowed: true` and SMTP configured: **local** → Mailpit (`mailpit:1025`, no TLS); **other environments** → Brevo SMTP relay (STARTTLS, credentials from the secret store, never in the realm file). Given a user clicks "Forgot password?" / "نسيت كلمة المرور؟" and enters their email, then they receive an email in their locale (FR/AR) with a single-use link valid **30 minutes**, set a new password and can log in. An unknown email shows the same neutral message (no account enumeration).
- **AC-15** *Password policy* on the realm, applied to invitation password setup (AC-3), resets (AC-14) and admin-set passwords: minimum length **10**, maximum **128**, not equal to username or email, not one of the last **3** passwords. Violations show Keycloak's FR/AR messages. Existing dev users are unaffected until they change their password.
- **AC-16** Emails sent by Keycloak use a fixed sender (`no-reply@<domain>`, display name "MySchool") and the realm's FR/AR email templates; locally they are visible in Mailpit (http://localhost:8025). The F-002 brute-force protection stays on.

### Audit log (minimal, folded in from F-005)
- **AC-17** An `audit_event` table records: when, actor (`app_user` id, or `system`), whether it ran under `runAsPlatform`, tenant (nullable), action code (e.g. `organization.created`, `organization.statusChanged`, `invitation.sent|resent|revoked|accepted`, `platform.access`), target type + id, outcome (`ok|denied|error`), reason (for platform access), correlation/request id. **No personal data** in it (ids only; no emails, names, tokens).
- **AC-18** It is **append-only**: the application role can `INSERT` and `SELECT` but not `UPDATE`/`DELETE` (DB grants + a test proving `UPDATE`/`DELETE` fail).
- **AC-19** Every F-004 platform action (AC-1, AC-2, AC-6, AC-7, invitation acceptance AC-3/AC-4) writes its audit event **in the same transaction** as the action; a failed/denied action writes an `error`/`denied` event that survives the rollback.
- **AC-20** `runAsPlatform` writes `platform.access` events (`started` → `ok|error`, and `denied`) to the audit log in addition to the structured log (replaces the F-002 log-only behaviour).
- **AC-21** Platform console: an audit page listing events, newest first, filterable by organization, action and date range, paginated. Platform admins only; tenant users cannot read platform audit events (tenant-facing audit = F-005).
- **AC-22** (2026-12-29, BUG-001) Given an account that already has the invited role in the organization, when I invite its email again or resend a pending invitation, then `409 invitation.alreadyMember` is returned, nothing is stored or sent, and the message is shown under the email field. Only an active membership counts: a person whose access was removed can be invited again.

## Business rules
- Slug: lowercase, from legal name, unique, editable before activation only.
- Plan in R1 is informational + a soft limit: exceeding max students shows a warning to the owner, never blocks enrollment.
- Tax ID (matricule fiscal) optional at creation, required before the first receipt is issued (F-105). Format **[VERIFY]**.

## Data
- `Organization` (platform-owned, no `tenant_id` — it *is* the tenant): id, slug, legalNameFr, legalNameAr, taxId, phone, email, address, logo, status, planMaxStudents, planExpiresAt, createdAt.
- `Invitation`: id, tenantId, email, role, tokenHash, expiresAt, acceptedAt, revokedAt, language.
- `Membership` (ADR-0003): userId, tenantId, establishmentId (null = all), role.

## API (sketch, architect to finalize)
- `POST/GET /api/v1/platform/organizations`, `GET/PATCH /api/v1/platform/organizations/{id}`, `POST .../{id}/status`
- `POST /api/v1/platform/organizations/{id}/invitations`, `POST .../invitations/{id}/resend|revoke`
- `GET /api/v1/invitations/{token}` (public: shows org name + validity), `POST /api/v1/invitations/{token}/accept` (authenticated)

## UI
- Platform console (FR only is acceptable — internal tool): organization list, create form, detail page with status actions and invitations.
- Public invitation page (FR/AR) → Keycloak registration/login → redirect to setup wizard (F-101).

## Out of scope
Tenant-facing audit (who viewed/changed student or payment data — F-005), audit retention/archiving policy, self-serve signup, subscription billing/invoices to customers, automatic suspension at expiry, support impersonation ("log in as"), SMS sending.

## Decisions
1. Email provider: **Brevo** (transactional API, FR/AR templates). Behind an `EmailSender` port so it can be swapped; local profile uses Mailpit. **Keycloak emails (password reset, AC-14) use Brevo's SMTP relay**, since Keycloak only speaks SMTP — two integrations, one provider. (Brevo also offers SMS — candidate for R3, coverage of Tunisian numbers **[VERIFY]**.)
2. No support access to tenant data in R1. Later: read-only support mode with explicit owner consent + audit.

## Constraints from F-002 (for the design)
- `runAsPlatform` cannot write tenant-owned rows (Hibernate stamps the root tenant): creating the `OWNER` membership on invitation acceptance must run in the **target tenant's scope**, in `identity` (module direction `identity → platform → shared`; `platform` never depends on `identity` — use an event or an `identity` service).
- Keycloak user creation/password setup goes through the backend's admin client (ADR-0009 §5 service-account risk applies).

## Open questions (from the 2026-12-15 amendment)
1. **Sending domain** for `no-reply@…` in non-local environments: needs SPF/DKIM records at Brevo. Which domain will MySchool use? *Proposed default: configurable `MAIL_FROM`; local `no-reply@myschool.local` (Mailpit); the real domain is decided before the first deployment — not blocking F-004.*
2. Email branding (logo, colours) in Keycloak emails: keep Keycloak's default template in R0, or a simple MySchool theme? Proposed: default template, MySchool name only. **Superseded by F-007 (2026-12-19):** emails get a MySchool theme, one language per user.

## Design

Architect, 2026-12-15. Proposed defaults of the open questions are adopted (configurable `MAIL_FROM`, local `no-reply@myschool.local`; Keycloak default email template with the name "MySchool"). Contract: `docs/api/openapi.yaml` (tags `platform-organizations`, `platform-invitations`, `platform-audit`, `invitations`; `identity` extended). New ADRs: **ADR-0010** (audit log), **ADR-0011** (explicit tenant entry for platform admins and invitation acceptance; Keycloak account setup by `execute-actions-email`). Items marked **[VERIFY]** must be proven by the named test before the PR is merged.

### 1. Module placement and dependencies (ADR-0001)

| Module | Owns in F-004 | Public API added (root package) |
|---|---|---|
| `shared` | `audit_event` table and the audit writer/reader (`com.myschool.shared.audit`), `EmailSender` port + SMTP/Brevo adapters (`com.myschool.shared.mail`), `RequestIdFilter`, new `TenantContext` entry points (§4) | `AuditLog`, `AuditEntry`, `AuditOutcome`, `AuditQuery`; `EmailSender`, `EmailMessage`, `EmailDeliveryException`; `TenantContext.runAsPlatformInTenant`, `TenantContext.runInTenant` |
| `platform` | organization lifecycle (create, edit, status machine, list with counts), platform audit page endpoint | `OrganizationApi` (+ `findStatus`, `findSummary`, `findPlan`), `OrganizationPlan`, event `OrganizationStatusChanged`, SPI `ActiveStudentCounts` |
| `identity` | `invitation` table, invitation create/resend/revoke (platform console endpoints), public preview, account setup, acceptance, Keycloak user creation, `MembershipChanged`, suspended/archived enforcement in `TenantResolutionFilter` | event `MembershipChanged(UUID tenantId, UUID userId)` |

**Dependency direction unchanged:** `identity → platform → shared`, `identity → shared`. `platform` never references `identity`.

**Why invitations live in `identity`, even though the console endpoints are under `/api/v1/platform/**`:** an invitation turns into a membership (identity data), needs the Keycloak admin adapter (identity), and will be reused by F-107 when an owner invites staff (tenant-scoped). Putting it in `platform` would need `platform → identity` (cycle) or an event round-trip for a synchronous user action. The path prefix `/api/v1/platform/**` is a security class (PLATFORM_ADMIN), not a module boundary: the controller `identity.internal.web.PlatformInvitationController` serves `/api/v1/platform/organizations/{organizationId}/invitations/**`. The console's organization detail page calls both modules' endpoints.

**How acceptance creates the OWNER membership in the target tenant:** synchronously in `identity`, inside `TenantContext.runInTenant(tenantId, …)` (§4.2, ADR-0011). No event round-trip: the user waits for the result and the membership + invitation update + audit event must commit together (AC-19). Platform-admin writes of invitations (tenant-owned rows) use `TenantContext.runAsPlatformInTenant(tenantId, …)` (§4.1).

**Active students per organization (AC-10):** the count belongs to `student` (F-102), which will depend on `platform` (establishments). `platform` therefore declares the SPI `ActiveStudentCounts.countActive(Collection<UUID> organizationIds) : Map<UUID, Integer>` in its root package; `student` implements it later. F-004 ships a fallback bean in `platform.internal` (`@ConditionalOnMissingBean`) that returns an empty map, so the list shows `0`. It is called inside `runAsPlatform` (cross-tenant read).

**Events**
| Event | Publisher | Listeners (F-004) | Purpose |
|---|---|---|---|
| `platform.OrganizationStatusChanged(organizationId, from, to, changedAt)` | `platform` after the status transaction commits | `platform` itself evicts the status cache; none in other modules yet | future: `communication` notifies the owner |
| `identity.MembershipChanged(tenantId, userId)` | `identity` (invitation acceptance) | `identity` `MembershipAuthorities` evicts `(userId, tenantId)` (F-002 §5.3) | announced in F-002 §1 |

Both are plain Spring application events with `@TransactionalEventListener(AFTER_COMMIT)`; not persisted in the Modulith event registry (nothing to retry; no secrets in them anyway).

### 2. Schema

Conventions from F-002 §3 (UUIDv7, `TIMESTAMPTZ`, `VARCHAR` + `CHECK` enums, audit columns + `version`).

#### 2.1 Migrations (in order)
| File | Content |
|---|---|
| `V202612161000__shared_audit_event.sql` | `audit_event`, RLS, grants (append-only), immutability trigger, indexes |
| `V202612161010__platform_organization_lifecycle.sql` | new `organization` columns, backfill, constraints, indexes |
| `V202612161020__identity_invitation.sql` | `invitation` + RLS (`tenant_isolation` + `invitation_token_read`) |
| `db/seed/local/R__local_seed.sql` (edited, repeatable) | organizations get slug, phone, plan; one pending invitation for org B with a **fixed dev token** documented in README (local only) |

#### 2.2 `organization` (module `platform`; platform-owned, no `tenant_id`, no RLS) — extension
| Column | Type | Null | Notes |
|---|---|---|---|
| `slug` | VARCHAR(63) | no | `UNIQUE`; `CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$')`; generated from `legal_name_fr` (NFD → strip accents → lowercase → non-`[a-z0-9]` runs → `-` → trim → max 60 chars; empty → `org`), collisions get `-2`, `-3`…; editable only while `TRIAL` |
| `tax_id` | VARCHAR(20) | yes | matricule fiscal; stored uppercase, trimmed; `CHECK (tax_id ~ '^[0-9A-Z/ .-]{1,20}$')`. Strict format check deferred to F-105 (**[VERIFY]** format with an accountant). Not unique (data entry errors must not block). |
| `phone` | VARCHAR(16) | no | E.164 (`+216XXXXXXXX`), `CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')`. May be the owner's personal mobile → treated as **PII** (never in logs/audit) |
| `email` | VARCHAR(320) | yes | contact email, stored lowercase; **PII** |
| `address_fr` | VARCHAR(300) | yes | legal address, bilingual (may print on documents) |
| `address_ar` | VARCHAR(300) | yes | |
| `plan_max_students` | INTEGER | no | `CHECK (plan_max_students BETWEEN 1 AND 100000)`; soft limit (business rule), never blocks |
| `plan_expires_on` | DATE | no | calendar date in `Africa/Tunis`; plan valid through that day. Named `planExpiresOn` in the API (the spec's `planExpiresAt` is a date, not an instant) |
| `status_changed_at` | TIMESTAMPTZ | no | default `now()`; set on each transition |

- **Logo: deferred** to F-101 (establishment document header), because file storage is not designed yet. No column now.
- Backfill (pre-F-004 rows exist only in dev/test databases): `slug = 'org-' || left(replace(id::text,'-',''), 12)`, `phone = '+21600000000'`, `plan_max_students = 500`, `plan_expires_on = current_date + 365`; then `SET NOT NULL` and drop the temporary defaults. The seed then `UPDATE`s its two organizations to readable slugs (`les-oliviers`, `el-amal`).
- Indexes: `UNIQUE (slug)`; `INDEX (status, created_at DESC)`. Name search is `ILIKE` on `legal_name_fr`, `legal_name_ar`, `slug` (hundreds of rows: sequential scan is fine; `pg_trgm` later if needed). `%`/`_` in the search term are escaped.
- Status column and `CHECK` unchanged (F-002).

#### 2.3 `invitation` (module `identity`; **tenant-owned, RLS**; PII: `email`)
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | UUID PK | no | |
| `tenant_id` | UUID | no | FK → `organization(id)`; `@TenantId` (extends `TenantAwareEntity`) |
| `email` | VARCHAR(320) | no | lowercase, trimmed; **PII**; used for the email and the acceptance match |
| `role` | VARCHAR(20) | no | same `CHECK` as `membership.role`; F-004 API only accepts `OWNER` (F-107 reuses the table) |
| `establishment_id` | UUID | yes | `CHECK (role <> 'OWNER' OR establishment_id IS NULL)`; null in F-004 |
| `language` | VARCHAR(2) | no | `fr`\|`ar`: email language and Keycloak user `locale` |
| `token_hash` | VARCHAR(64) | no | `UNIQUE`; lowercase hex SHA-256 of the raw token; `CHECK (token_hash ~ '^[0-9a-f]{64}$')`. The raw token is never stored or logged |
| `status` | VARCHAR(20) | no | `PENDING`\|`ACCEPTED`\|`REVOKED`. `EXPIRED` is derived (`PENDING` and `expires_at <= now()`), never stored |
| `expires_at` | TIMESTAMPTZ | no | `created/resent + 7 days` (`myschool.invitation.validity: P7D`) |
| `sent_count` | INTEGER | no | default 1; +1 per resend |
| `last_sent_at` | TIMESTAMPTZ | no | |
| `account_email_sent_at` | TIMESTAMPTZ | yes | throttle of the public account-setup request (§6.4) |
| `accepted_at`, `accepted_by` | TIMESTAMPTZ, UUID | yes | `accepted_by` FK → `app_user(id)` |
| `revoked_at`, `revoked_by` | TIMESTAMPTZ, UUID | yes | |
| audit + `version` | | | |

Constraints: `CHECK ((status = 'ACCEPTED') = (accepted_at IS NOT NULL))`, `CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))`.
Indexes: `UNIQUE (token_hash)`; `INDEX (tenant_id, created_at DESC)` (console list); **partial unique** `UNIQUE (tenant_id, email, role) WHERE status = 'PENDING'` (one pending invitation per person/role/org, even if expired — the admin resends instead; the index closes the race).

RLS:
```sql
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invitation  -- ADR-0009 shape
  USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on')
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
              OR current_setting('app.platform', true) = 'on');
-- Holder of the raw token may read (never write) exactly that row, without a tenant (ADR-0011).
CREATE POLICY invitation_token_read ON invitation FOR SELECT
  USING (token_hash = NULLIF(current_setting('app.invitation_token_hash', true), ''));
```
`app.invitation_token_hash` is set transaction-locally (`set_config(…, true)`) **only** by `identity.internal.invitation.InvitationTokenLookup` (JdbcClient: `set_config` then `SELECT … WHERE token_hash = :hash`, explicit filter too). `InvitationTokenSettingArchTest` fails if any other production class contains that setting name. Like `membership_self_read`, permissive policies are ORed: inside a tenant scope a native query could also see the token row — harmless (the caller already holds the token), and native queries on `invitation` must filter `tenant_id` or `token_hash` (rule added to `backend/CLAUDE.md`).

#### 2.4 `audit_event` (module `shared`; append-only; ids only, **no PII**) — ADR-0010
| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | UUID PK | no | generated by the app (UUIDv7), no `RETURNING` (needs SELECT visibility) |
| `occurred_at` | TIMESTAMPTZ | no | default `now()`; the writer passes the clock value |
| `actor_type` | VARCHAR(10) | no | `USER`\|`SYSTEM`\|`ANONYMOUS` (public invitation endpoints) |
| `actor_user_id` | UUID | yes | `app_user.id`; `CHECK ((actor_type = 'USER') = (actor_user_id IS NOT NULL))`; no FK (audit outlives users) |
| `platform_scope` | BOOLEAN | no | true when written inside `runAsPlatform` / `runAsPlatformInTenant`, and for every `platform.access` event |
| `tenant_id` | UUID | yes | organization concerned; no FK (kept after hypothetical deletion); for `organization.*` events = the organization id |
| `action` | VARCHAR(64) | no | `CHECK (action ~ '^[a-z][a-zA-Z]*(\.[a-z][a-zA-Z]*)+$')` |
| `target_type` | VARCHAR(40) | yes | `ORGANIZATION`\|`INVITATION`\|`MEMBERSHIP`\|… (free, upper snake) |
| `target_id` | UUID | yes | |
| `outcome` | VARCHAR(10) | no | `ok`\|`denied`\|`error`\|`started` (`started` only for `platform.access`, AC-20) |
| `reason` | VARCHAR(200) | yes | `runAsPlatform` reason (developer-written constant, no PII by review rule) |
| `error_code` | VARCHAR(64) | yes | ProblemDetail `code` (or `server.error`) for `denied`/`error`; never an exception message |
| `request_id` | VARCHAR(64) | yes | from `RequestIdFilter` (MDC `requestId`) |
| `details` | — | — | **none on purpose**: no free-form JSON, so personal data cannot slip in. F-005 may add typed columns |

No `updated_*`, no `version`: rows are immutable (documented exception to the audit-column rule).

Grants and immutability (AC-18):
```sql
REVOKE UPDATE, DELETE, TRUNCATE ON audit_event FROM ${app_role};   -- default privileges gave UPDATE/DELETE
CREATE FUNCTION audit_event_immutable() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN RAISE EXCEPTION 'audit_event is append-only' USING ERRCODE = 'insufficient_privilege'; END $$;
CREATE TRIGGER audit_event_no_update_delete BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION audit_event_immutable();
```
The trigger also stops the owner role (Flyway) by accident; a future retention job (F-005) disables it explicitly in its own migration.

RLS (justification in ADR-0010): **yes**, because the table has `tenant_id` (`RlsCoverageIT`) and because tenant users must not read platform events (AC-21) even through a forgotten filter.
```sql
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;
-- Reads: platform scope only in F-004. F-005 adds a tenant read policy (tenant_id = app.tenant_id AND NOT platform_scope).
CREATE POLICY tenant_isolation ON audit_event FOR SELECT
  USING (current_setting('app.platform', true) = 'on');
-- Appends from any scope: denied/error events are written outside the target tenant's scope.
CREATE POLICY audit_append ON audit_event FOR INSERT WITH CHECK (true);
```
`RlsCoverageIT` is extended with a per-table expectation map: `audit_event` must have `tenant_isolation` (SELECT, platform-only) and `audit_append` (INSERT) and nothing else.

Indexes (AC-21 filters, newest first, keyset-friendly):
- `INDEX (occurred_at DESC, id DESC)` — unfiltered page
- `INDEX (tenant_id, occurred_at DESC)` — filter by organization
- `INDEX (action, occurred_at DESC)` — filter by action
- `INDEX (target_type, target_id)` — organization filter also matches `target_type = 'ORGANIZATION' AND target_id = :org` (events whose `tenant_id` is null, e.g. a denied attempt)

### 3. Audit service (`com.myschool.shared.audit`, AC-13, AC-17…AC-20) — ADR-0010

**Placement: `shared`, not a new Modulith module.** `TenantContext` (shared) must write `platform.access` events; a separate `audit` module would need `shared → audit → shared` (cycle). `shared` already lists "audit" in its charter. The read side for the platform page is also in `shared` (`AuditQuery`), called by `platform` under `runAsPlatform`. F-005 may extract a module once tenant-facing audit has business rules.

API (prose; no implementation):
- `AuditEntry` (immutable value): `action`, `tenantId?`, `targetType?`, `targetId?`, `outcome`, `reason?`, `errorCode?`. The writer fills `id`, `occurredAt` (`Clock`), `actorType`/`actorUserId` (from `TenantContext.currentUserId()`; no user → `ANONYMOUS` on public paths, `SYSTEM` otherwise), `platformScope` (`TenantContext.isPlatform()` or action `platform.access`), `requestId` (MDC). Builder rejects non-`[A-Z_]` target types and over-long fields.
- `AuditLog.record(AuditEntry)` — `@Transactional(propagation = MANDATORY)`: **joins the business transaction** (AC-19 "same transaction"); throws if none (a missing transaction is a bug, not a silent loss). JdbcClient `INSERT`.
- `AuditLog.recordIndependently(AuditEntry)` — `REQUIRES_NEW` via `TransactionTemplate`: survives the caller's rollback. Used for `denied`/`error` and all `platform.access` events. If this insert itself fails, it logs `audit_write_failed` (action, outcome, request id) at ERROR and **does not mask** the original exception.
- `AuditLog.guard(AuditEntry template, Supplier<T> action)` — runs `action` (which opens its own transaction and calls `record(ok)` inside it); on exception, writes `recordIndependently(template.withOutcome(…))` and rethrows. Mapping: `AccessDeniedException` or `ApiProblemException` with status 403 → `denied` + code; other `ApiProblemException` → `error` + its code; `OptimisticLockingFailureException` → `error` + `resource.conflict`; anything else → `error` + `server.error`. Services call `guard` from the controller-facing method, **outside** `@Transactional`, so the rollback has already happened when the failure event is written.
- `AuditQuery.page(AuditFilter(organizationId?, action?, from?, to?), page, size)` — JdbcClient, `ORDER BY occurred_at DESC, id DESC`, offset pagination (volumes are small; keyset later). Only meaningful under platform scope (RLS returns nothing otherwise). `platform.internal.web.PlatformAuditController` (`GET /api/v1/platform/audit-events`) calls it inside `runAsPlatform` and adds `organizationName` from its own `organization` table (one `IN` query per page). Actor names are not resolved (ids only; `platform` cannot read `identity`).

**Action codes in F-004** (constants in each owning module, not in `shared`):
| Action | Written by | Tenant / target | Transaction |
|---|---|---|---|
| `platform.access` (`started`, `ok`, `error`, `denied`) | `TenantContext.runAsPlatform*` | null or target tenant / — ; `reason` set | independent (AC-20) |
| `platform.access` (`denied`) | `ProblemSecurityHandlers.Denied` for `/api/v1/platform/**` (AC-12 attempts) | null / — ; `reason = "http"` | independent |
| `organization.created` | platform | org / `ORGANIZATION` | same tx |
| `organization.updated` | platform | org / `ORGANIZATION` | same tx |
| `organization.statusChanged` | platform | org / `ORGANIZATION`; `reason` = `TRIAL->ACTIVE` style transition label | same tx |
| `invitation.sent` / `invitation.resent` / `invitation.revoked` | identity | org / `INVITATION` | same tx |
| `invitation.emailFailed` | identity (email after commit failed) | org / `INVITATION`; `error_code = mail.deliveryFailed` | independent |
| `invitation.accountRequested` | identity (public account setup) | org / `INVITATION`; actor `ANONYMOUS` | same tx |
| `invitation.accepted` | identity | org / `INVITATION` | same tx (with the membership insert) |

**`runAsPlatform` change (AC-20):** the F-002 structured log line stays (event, userId, reason, outcome) and each outcome is also written with `recordIndependently`: `denied` (no role), `started` (before the action), then `ok` or `error` (after). The `started` row is committed before the action runs, so a crash leaves evidence. Cost: three short transactions per platform call — acceptable at console volumes.

**Request id:** new `shared.internal.web.RequestIdFilter` (first in chain): accepts `X-Request-Id` if it matches `^[A-Za-z0-9-]{8,64}$`, else generates a UUID; puts it in MDC `requestId`; echoes it on the response. The BFF sends one per Spring call (`crypto.randomUUID()`) and logs it on errors.

### 4. Tenant entry points (`shared.tenant.TenantContext`) — ADR-0011

F-002 left two gaps: Hibernate stamps `ROOT` under `runAsPlatform` (no tenant-owned writes), and the tenant comes only from the JWT. F-004 needs to write `invitation` rows as a platform admin and to create the `OWNER` membership for a user who has no membership yet. Two narrow entry points, both on top of one private primitive (bind `TenantScope(userId, tenantId, platform = false)` → `TransactionTemplate(REQUIRES_NEW)` → restore previous scope in `finally`):

#### 4.1 `runAsPlatformInTenant(UUID tenantId, String reason, Supplier<T> action)`
- Requires `ROLE_PLATFORM_ADMIN` (else `AccessDeniedException`, `platform.access denied` event with `tenant_id = tenantId`). Same `reason` rules as `runAsPlatform`.
- The caller checks that the organization exists **before** entering (identity: `OrganizationApi.findStatus(id)` empty → `404 organization.notFound`); `shared` does not read `platform`'s table. The `invitation.tenant_id` FK is the backstop.
- Binds the target tenant **without** RLS bypass: the block sees and writes only that tenant; Hibernate stamps `tenantId` normally; `WITH CHECK` passes.
- Writes `platform.access` `started`/`ok`/`error` with `tenant_id = tenantId`, `platform_scope = true`.
- Allowed callers (`PlatformAccessArchTest` updated): `com.myschool.platform..` and `com.myschool.identity.internal.invitation..`.

#### 4.2 `runInTenant(UUID tenantId, String reason, Supplier<T> action)`
- **No role check**: the caller must already hold a proof of entitlement. F-004's only proof is a valid invitation token whose hash matched (§6). Keeps `currentUserId` (may be null for the anonymous account-setup request).
- Allowed callers: `com.myschool.identity.internal.invitation..` only (`TenantEntryArchTest`). Reviewers treat any new caller as an ADR-level change.
- Logs a structured `tenant_entry` event (userId, tenantId, reason). Its audit trail is the business event written inside (`invitation.accepted` / `invitation.accountRequested`), not a separate row.

Both are **write-capable but tenant-confined**; neither turns on `app.platform`. `TenantContextBindingArchTest` is unchanged (binding still happens inside `shared.tenant`).

### 5. Organization lifecycle (`platform`)

#### 5.1 Service layer
`platform.internal.service.OrganizationAdminService`: every method runs `auditLog.guard(template, () -> tenantContext.runAsPlatform("<constant reason>", () -> …))`. Reasons are constants such as `"platform console: list organizations"`. Inside: JPA on `Organization` (no RLS), `auditLog.record(ok)`, publish events.

- **Create (AC-1):** validates; generates the slug (§2.2) with a retry on unique violation (max 5 suffixes, then 409 `organization.slugTaken`); `status = TRIAL`.
- **Update (PATCH):** body carries `version` (optimistic lock → 409 `resource.conflict`). Absent property = unchanged; `null` clears nullable fields. `slug` only while `TRIAL` (else 409 `organization.slugLocked`); slug collision → 409 `organization.slugTaken`. `ARCHIVED` → 409 `organization.readOnly`. Status is not patchable.
- **Status (AC-7):** `POST …/{organizationId}/status {status, version}`. Allowed: `TRIAL→ACTIVE`, `TRIAL→SUSPENDED`, `ACTIVE→SUSPENDED`, `SUSPENDED→ACTIVE`, `SUSPENDED→ARCHIVED`, `ARCHIVED→SUSPENDED`. Anything else, **including same status**, → 409 `organization.invalidTransition` (audited as `error`). The machine is an enum method `OrganizationStatus.canTransitionTo(target)` in the `platform` root package (also used by `GET` responses to expose `allowedTransitions`, so the UI never duplicates the table).
- **List (AC-10):** filters `status` (repeatable), `q` (name/slug), `page`, `size` (≤ 100), `sort` ∈ `createdAt|legalNameFr|planExpiresOn` (`,asc|,desc`; default `createdAt,desc`). Active student counts via `ActiveStudentCounts` for the page's ids only.

#### 5.2 Status cache and enforcement (AC-8, AC-9)
- `OrganizationApi.findStatus(UUID)`: Caffeine, TTL **30 s**, max 10 000, evicted locally by the `OrganizationStatusChanged` listener. Other instances converge within 30 s (documented).
- **Suspended (AC-8)** — in `identity`'s `TenantResolutionFilter`, after the tenant is resolved and only for path class `TENANT_REQUIRED`: if the method is not `GET`/`HEAD`/`OPTIONS` and the status is `SUSPENDED` → `403 organization.suspended`. Reads continue. Contract rule (added to the api-contract skill): tenant writes use `POST/PUT/PATCH/DELETE`, reads use `GET`; a read-only `POST` (e.g. search with body) must be listed in the filter's `READ_ONLY_POSTS` allowlist. `/api/v1/me/**` (user preferences, tenant switch) and `/api/v1/platform/**` are not affected.
- **Archived (AC-9)** — users can still authenticate at Keycloak (global identity, other organizations), but the archived organization can never be the active tenant:
  - `TenantResolutionFilter`: claim tenant `ARCHIVED` → treated as no active tenant; on tenant-required paths `403 organization.archived`.
  - `GET /me`: `organizations` excludes `ARCHIVED`; `activeTenant` is null if the claim points to one.
  - `POST /me/active-tenant` with an archived organization → `403 organization.archived` (Keycloak not called).
  - BFF: `/auth/callback` already switches to the first listed organization when `activeTenant` is null; a user whose only organization is archived lands on the shell with the new empty state "Aucune organisation active / لا توجد مؤسسة نشطة" (same as a member-less user). Data is untouched.
- **Expiry banner (AC-11)** — `GET /me` gets an optional `activeTenantPlan { maxStudents, expiresOn }`, filled only when the caller is `OWNER` of the active tenant (commercial data stays with the owner). The frontend pure function `planExpiryBanner(expiresOn, todayInTunis)` returns `none | expiresSoon(daysLeft) | expired` with a 15-day window. No automatic suspension.

### 6. Invitation flow end to end (AC-2…AC-6) — ADR-0011

#### 6.1 Create (platform admin)
1. Console form (email, language) → Server Action → `POST /api/v1/platform/organizations/{organizationId}/invitations {email, language, role: OWNER}`.
2. `identity` `PlatformInvitationService.create` → `auditLog.guard(…, () -> tenantContext.runAsPlatformInTenant(orgId, "platform console: invite owner", tx))`. In the transaction: organization status must be `TRIAL` or `ACTIVE` (`OrganizationApi.findStatus`) else 409 `invitation.organizationUnavailable`; no `PENDING` row for `(email, role)` else 409 `invitation.alreadyPending`; generate the token (32 bytes `SecureRandom` → base64url, 43 chars), store `token_hash`, `expires_at = now + 7 d`; `auditLog.record(invitation.sent ok)`.
3. **After commit** (same request, synchronous): build the link `${myschool.app-url}/{language}/invitations/{token}`, render the email (§7), `EmailSender.send`. Failure → `emailDelivery: FAILED` in the response + `invitation.emailFailed` audit (independent). The invitation stays valid: the admin copies the link or presses "Renvoyer".
   Why not an outbox: the email must contain the raw token, which must never be persisted (the Modulith event registry would store it).
4. Response `201 InvitationIssued { invitation, invitationUrl, emailDelivery }`. **The raw link is shown only in this response** (and in resend responses); afterwards the console shows status only.

#### 6.2 Resend / revoke (AC-6)
- `POST …/invitations/{invitationId}/resend`: only `PENDING` (expired included) else 409 `invitation.notPending`. **Rotates the token** (old link dies), new `expires_at = now + 7 d`, `sent_count + 1`, `last_sent_at`, resets `account_email_sent_at`; audit `invitation.resent`; email after commit; same `InvitationIssued` response.
- `POST …/invitations/{invitationId}/revoke`: only `PENDING` else 409 `invitation.notPending`; `REVOKED`, `revoked_at/by`; audit `invitation.revoked`. Response `InvitationSummary`.
- `GET …/invitations?page&size`: newest first, computed `status` (`PENDING|EXPIRED|ACCEPTED|REVOKED`); runs in `runAsPlatformInTenant` (read).

#### 6.3 Public preview (AC-5)
`GET /api/v1/invitations/{token}` (PUBLIC): malformed token (not `^[A-Za-z0-9_-]{43}$`) or unknown hash → `404 invitation.notFound` (uniform). Otherwise `200 InvitationPreview { state, role, language, organization?, expiresAt? }`:
- `state` = `VALID` | `EXPIRED` | `ACCEPTED` | `REVOKED` | `ORGANIZATION_UNAVAILABLE` (org `SUSPENDED`/`ARCHIVED`).
- `organization` (`legalNameFr`, `legalNameAr`) and `expiresAt` only when `VALID` (an old, leaked link reveals nothing).
- Lookup = `InvitationTokenLookup` (§2.3) in a read-only transaction with no tenant; nothing is written.

#### 6.4 Password setup for a new user (AC-3) — Keycloak mechanism
**Chosen: backend creates the Keycloak user via the Admin API, then Keycloak `execute-actions-email` (`UPDATE_PASSWORD`, plus `UPDATE_PROFILE` for a new user).** Justification (alternatives in ADR-0011):
- Keycloak's own forms enforce the realm password policy and show its FR/AR messages (AC-15) — no password ever passes through Next or Spring.
- Possession of the mailbox is proven before a password exists, which matters because the invitation link is also shared by WhatsApp (whoever holds the link cannot get a password for someone else's email).
- No self-registration in the realm (`registrationAllowed` stays `false`; self-serve signup is out of scope).
- Uses the existing service account and rights (`manage-users`); ADR-0003 "users are created through our backend".
- Cost: the new owner receives a second email ("choose your password") and types the password once more at login. Accepted for an assisted onboarding.

Flow — `POST /api/v1/invitations/{token}/account` (PUBLIC, body empty), response always **`202`** when the invitation is `VALID` (neutral: does not reveal whether a Keycloak account exists for that email):
1. Token lookup (§6.3); not `VALID` → 404/410 codes as in §6.5.
2. Throttle: `account_email_sent_at` within the last **5 min** → `429 request.rateLimited`.
3. Keycloak (outside any DB transaction): `GET /users?email={email}&exact=true`.
   - none → `POST /users` `{ username: email, email, enabled: true, emailVerified: false, attributes: { locale: [language] } }` (no realm roles, no credentials). `409` (race) → re-read.
   - then `PUT /users/{id}/execute-actions-email?client_id=myschool-invitations&redirect_uri={APP_URL}/{language}/invitations/{token}/accept&lifespan=86400` with `["UPDATE_PROFILE","UPDATE_PASSWORD"]` for a user just created, `["UPDATE_PASSWORD"]` for an existing one (acts as a set/reset; they may also simply log in).
   - Keycloak failure → `503 identity.providerUnavailable` (nothing recorded, the user can retry).
4. Order (review fix): first `runInTenant` locks the row (`FOR UPDATE`), re-checks token hash, status, expiry and the cooldown, and reserves `account_email_sent_at = now()`; then Keycloak (step 3); on Keycloak failure the previous value is restored in a short transaction (→ 503, the user can retry); on success `auditLog.record(invitation.accountRequested ok)` (actor `ANONYMOUS`) in its own short transaction.
5. Keycloak sends the action email in the user's `locale` (FR/AR), from `no-reply@…` / "MySchool". Link valid 24 h; after `UPDATE_PASSWORD` Keycloak redirects to the `redirect_uri` (**[VERIFY]** in the full-stack test whether an SSO session is created; design assumes not, so the accept page triggers a normal login).
6. Keycloak marks `emailVerified = true` when the action token from the email is used (**[VERIFY]** `fullstack/invitation.spec.ts`; fallback: create the user with `emailVerified: true` — still safe, because the only way to obtain a password is the link sent to that mailbox).

#### 6.5 Accept (AC-3, AC-4)
`POST /api/v1/invitations/{token}/accept` (AUTHENTICATED, tenant-optional path class; no body):
1. Lookup (§6.3) → `invitationId`, `tenantId`; unknown → 404 `invitation.notFound`.
2. `auditLog.guard(invitation.accepted template, () -> tenantContext.runInTenant(tenantId, "invitation: accept", tx))`. In the transaction (`SELECT … FOR UPDATE` on the invitation, tenant-scoped):
   - `REVOKED` → `410 invitation.revoked`; `ACCEPTED` → `410 invitation.alreadyUsed` (**idempotent exception:** if `accepted_by` is the current user, return `200` again — double-click safe); expired → `410 invitation.expired`; organization not `TRIAL|ACTIVE` → `409 invitation.organizationUnavailable`.
   - **Email match rule:** JWT `email` claim, lowercased, equals `invitation.email`, **and** `email_verified = true`; otherwise `403 invitation.emailMismatch` (denied). No email is echoed back.
   - Membership: insert `OWNER`, `establishment_id NULL`, `ACTIVE`; an existing `REVOKED` row for the same key is reactivated; an existing `ACTIVE` one is kept (no duplicate; unique constraint F-002).
   - Invitation → `ACCEPTED`, `accepted_at`, `accepted_by`; `auditLog.record(invitation.accepted ok)`; publish `MembershipChanged`.
3. `200 InvitationAcceptance { organizationId, role }`.
4. **BFF** (Server Action `acceptInvitation(token)`): on 200, reuse the existing tenant-switch helper (`POST /me/active-tenant` → `refreshTokenGrant` → check `tenant_id`) and `redirect('/{locale}/setup')` for `OWNER` (placeholder page until F-101). On `invitation.emailMismatch`, show the FR/AR message with a logout button ("Connectez-vous avec le compte invité").

**AC-4 (existing account):** the public page's "J'ai déjà un compte" goes to `/auth/login?returnTo=/{locale}/invitations/{token}/accept`; the same accept step adds the membership to the existing user (the JIT `app_user` row already exists); no Keycloak call; no second account.

#### 6.6 Security of the public endpoints
- Tokens: 256-bit random, base64url; stored as SHA-256 hex only; compared via the unique index (no timing-sensitive string compare in Java). Token never in logs: request logging and observations use the URI template (`/api/v1/invitations/{token}`); `LogSafe` masks `invitations/<43 chars>` in any logged path; ProblemDetail `instance` uses the template, not the raw path.
- Enumeration: guessing is infeasible (2^256); uniform 404 for malformed/unknown; preview reveals the organization only for `VALID`.
- Rate limiting: (1) **BFF**: per client IP (`X-Forwarded-For` read from the right, `TRUSTED_PROXY_HOPS` trusted proxies, default 1; leftmost entries are client-controlled), in-memory sliding window — preview page 30/min, account action 5/min → 429 page; (2) **backend**: per-invitation throttle on account emails (DB, §6.4) and separate global buckets for preview (300/min per instance) and account requests (60/min) → `429 request.rateLimited`. Backend per-IP limiting is not reliable behind the BFF (all calls come from Next), so it is not attempted.
- Pages `/[locale]/invitations/**` send `Referrer-Policy: strict-origin` (was `no-referrer` until F-006: that made the browser send `Origin: null` on the logout POST, which ADR-0008 §4 refuses; `strict-origin` sends only the origin, never the token path, to any site including ours) and `Cache-Control: no-store`; no third-party resources on them.
- Keycloak `redirect_uri` contains the token (inside Keycloak's signed action token and its event log). Accepted: Keycloak is trusted infrastructure, the token is single-use and short-lived; Keycloak login events are not exported.

### 7. Email (`shared.mail`, AC-2)
- Port `EmailSender.send(EmailMessage(to, subject, htmlBody, textBody, tag))`; throws `EmailDeliveryException` (no address in the message).
- Adapters (selected by `myschool.mail.provider`):
  - `smtp` (local, tests with Mailpit): `spring-boot-starter-mail` `JavaMailSender`, `spring.mail.host=localhost`, `port=1025`, no auth/TLS.
  - `brevo` (other environments): `RestClient` `POST https://api.brevo.com/v3/smtp/email`, header `api-key: ${BREVO_API_KEY}`, body `{ sender {name, email}, to [{email}], subject, htmlContent, textContent, tags }`, expects `201 {messageId}`; timeouts 2 s / 5 s; no retry (admin resends). **[VERIFY]** payload against Brevo docs in `BrevoEmailSenderTest` fixtures.
- Sender: `myschool.mail.from = ${MAIL_FROM:no-reply@myschool.local}`, `myschool.mail.from-name = MySchool` — the same values Keycloak uses (AC-16).
- **Templates are rendered by us, not stored at Brevo**: `identity` owns `templates/mail/invitation_fr.html|txt` and `invitation_ar.html|txt` (Thymeleaf, `spring-boot-starter-thymeleaf` text/HTML modes; AR template `dir="rtl" lang="ar"`). One rendering path for Mailpit and Brevo, versioned and unit-testable. Content: organization legal name (in the email's language, AR falls back to FR), role label, link, expiry date (`Africa/Tunis`, Latin digits), "ignore if unexpected". No other data. (Deviation from Decision 1 wording "FR/AR templates" at Brevo: same intent, templates live in the repo.)
- Logs: `mail_sent` with tag + invitation id, never the address.
- Brevo SMS (Decision 1): out of scope.

### 8. Keycloak realm (`docker/keycloak/myschool-realm.json`, AC-14…AC-16)
| Setting | Value |
|---|---|
| `resetPasswordAllowed` | `true` (already) — "Mot de passe oublié ? / نسيت كلمة المرور؟" on the login page; Keycloak's reset page always answers neutrally (no enumeration; **[VERIFY]** in full-stack test) |
| `passwordPolicy` | `"length(10) and maxLength(128) and notUsername and notEmail and passwordHistory(3)"` — applies to Keycloak forms (reset, invitation `UPDATE_PASSWORD`) and Admin API `reset-password`. Existing dev users keep their passwords until they change them (`Dev-only-2026!` is compliant anyway) |
| `actionTokenGeneratedByUserLifespan` | `1800` (reset link 30 min, single use) |
| `actionTokenGeneratedByAdminLifespan` | `86400` (default for execute-actions; we also pass `lifespan=86400`) |
| `emailTheme` | *(F-007 replaces this with the `myschool` theme)* `keycloak` (default template, realm display name "MySchool"); FR/AR from `internationalizationEnabled` + user `locale`. **[VERIFY]** Arabic email messages exist in 26.8; fallback: theme `myschool` (extends `keycloak`) with `messages_ar.properties`, mounted under `docker/keycloak/themes/` |
| `smtpServer` | `{ "host": "${KC_SMTP_HOST}", "port": "${KC_SMTP_PORT}", "from": "${MAIL_FROM}", "fromDisplayName": "MySchool", "ssl": "false", "starttls": "${KC_SMTP_STARTTLS}", "auth": "${KC_SMTP_AUTH}", "user": "${KC_SMTP_USER}", "password": "${KC_SMTP_PASSWORD}" }` |
| `myschool-invitations` client (review fix) | public, all flows off, `redirectUris` `http://localhost:3000/{fr,ar}/invitations/*`; used only as `client_id` of execute-actions-email, so the login client `myschool-web` keeps only `/auth/callback` |
| `bruteForceProtected` | stays `true` (AC-16) |

- **Compose (local):** `keycloak` service gets `KC_SMTP_HOST=mailpit`, `KC_SMTP_PORT=1025`, `KC_SMTP_STARTTLS=false`, `KC_SMTP_AUTH=false`, `KC_SMTP_USER=""`, `KC_SMTP_PASSWORD=""`, `MAIL_FROM=${MAIL_FROM:-no-reply@myschool.local}`, and `depends_on: mailpit`. Mailpit UI http://localhost:8025. Realm change ⇒ `docker compose down -v` or delete the realm (README).
- **Other environments:** the realm is provisioned separately (deployment runbook), Brevo relay `smtp-relay.brevo.com:587`, `starttls=true`, `auth=true`, user = Brevo SMTP login, password from Keycloak's **vault** (`${vault.brevo_smtp_key}`) — never in the file. **[VERIFY]** vault expression support for the SMTP password in 26.8 during the deployment feature. SPF/DKIM for the chosen domain at Brevo (open question 1).
- **Service account `myschool-backend`:** F-004 uses `GET /users?email&exact`, `POST /users`, `PUT /users/{id}/execute-actions-email` — all covered by the existing `view-users` + `manage-users`. **No new rights.** The created user representation never contains `realmRoles`/`clientRoles`/`groups` (unit-tested). **FGAP note (ADR-0009 §5):** account creation does not widen the escalation risk (same roles) but makes the account's use routine. The deployment feature should switch to FGAP v2 with a user-management permission **without `map-roles`**, so a leaked secret cannot grant `PLATFORM_ADMIN`.
- **Keycloak Admin client additions** (`KeycloakUserAdminClient`): `findUserIdByEmail`, `createUser(email, locale)`, `executeActionsEmail(keycloakId, actions, redirectUri, lifespan)`. Same error mapping (→ 503) and log rules (no email, no Keycloak id in logs).

### 9. Backend security summary (AC-12)
| Paths | Auth | Tenant (path class) |
|---|---|---|
| `GET /api/v1/invitations/{token}`, `POST /api/v1/invitations/{token}/account` | `permitAll` | none (PUBLIC) |
| `POST /api/v1/invitations/{token}/accept` | authenticated | **optional** (new: `/api/v1/invitations/**` → `TENANT_OPTIONAL`) |
| `/api/v1/platform/**` | `hasRole('PLATFORM_ADMIN')` + `@PreAuthorize` per method | none; `runAsPlatform*` inside |
| other `/api/v1/**` | as F-002 + `organization.suspended` (non-GET) / `organization.archived` checks | required |

Non-admin on any platform path → `403 auth.forbidden` + `platform.access denied` audit row (written from `ProblemSecurityHandlers.Denied`). PII rules: audit rows contain ids only; logs never contain emails, phones, names, tokens.

New ProblemDetail codes: `organization.notFound` (404), `organization.invalidTransition` (409), `organization.slugTaken` (409), `organization.slugLocked` (409), `organization.readOnly` (409), `organization.suspended` (403), `organization.archived` (403), `resource.conflict` (409), `invitation.notFound` (404), `invitation.expired` (410), `invitation.alreadyUsed` (410), `invitation.revoked` (410), `invitation.organizationUnavailable` (409), `invitation.alreadyPending` (409), `invitation.notPending` (409), `invitation.emailMismatch` (403), `request.rateLimited` (429). Field codes added: `validation.tooLong`, `validation.format`.

### 10. Frontend (Next.js BFF)

#### 10.1 Files
```
src/app/[locale]/
├── (platform)/platform/                      # PLATFORM_ADMIN console, FR only
│   ├── layout.tsx                            # requireSession + getMe; !platformAdmin → forbidden(); locale 'ar' → redirect to /fr/platform/...
│   ├── page.tsx                              # → redirect organizations
│   ├── organizations/page.tsx                # list (AC-10): searchParams status, q, page, sort
│   ├── organizations/new/page.tsx            # create form
│   ├── organizations/[organizationId]/page.tsx   # detail: info, plan, status actions, invitations
│   ├── organizations/[organizationId]/edit/page.tsx
│   ├── organizations/actions.ts              # create, update, changeStatus, invite, resend, revoke (zod; requireSession; platformAdmin check)
│   └── audit/page.tsx                        # AC-21: searchParams organizationId, action, from, to, page
├── invitations/[token]/page.tsx              # PUBLIC preview (FR/AR), "Créer mon compte" / "J'ai déjà un compte"
├── invitations/[token]/actions.ts            # requestAccount (public, rate-limited)
├── invitations/[token]/accept/page.tsx       # session required; confirm button
├── invitations/[token]/accept/actions.ts     # acceptInvitation → switch tenant → /{locale}/setup
└── (app)/setup/page.tsx                      # OWNER placeholder "Assistant de configuration — bientôt" (F-101)
src/features/platform/                        # OrganizationTable, OrganizationFilters, OrganizationForm (RHF+zod), StatusBadge,
│                                             # StatusActions (+ConfirmDialog; archive requires typing the slug), InvitationList,
│                                             # InviteOwnerForm, InvitationLinkDialog (copy button), AuditTable, AuditFilters, schemas.ts, data.ts
src/features/invitations/                     # InvitationPreviewCard, state → message mapping, data.ts (public client)
src/features/shell/TenantBanners.tsx          # suspended (all roles) + plan expiry (OWNER), plan-expiry.ts (pure)
src/lib/rate-limit.ts                         # server-only in-memory sliding window keyed by client IP
messages/platform/fr.json                     # console strings (FR only), merged in src/i18n/request.ts for fr
```
- `proxy.ts`: `PUBLIC_PAGE` also matches `^/(fr|ar)/invitations/[A-Za-z0-9_-]{43}$` (preview only; `/accept` keeps the session check) and sets `Referrer-Policy: strict-origin` on `/invitations/`.
- `/auth/callback`: when `me.user.platformAdmin` and `organizations` is empty and there is no `returnTo`, land on `/fr/platform/organizations`. `UserMenu` shows "Console plateforme" for platform admins.
- `lib/api/client.ts`: a 403 with `organization.suspended` is **returned** to the caller (Server Actions show the translated message), not redirected; `organization.archived` redirects to `/{locale}/forbidden?code=organization.archived`. New `publicApi()` (no bearer) for invitation preview/account.
- FR/AR keys (shell banners, invitation pages, setup placeholder, new error codes) in `messages/fr.json` + `messages/ar.json`; parity test unchanged. Console strings live in `messages/platform/fr.json` only (spec: FR-only console), so the parity test does not apply to them; the console layout pins `/fr`.
- Money: none. Dates via next-intl `fr-TN`/`ar-TN`; `planExpiresOn` rendered as a date (no timezone shift: parsed as a plain date).
- Status actions: buttons rendered from `allowedTransitions` returned by the API; confirm dialog; on 409 the page refreshes and shows the translated code.
- Invitation link dialog: shows `invitationUrl` once with "Copier" (`navigator.clipboard.writeText`) and a warning "Ce lien ne sera plus affiché; utilisez Renvoyer pour en générer un nouveau".

#### 10.2 Tenant shell banners
`(app)/layout.tsx` renders `TenantBanners` above `children`: `activeTenant.status === 'SUSPENDED'` → warning banner for everyone ("Compte suspendu : consultation seule"); `activeTenantPlan` + `planExpiryBanner(...)` → owner banner ("Votre abonnement expire le {date}" / "a expiré le {date}"), on the home page only (ADR-0023). Logical CSS only; `role="status"`.

### 11. Tests per AC
Backend harness: F-002 `@TenantIsolationTest`, `TenantFixture`, `TestJwtIssuer` (now with `email`/`email_verified` claims). New test doubles: `RecordingEmailSender` (`@TestConfiguration`, replaces the adapter), `KeycloakUserAdminClient` mocked in ITs except Keycloak ITs.

| AC | Tests |
|---|---|
| 1 | `PlatformOrganizationControllerIT.create_valid_201TrialWithSlug`, `…_duplicateName_slugSuffixed`, `…_missingPhone_400`; `SlugGeneratorTest` (accents, Arabic-only → `org`, length, collisions) |
| 2 | `PlatformInvitationControllerIT.create_201_hashStoredOnly_emailSentInLanguage` (DB has 64-hex hash, no raw token; `RecordingEmailSender` got FR/AR subject + link), `…_emailFails_201WithFailedDelivery_andEmailFailedAudit`, `…_alreadyPending_409`, `…_suspendedOrg_409`; `InvitationEmailRendererTest` (fr/ar, `dir=rtl`, no extra data); `SmtpEmailSenderIT` (Mailpit Testcontainer, message visible via its API); `BrevoEmailSenderTest` (`MockRestServiceServer`: URL, `api-key`, body, 201/4xx/5xx) |
| 3 | `InvitationAccountIT` (unknown email → `createUser` + `executeActionsEmail([UPDATE_PROFILE, UPDATE_PASSWORD], redirect…/accept)`; existing → only `UPDATE_PASSWORD`; always 202; throttle → 429; Keycloak down → 503 and no `account_email_sent_at`); `InvitationAcceptIT.accept_matchingVerifiedEmail_createsOwnerMembership_marksAccepted_auditInSameTx`; `KeycloakInvitationIT` (Keycloak + Mailpit containers on one network: create user with `locale=ar`, execute-actions-email → Mailpit receives AR mail with action link; created user has no realm roles); full stack `fullstack/invitation.spec.ts` (Mailpit API → set password with a too-short one first (policy message) → login → accept → `/fr/setup`) |
| 4 | `InvitationAcceptIT.accept_existingUserOtherOrg_addsMembership_noNewAppUser`, `…_alreadyActiveMembership_noDuplicate`, `…_revokedMembership_reactivated`; Playwright stub `invitation.spec.ts` (teacher logs in from preview → accept → tenant switched) |
| 5 | `InvitationPreviewIT` (VALID shows org; EXPIRED/ACCEPTED/REVOKED/ORG_UNAVAILABLE hide org; malformed/unknown → 404); `InvitationAcceptIT` (expired/used/revoked → 410 codes, no membership row, `error` audit row); Playwright stub preview FR and AR messages |
| 6 | `PlatformInvitationControllerIT.resend_rotatesToken_oldLink404_newExpiry`, `…resend_accepted_409NotPending`, `…revoke_pending_200_thenPreviewRevoked`, `…revoke_twice_409` |
| 7 | `OrganizationStatusTest` (full 4×4 matrix incl. same-status), `PlatformOrganizationControllerIT.changeStatus_invalid_409InvalidTransition_auditError`, `…_staleVersion_409ResourceConflict` |
| 8 | `SuspendedOrganizationIT` (test-only `POST /api/v1/test/tenant-probe` write probe → 403 `organization.suspended`; `GET` probe 200; `/me/preferred-locale` still 204; cache eviction on status change in same instance) ; Vitest `TenantBanners.test.tsx` (fr/ar) |
| 9 | `ArchivedOrganizationIT` (`/me` excludes it, `activeTenant` null; tenant probe → 403 `organization.archived`; `POST /me/active-tenant` → 403, adapter not called; rows still present via owner connection) |
| 10 | `PlatformOrganizationQueryIT` (filters by status, `q` FR/AR/slug, escaping of `%`, paging, sort whitelist → 400 otherwise, counts from a test `ActiveStudentCounts` bean across two tenants) ; Vitest `OrganizationTable.test.tsx`, `OrganizationFilters.test.tsx` |
| 11 | `MeControllerIT.me_ownerOfActiveTenant_hasPlan_nonOwner_null`; Vitest `plan-expiry.test.ts` (16 days → none, 15 → soon, 0, past → expired; Tunis date boundary) |
| 12 | `PlatformEndpointsSecurityIT`: parameterised over **every** `/api/v1/platform/**` operation parsed from `openapi.yaml` → owner/secretary/teacher tokens 403 `auth.forbidden` (+ `platform.access denied` row), no token 401, admin not 403; `OpenApiRolesTest` (every operation has `x-roles`; platform paths list only `PLATFORM_ADMIN`) |
| 13 | covered by the audit assertions in AC-1/2/6/7 tests: actor = admin's `app_user.id`, `platform_scope = true` |
| 14 | `KeycloakRealmIT.realm_resetAllowed_smtpConfigured_userActionTokenLifespan1800`; full stack `fullstack/password-reset.spec.ts` (forgot password FR and AR → Mailpit mail in locale → new password → login; unknown email → same neutral page, no mail) |
| 15 | `KeycloakRealmIT.adminResetPassword_violations_400` (9 chars, 129 chars, equals username, equals email, re-use of one of last 3 → Keycloak error ids); full-stack spec checks an FR and an AR policy message on the `UPDATE_PASSWORD` page |
| 16 | `KeycloakRealmIT` (smtp `from`, `fromDisplayName`, `bruteForceProtected`); full-stack specs assert the sender in Mailpit |
| 17 | `AuditLogIT` (columns filled, actor types USER/ANONYMOUS/SYSTEM, request id from header); `AuditNoPiiTest` (ArchUnit/reflection: `AuditEntry` has no `String` field except action/targetType/reason/errorCode; IT scans all F-004 audit rows created in the suite for `@` and the test emails/phones) |
| 18 | `AuditAppendOnlyIT`: as `myschool_app`, `UPDATE audit_event …` and `DELETE …` fail with SQLState `42501`; as owner the trigger raises; `INSERT` + platform `SELECT` work; tenant scope `SELECT` returns 0 rows |
| 19 | `AuditTransactionIT`: `record` without transaction throws; business rollback removes the `ok` row; `guard` writes `error`/`denied` that survive the rollback (pool size 1 variant too) |
| 20 | `TenantContextRunAsPlatformIT` extended: `started`+`ok`, `started`+`error`, `denied` rows (and the log line still emitted); `runAsPlatformInTenant` writes tenant-confined data, sees only that tenant, rejects non-admins; `TenantEntryArchTest`, `PlatformAccessArchTest`, `InvitationTokenSettingArchTest` |
| 21 | `PlatformAuditControllerIT` (newest first, filters organization incl. null-tenant target match, action, date range inclusive/exclusive bounds, paging; tenant user → 403); Vitest `AuditFilters.test.tsx`; Playwright stub `platform-console.spec.ts` audit step |

Isolation tests for the new tenant-owned table: `InvitationRlsIT` (native `SELECT * FROM invitation` in A returns only A; token policy exposes exactly one row and is read-only; insert into B from A fails `WITH CHECK`), and `RlsCoverageIT` updated (§2.4).

**Frontend.** Vitest: `features/platform/schemas.test.ts` (zod: phone E.164 normalisation from `2X XXX XXX`, slug pattern, plan > 0, date), `StatusActions.test.tsx` (only `allowedTransitions` shown), `InvitationLinkDialog.test.tsx`, `InvitationPreviewCard.test.tsx` (each state, fr/ar), `lib/rate-limit.test.ts`, `proxy.test.ts` (invitation preview is public, `/accept` is not, strict-origin referrer header), `(platform)/layout` guard (`platformAdmin=false` → forbidden), `actions.test.ts` for organization/invitation actions (zod, API call, error mapping), `no-physical-css` unchanged.

**Playwright stub (CI).** `e2e/stub/api.mjs` gains in-memory organizations, invitations and audit events implementing the new contract (status machine, token preview/accept, 403 for non-admins); `/me` returns `platformAdmin` for `admin@myschool.local` and `activeTenantPlan` for owners; control routes `POST /__stub/invitations` (seed a token in a given state) and `POST /__stub/organizations/:id/status`. New specs: `platform-console.spec.ts` (admin: create org → detail → invite → copy link → resend → revoke → status TRIAL→ACTIVE→SUSPENDED→ARCHIVED → audit page filters; owner visiting `/fr/platform` → forbidden), `invitation.spec.ts` (preview fr/ar, expired/used messages, existing user login → accept → setup; email mismatch message), `banners.spec.ts` (suspended + expiry banners, write action shows `organization.suspended`).

**Full stack (local, `npm run e2e:fullstack`).** Adds `invitation.spec.ts` and `password-reset.spec.ts`, reading mail from Mailpit's REST API (`GET http://localhost:8025/api/v1/search?query=to:…`), and deleting messages between tests.

### 12. Configuration summary
Backend (`application.yml`): `myschool.app-url: ${APP_URL}`; `myschool.mail.provider: ${MAIL_PROVIDER:brevo}` (local: `smtp`); `myschool.mail.from: ${MAIL_FROM}`; `myschool.mail.from-name: MySchool`; `myschool.mail.brevo.api-key: ${BREVO_API_KEY:}` (required when provider = brevo; startup fails otherwise); `myschool.invitation.validity: P7D`, `account-email-lifespan: PT24H`, `account-email-cooldown: PT5M`; `spring.mail.*` in `application-local.yml`. `.env.example`: `APP_URL`, `MAIL_FROM`, `KC_SMTP_*` (local Mailpit values), `BREVO_API_KEY=` (empty, never committed).

### 13. Contract summary
New operations (all additive): 5 under `platform-organizations`, 4 under `platform-invitations`, 1 under `platform-audit`, 3 under `invitations`. `CurrentUser` gains optional `activeTenantPlan`. New shared `PageMetadata`, `Conflict`, `NotFound`, `Gone`, `TooManyRequests` responses. **Not breaking**: no existing path, schema property or response changed; `/me` only adds an optional property. Behavioural change on existing tenant endpoints: new possible `403` codes `organization.suspended` / `organization.archived` (documented in the shared `Forbidden` response).

### Gate 2 decisions (2026-12-15)
All §14 open points accepted as recommended: two emails for a new owner (invitation + Keycloak "choose your password"); the two ADR-0011 tenant-entry exceptions; audit INSERT without RLS tenant check (read stays platform-only); three audit rows per platform call for now; 30 s suspended-status cache; invitation link shown once (resend replaces it); token in Keycloak `redirect_uri` (single-use, 7 days, hash stored); email templates in the repo; `planExpiresOn` as a date, logo deferred to F-101, tax-id format [VERIFY]; one more `docker compose down -v`; invitee email kept on the invitation until F-005; [VERIFY] items proven by their named tests or fallbacks.

### 14. Risks and open points (Gate 2)
1. **Two emails for a new owner** (our invitation + Keycloak "choose your password") and the password typed again at login. Accept, or accept the weaker "set password on our page" alternative (password via BFF/backend, policy messages mapped by us)? Recommendation: accept.
2. **New tenant entry points** (`runAsPlatformInTenant`, `runInTenant`, ADR-0011) relax ADR-0002 "tenant only from the JWT" for two named callers, guarded by ArchUnit. Approve.
3. **`audit_event` insert policy is `WITH CHECK (true)`** (append from any scope) — reads are platform-only. Integrity of `tenant_id` on audit rows relies on `AuditLog` code, not RLS. Approve (ADR-0010).
4. **Three audit rows per platform call** (`started`, `ok`/`error`, + business event). Fine for the console; revisit if `runAsPlatform` is ever used by batch jobs.
5. **Status cache 30 s** across instances: a suspended school can write for up to 30 s on another instance. Accept for R1 (single instance anyway).
6. **Raw invitation link is shown once**; re-showing requires "Renvoyer" (rotates the token, invalidates the link already sent by WhatsApp). Accept.
7. **Token in the Keycloak `redirect_uri`** (inside Keycloak's signed action token / events). Accept, or use an id-based accept URL (`/invitations/accept?id=`) relying only on the verified-email match?
8. **Email templates in the repo** (Thymeleaf) instead of Brevo-hosted templates (Decision 1 wording). Approve.
9. **`planExpiresAt` → `planExpiresOn` (DATE)**; logo deferred to F-101; tax id format still **[VERIFY]**.
10. **Dev reset**: realm changes (SMTP, policy, redirect URIs) need `docker compose down -v` or realm deletion again.
11. **[VERIFY] items**: Keycloak sets `emailVerified` after an execute-actions link (fallback in §6.4); post-action SSO session; Arabic email messages in 26.8; Keycloak `${ENV}` placeholders for `smtpServer` values; vault for SMTP password; Brevo payload. Each has a named test or fallback.
12. **FGAP v2 / service-account hardening** remains a deployment-feature prerequisite (ADR-0009 §5); account creation makes the service account's use routine.
13. **Email of the invitee is optional to keep after acceptance**: retained in `invitation` (PII) until the F-005 retention policy. Alternative: null it on acceptance. Recommendation: keep for now (support), decide in F-005.
