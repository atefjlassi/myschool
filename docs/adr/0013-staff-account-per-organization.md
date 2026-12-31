# ADR-0013 — One staff account per organization

**Status:** accepted · 2026-12-17 · F-006; amends ADR-0003 ("global identity, per-tenant memberships") and F-002 AC-23/AC-25; builds on ADR-0002 (tenancy), ADR-0009 (RLS) and ADR-0011 (invitations)

## Context
ADR-0003 chose one Keycloak account per real person, with memberships in any number of organizations and a tenant switcher in the header (F-002). The product owner wants a stricter separation for school staff:
- A school's staff account is part of that school's tools: the organization invites it, controls it and may later disable it. A teacher who also works for a competing school should not use the same account in both.
- No organization should be able to see, through a shared account, that a staff member also works elsewhere.
- Organizations are separate legal entities (glossary: Organisation = paying customer). A promoteur with several schools under **one** legal entity has one organization with several establishments (ADR-0005, F-101), so switching inside an organization is not affected.

Parents are different: a parent with children in two schools would otherwise need two emails and two passwords for no security gain, so they keep the single account.

## Decision

### 1. Rule
- **Staff roles:** `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`.
- **Family roles:** `PARENT`, `STUDENT`.
- An account that holds a **staff role** in an organization holds **no role in any other organization** (neither staff nor family).
- An account with **only family roles** may belong to several organizations and keeps the tenant switcher (F-002 AC-23).
- Inside one organization any mix is allowed (a teacher who is also a parent at the same school uses one account).
- `PLATFORM_ADMIN` is unchanged (a realm role, no memberships).

### 2. Identity of a second account
Each account needs its own email (Keycloak `username = email`, duplicate emails stay disallowed). A person working for two organizations uses two emails. Login, password reset and Keycloak emails keep working unchanged. A per-organization username with a shared email was rejected: users would have to remember it, and reset by email would become ambiguous.

### 3. Enforcement
1. **Database (safety net):** a membership that breaks the rule cannot be committed, including under concurrent inserts and even though RLS hides other tenants' rows from `myschool_app`. The mechanism (for example a global, non-RLS binding table maintained by a trigger with a unique constraint, or a `SECURITY DEFINER` check owned by `myschool_owner` with an advisory lock) is chosen in the F-006 design; it must not let `myschool_app` read other tenants' memberships.
2. **Invitation acceptance (ADR-0011):** refused with `409 invitation.accountInOtherOrganization` before any membership is written; the invitation stays pending so it can be re-sent to another email.
3. **Invitation creation and resend from the platform console:** the backend looks the email up in Keycloak and refuses a staff invitation for an account bound elsewhere with the same code, so the link is never sent for nothing. The platform admin may know this (they see all organizations).
4. **Staff invitations sent by a tenant (F-107, later):** **no** check at creation, so an owner cannot probe which emails belong to other schools' staff. Only the invitee learns it, at acceptance (step 2).

### 4. What stays
- The tenant switch mechanism (user attribute + token refresh, F-002 §6) and the `/me` organization list stay. Their only remaining users are family-only accounts; the switcher already appears only with ≥ 2 organizations.
- RLS, `runInTenant` and `runAsPlatformInTenant` are unchanged.

## Consequences
+ Clear separation between employers; no cross-school inference through a shared staff account.
+ An organization's control over its staff accounts (disable, later audit, MFA policy) does not spill over into another employer.
− A teacher working for two schools manages two emails and two passwords.
− A promoteur owning two separate legal entities needs two accounts; cross-organization views were already out of scope (F-002 §Business rules).
− The dev seed and F-002 tests that rely on `teacher@` in two organizations must change (F-006).
− One more global invariant the database must enforce across RLS boundaries; its design must be reviewed like a tenant-isolation change (P0 class).

## Amendment 2026-12-17 (F-006 Gate 2)

### 5. Mechanism and pre-check read path
- The database guard of §3.1 is two global bookkeeping tables (`account_binding`, `account_binding_tenant`: UUIDs and counts only) maintained by `SECURITY DEFINER` triggers on `membership`, serialized per user on the `account_binding` row and backstopped by the CHECK `ck_account_binding_staff_single_org`. `myschool_app` has no privilege on them (REVOKE ALL, RLS enabled without policy). Design: F-006 §2.
- **Exception to ADR-0009 §4** ("self-read is the only cross-tenant read outside `runAsPlatform`"): `account_binding_allows(user_id, tenant_id, role) → boolean`, `SECURITY DEFINER`, executable by `myschool_app`. It reveals one bit (would this membership be allowed?), the same bit any write attempt against the guard already reveals, and no ids or counts. Callers: invitation accept and the platform console's create/resend (`identity.internal.invitation`). Any other caller needs an amendment.
- Console create/resend fail closed (`503 identity.providerUnavailable`) when the Keycloak lookup is unavailable; refusals are audited with outcome `denied`.
- **Amendment 2026-12-30 (F-107):** `identity.internal.staff` calls it too, when an access is given to a person who already worked here. The answer is `409 staff.accountUnavailable`, without the reason.
- Residual risk (review 2026-12-17): `account_binding_allows` accepts any user/tenant id, so repeated calls by the app role could narrow down which organization a single-organization account belongs to. Not reachable through the API; it matters only for SQL injection or a new caller, which this amendment already forbids without review.
