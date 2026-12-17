# ADR-0003 — Authentication with Keycloak

**Status:** accepted · 2026-12-03

## Decision
- Keycloak, single realm `myschool`. Frontend: OIDC Authorization Code + PKCE, performed by the **Next.js server as a confidential client** (BFF, ADR-0007) with `openid-client` (ADR-0008); tokens never reach the browser. Backend: OAuth2 resource server (JWT).
- **Global identity, per-tenant memberships** (amended 2026-12-03; **restricted by ADR-0013 on 2026-12-17**: an account with a staff role belongs to one organization only, family-only accounts may belong to several): one Keycloak user per real person (a parent or teacher can belong to several organizations). Authorization data lives in our DB as `Membership(user_id, tenant_id, establishment_id | null = all, role)`, not in Keycloak roles.
- Keycloak holds only `PLATFORM_ADMIN` as a realm role.
- Token carries the **active** tenant (`tenant_id` claim, set via a Keycloak user attribute / token exchange on tenant switch). The backend loads the user's memberships for that tenant and builds authorities per request (cached). A user with a single membership never sees a tenant switcher.
- Roles (membership level): `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`, `PARENT`, `STUDENT`. `OWNER` is organization-wide; others are usually establishment-scoped.
- Users are created through our backend (`identity` module) via the Keycloak Admin API, never directly by tenants in Keycloak.
- Keycloak login theme in FR/AR.
- Parents often have only a phone number: support login by phone (username = normalized +216 number) — **[VERIFY]** UX in R3.

## Consequences
+ No password storage, MFA/reset flows for free.
− One more container to run; Keycloak upgrades to manage.
