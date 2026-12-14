# F-002 — Tenancy, authentication and app shell

- **Release:** R0
- **Status:** approved (2026-12-14)
- **Absorbs:** former F-003 (merged 2026-12-13)
- **Modules:** backend `shared` (tenant plumbing), `identity`, `platform` (minimal `organization`); frontend auth (BFF) + app shell; Keycloak realm
- **Roles:** every role logs in; `PLATFORM_ADMIN` for the cross-tenant path
- **ADRs:** 0002 (tenancy, RLS), 0003 (Keycloak, memberships), 0004 (FR/AR, RTL), 0007 (Next.js BFF), 0008 (openid-client session)

## Why
Every R1 feature needs a logged-in user, an active tenant, roles, and a guarantee that one school never sees another school's data. Building tenancy and auth together lets us prove isolation end to end with real Keycloak tokens, and gives every later feature a shell (layout, navigation, FR/AR) to plug into.

## User stories
- As any user, I log in once with Keycloak and land in the app in my language (FR or AR), with my organization and role visible.
- As a user who belongs to two organizations (a teacher working in two private schools, a parent with children in both), I switch between them without logging out.
- As any user, I switch the interface between French and Arabic; Arabic is right-to-left.
- As any user, I log out and my session ends both in the app and in Keycloak.
- As the platform admin, I can run cross-tenant operations, and every such operation is traceable.
- As a developer, I write a tenant-isolation test for a new table in a few lines using a shared harness, and the database refuses cross-tenant reads even if my code forgets the filter.

## Acceptance criteria

### Backend — tenancy
- **AC-1** Every tenant-owned entity extends `TenantAwareEntity` (`tenantId` with Hibernate `@TenantId`, audit fields, `@Version`). The tenant comes **only** from the JWT `tenant_id` claim.
- **AC-2** A tenant endpoint called with no `tenant_id` claim returns `403` `tenant.missing`; with a tenant where the user has no active membership, `403` `tenant.forbidden`.
- **AC-3** Every tenant-owned table has RLS `ENABLE` + `FORCE` with the ADR-0002 policy; the app connects as a DB role that does not own tables (Flyway runs as the owner role). The backend sets `app.tenant_id` transaction-locally at the start of every transaction.
- **AC-4** **RLS proof**: with the Hibernate filter bypassed (native query `SELECT * FROM <table>` as tenant A), rows of tenant B are not returned.
- **AC-5** `TenantContext.runAsPlatform(reason, action)` is the only way to read across tenants; it requires `PLATFORM_ADMIN`, sets the RLS bypass for that transaction only, and logs a structured `platform_access` event (user, reason, timestamp). Calling it without `PLATFORM_ADMIN` throws.
- **AC-6** Test harness: `@TenantIsolationTest` (or equivalent base) provides two tenants, users in each, and helpers to call endpoints/repositories "as tenant A / as tenant B"; used by this feature's own tests.

### Backend — identity
- **AC-7** Spring Security OAuth2 resource server validates Keycloak JWTs (issuer, audience `myschool-api`, signature, expiry); invalid/missing token → `401`.
- **AC-8** Tables: global `app_user` (Keycloak `sub`, email, display name, preferred locale), tenant-owned `membership` (user, role, `establishment_id` nullable = all, status). A user is created/updated on first authenticated call (just-in-time from token claims).
- **AC-9** Authorities are built per request from the user's active memberships in the token's tenant (cached briefly); `PLATFORM_ADMIN` comes from the Keycloak realm role. `@PreAuthorize("hasRole('OWNER')")` works on endpoints.
- **AC-10** `GET /api/v1/me` returns the user, the active tenant (id, name), roles in it, and the list of organizations the user can switch to (id, name).
- **AC-11** `POST /api/v1/me/active-tenant` with an organization id the user has an active membership in records it as the user's next active tenant (Keycloak user attribute used by the `tenant_id` mapper); otherwise `403 tenant.forbidden`.
- **AC-12** Minimal `organization` table (id, legal name FR/AR, status) — platform-owned, extended by F-004.

### Keycloak (local dev)
- **AC-13** `docker compose up` imports realm `myschool`: confidential client `myschool-web` (PKCE S256, redirect `http://localhost:3000/auth/callback`), audience `myschool-api`, `tenant_id` claim mapper, realm role `PLATFORM_ADMIN`, FR/AR login theme locale switch, access token 5 min.
- **AC-14** Dev seed (local profile only — never in other environments): 2 organizations, users: platform admin, owner of org A, secretary of org B, one teacher with memberships in A and B. Credentials documented in README (dev-only).

