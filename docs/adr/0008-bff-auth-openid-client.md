# ADR-0008 — BFF authentication with openid-client

**Status:** accepted · 2026-12-13 · completes ADR-0007 §2 (library choice deferred to here); implemented in F-003

## Context
Next.js is the BFF (ADR-0007): it performs the Keycloak login and holds the tokens; the browser only gets a session cookie. We need an OIDC client library for that. Auth.js v5 is still beta (`5.0.0-beta.x`) and hides the token lifecycle we need to control (refresh, tenant switch, logout). This is the most security-sensitive path of the product.

## Decision

### 1. Library
- **`openid-client` v6** (panva; OpenID-certified relying party, maintained, no framework coupling) for discovery, Authorization Code + **PKCE (S256)**, token refresh and logout URLs.
- Next.js is a **confidential client** in Keycloak (`myschool-web`, client secret in server env only; PKCE required on the client).

### 2. Session storage: encrypted cookie first, behind an interface
- Session = `{ sub, accessToken, accessTokenExpiresAt, refreshToken, idToken?, activeTenantId }`, encrypted with **`jose` JWE (dir + A256GCM)**, key from `SESSION_SECRET` (32+ bytes, rotation via key list).
- Cookie: `__Host-myschool_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, max-age = refresh-token lifetime. Chunked if it exceeds ~4 KB.
- Tokens stay small because authorization data is **not** in Keycloak tokens (memberships live in our DB, ADR-0003).
- Accessed only through a `SessionStore` interface (`get`, `set`, `destroy`), so a **server-side store (Redis)** can replace the cookie later without touching callers — triggers: cookie size problems, "log out everywhere", or session listing for admins.

### 3. Where things run (Next.js 16 constraints)
- `/auth/login`, `/auth/callback`, `/auth/logout` are **route handlers**.
- **Token refresh happens in `proxy.ts`** (Next 16's middleware): Server Components cannot set cookies, so the proxy refreshes when the access token expires within 60 s and rewrites the cookie before rendering. Concurrent refreshes are tolerated (Keycloak refresh-token reuse window, or rotation off in dev).
- Server Components / Server Actions read the session via `getSession()` (`server-only`) and pass `Authorization: Bearer` to Spring through the API client.
- Refresh failure (revoked/expired) → session destroyed → redirect to `/auth/login?returnTo=…`.

### 4. CSRF and redirects
- `SameSite=Lax` + Server Actions' built-in origin check; route handlers that mutate check `Origin`.
- `state` and `nonce` and the PKCE verifier are stored in a short-lived encrypted cookie for the callback only.
- `returnTo` accepts **relative paths only** (no open redirect).

### 5. Logout
- Destroy the session cookie, then RP-initiated logout at Keycloak's `end_session_endpoint` (`id_token_hint` if the id token is kept, else `client_id` + `post_logout_redirect_uri`). Final choice of keeping `idToken` made in F-003 based on cookie size.

### 6. Tenant switch (ADR-0003)
- A Server Action calls the backend to validate the membership, then refreshes tokens so the new `tenant_id` claim is issued (mechanism — user attribute + refresh, or token exchange — designed in F-003), and updates `activeTenantId` in the session.

## Consequences
+ Stable, certified library; we own and can test every step of the token lifecycle.
+ No tokens in the browser; no new infrastructure for R0/R1.
− More code than Auth.js: login/callback/logout handlers, session encryption, refresh in the proxy (~300 lines, all unit-tested).
− Cookie-based sessions cannot be revoked server-side before expiry; mitigated by short access tokens (5 min) and Keycloak session revocation on refresh. Revisit with Redis when needed.
