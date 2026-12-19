# 1. System context and containers

The browser only talks to Next.js. Next.js is the BFF (ADR-0007, ADR-0008): it holds the tokens in an encrypted cookie and calls Spring with the user's access token. Spring trusts only the JWT; PostgreSQL enforces tenant isolation with Row-Level Security (ADR-0002, ADR-0009).

```mermaid
flowchart LR
    subgraph people["People"]
        admin["Platform admin<br/>(us)"]
        staff["School staff<br/>owner, director, secretary,<br/>accountant, teacher"]
        family["Parents / students<br/>(later releases)"]
    end

    subgraph myschool["MySchool"]
        next["Next.js 16 BFF<br/>App Router, Server Actions,<br/>proxy.ts, next-intl FR/AR<br/><i>session: __Host-myschool_session (JWE)</i>"]
        api["Spring Boot 4.2 API<br/>modular monolith (Spring Modulith)<br/>OAuth2 resource server"]
        db[("PostgreSQL 18<br/>RLS ENABLE + FORCE<br/>app role: myschool_app")]
    end

    kc["Keycloak 26<br/>realm myschool<br/>clients: myschool-web,<br/>myschool-invitations,<br/>myschool-backend"]
    mail["Mail<br/>Mailpit (local) / Brevo (prod)"]

    admin -- HTTPS --> next
    staff -- HTTPS --> next
    family -. later .-> next
    next -- "OIDC code + PKCE<br/>(openid-client)" --> kc
    next -- "REST + Bearer JWT<br/>X-Request-Id" --> api
    api -- "JWT validation (JWKS)" --> kc
    api -- "Admin API (service account):<br/>create user, execute-actions-email,<br/>user locale" --> kc
    api -- "JDBC, per-transaction<br/>app.tenant_id / app.user_id / app.platform" --> db
    api -- "invitation emails<br/>(SMTP / Brevo API)" --> mail
    kc -- "password setup / reset emails" --> mail
```

| Container | Owns | Key ADRs |
|---|---|---|
| Next.js BFF | Pages FR/AR (RTL), session cookie, token refresh, Server Actions, per-IP rate limits on public invitation pages | 0004, 0007, 0008, 0012 |
| Spring API | Business rules, authorization (roles + establishment scope), audit log, contract `docs/api/openapi.yaml` | 0001, 0003, 0006, 0010, 0011, 0013, 0014 |
| PostgreSQL | Data, tenant isolation (RLS), cross-tenant invariants (account binding guard), Flyway migrations | 0002, 0009, 0013, 0014 |
| Keycloak | Identities, passwords, password policy, login theme FR/AR, `tenant_id` claim from the `active_tenant_id` attribute | 0003, 0008, 0011 |
