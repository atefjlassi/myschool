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
- **AC-7** Status transitions allowed: `TRIAL→ACTIVE`, `TRIAL|ACTIVE→SUSPENDED`, `SUSPENDED→ACTIVE`, `SUSPENDED→ARCHIVED`. Others return `409` with code `organization.invalidTransition`.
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
2. Email branding (logo, colours) in Keycloak emails: keep Keycloak's default template in R0, or a simple MySchool theme? Proposed: default template, MySchool name only.