### Frontend — auth (BFF, ADR-0008)
- **AC-15** Visiting any app page without a session redirects to Keycloak; after login the user returns to the page they asked for (`returnTo`, relative paths only).
- **AC-16** Session is a `jose`-encrypted `__Host-` cookie (HttpOnly, Secure, SameSite=Lax); no token in client bundles, `localStorage` or HTML.
- **AC-17** An expired access token is refreshed transparently by `proxy.ts`; a revoked/expired refresh token sends the user back to login.
- **AC-18** Logout destroys the session and ends the Keycloak session (RP-initiated logout); the back button doesn't show protected data afterwards.
- **AC-19** Every Spring call from Server Components/Actions carries the user's bearer token; a `401` from Spring triggers a re-login, a `403` shows a translated "forbidden" page.

### Frontend — app shell
- **AC-20** Routes under `/fr/...` and `/ar/...` (next-intl); `/` redirects to the user's preferred locale (cookie, else `fr`). `<html lang dir>` matches; Arabic renders RTL with an Arabic-capable font.
- **AC-21** Shell layout: header (organization name, user menu with name + role, language switcher, tenant switcher shown only with ≥ 2 organizations, logout), sidebar with role-filtered navigation placeholders, main area. Usable at 375 px width (collapsible sidebar).
- **AC-22** Home page shows "Bienvenue / مرحبا {name}", active organization and roles, from `GET /api/v1/me`.
- **AC-23** Tenant switch from the header: changes active organization, page reloads with the new organization's name and roles; no logout.
- **AC-24** All shell strings exist in `messages/fr.json` and `messages/ar.json` (parity test); no physical-direction CSS.

### End-to-end proof
- **AC-25** Playwright against the real stack (Keycloak + backend + Next): log in as owner A → home shows org A; switch language to AR → RTL; log out → back to login. Teacher with two memberships → switch tenant → org B shown. Runs locally; CI runs the stub-based tests plus backend integration tests (full-stack e2e in CI decided in design).

## Business rules
- **RLS isolates tenants (organizations) only.** Access to establishments *within* a tenant is enforced by the application from memberships (an `OWNER` with `establishment_id = NULL` sees all establishments, e.g. to compare their revenue; a `DIRECTOR` of E1 sees only E1). Cross-organization views are out of scope; if ever needed, aggregate per tenant in its own context — never via `runAsPlatform`.
- Tenant = Organization (ADR-0005). Memberships: `OWNER` org-wide; other roles usually establishment-scoped — establishment enforcement arrives with establishments (F-101); F-002 stores `establishment_id` but only checks tenant + role.
- A suspended organization (status) blocks writes — enforced from F-004; F-002 only stores the status.
- No PII in logs (tokens, emails, names); `platform_access` events log user id, not name.

## Data
- `organization` (platform-owned, no RLS by tenant; readable by members through `/me` only).
- `app_user` (global, no `tenant_id`).
- `membership` (tenant-owned, RLS): `id, tenant_id, user_id, role, establishment_id NULL, status, audit, version`; unique `(tenant_id, user_id, role, establishment_id)`.

## API
| Method | Path | Roles |
|---|---|---|
| GET | `/api/v1/me` | any authenticated |
| POST | `/api/v1/me/active-tenant` | any authenticated (membership checked) |
(Architect finalizes schemas and error codes in `openapi.yaml`.)

## UI
Login is Keycloak's page (FR/AR theme). App: shell + home. Forbidden page, session-expired redirect, error page — all FR/AR.

## Out of scope
Platform console UI, invitations, organization lifecycle (F-004); persistent audit log (F-005 — `platform_access` is a structured log event until then); establishment-level permissions (F-101); login by phone number (R3); "log out everywhere" / server-side session store (ADR-0008, later).

## Decisions (Gate 1, 2026-12-14)
1. **Session lifetimes:** access token 5 min; Keycloak SSO idle 8 h, max 12 h; no "remember me".
2. **Locale preference:** `NEXT_LOCALE` cookie + `app_user.preferred_locale`.
3. **Tenant switch:** backend sets a Keycloak user attribute; the BFF refreshes the token so the mapper issues the new `tenant_id` (no token exchange). Architect confirms feasibility in design.
4. **Full-stack e2e (AC-25):** local only in F-002; CI later.
