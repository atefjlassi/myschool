# ADR-0011 — Explicit tenant entry for platform admins and invitations; Keycloak account setup by action email

**Status:** proposed · 2026-12-15 · F-004; amends ADR-0002 ("tenant comes only from the JWT") for two named callers; builds on ADR-0003 (users created by our backend) and ADR-0009 (RLS, service account); design detail in `docs/features/F-004-platform-console.md` §4 and §6

## Context
- `runAsPlatform` cannot write tenant-owned rows: Hibernate stamps the root tenant (F-002 §4.2).
- A platform admin must create invitations (tenant-owned, RLS) for an organization they are not a member of.
- An invited owner has no membership yet, so their token carries no usable `tenant_id`; accepting must create the `OWNER` membership in the invitation's tenant.
- The invitation link is opened without a session (public preview) and must find its row without knowing the tenant.
- New owners need a Keycloak account and a password that respects the realm policy (F-004 AC-15).

## Decision

### 1. Two tenant entry points in `TenantContext`
Both bind `TenantScope(currentUser, targetTenant, platform = false)` for one `REQUIRES_NEW` transaction and restore the previous scope; neither enables the RLS bypass, so the block sees and writes **only** the target tenant.
- `runAsPlatformInTenant(tenantId, reason, action)` — requires `PLATFORM_ADMIN`, audited as `platform.access` with the tenant id. Callers: `com.myschool.platform..`, `com.myschool.identity.internal.invitation..`.
- `runInTenant(tenantId, reason, action)` — no role check; the caller must already hold a proof of entitlement. Only caller in F-004: invitation acceptance/account setup, after the invitation token matched. Callers restricted by `TenantEntryArchTest`; any new caller needs an ADR amendment.

### 2. Token-holder read policy
`invitation_token_read`: `FOR SELECT USING (token_hash = NULLIF(current_setting('app.invitation_token_hash', true), ''))`. The setting is set transaction-locally by one class (`InvitationTokenLookup`), checked by ArchUnit. Raw tokens (256-bit) are never stored; only their SHA-256.

### 3. Invitations belong to `identity`
They become memberships, need the Keycloak adapter, and will be reused for staff invitations (F-107). The console endpoints under `/api/v1/platform/organizations/{id}/invitations` are served by `identity` (the path prefix is a security class, not a module boundary). Dependency direction stays `identity → platform → shared`.

### 4. Account setup: Admin API user creation + `execute-actions-email`
For a new invitee the backend creates the Keycloak user (`username = email`, `locale = invitation language`, no roles, no credentials) and asks Keycloak to email `UPDATE_PROFILE` + `UPDATE_PASSWORD` actions, redirecting to the accept page. Acceptance requires a token whose `email` equals the invitation email and `email_verified = true`.

Alternatives rejected:
- **Keycloak self-registration:** `registrationAllowed` would open signup to everyone (self-serve signup is out of scope); restricting it needs custom flows.
- **Password form on our page, set via Admin API:** the password would cross Next and Spring (new attack surface, logging risk), policy errors would have to be re-mapped (AC-15 asks for Keycloak's FR/AR messages), and the link holder — possibly not the invitee, since links are also shared by WhatsApp — could set a password for someone else's email.
- **Creating the Keycloak user at invitation time:** orphan accounts for revoked invitations; Keycloak work before the invitee shows up.

## Consequences
+ Platform admins and invitees write tenant data through normal tenant-scoped transactions (Hibernate `@TenantId` + RLS `WITH CHECK` still apply).
+ Passwords only ever exist in Keycloak; mailbox possession is proven before a password exists.
− ADR-0002's "tenant only from the JWT" now has two documented, ArchUnit-guarded exceptions.
− A new owner receives two emails and types the password again at the first login.
− The service account (ADR-0009 §5) is now used routinely for user creation; FGAP v2 without `map-roles` becomes more pressing for the deployment feature.
