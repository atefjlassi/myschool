# 5. Sequence diagrams

## 5.1 Login (BFF, OIDC code + PKCE)
ADR-0008. Tokens never reach the browser.

```mermaid
sequenceDiagram
    autonumber
    actor U as User (browser)
    participant N as Next.js BFF
    participant K as Keycloak
    participant A as Spring API

    U->>N: GET /fr (no session)
    N-->>U: 302 /auth/login (returnTo kept)
    U->>N: GET /auth/login
    N->>N: create PKCE verifier + state + nonce (short-lived cookie)
    N-->>U: 302 Keycloak authorize (client myschool-web, ui_locales=fr)
    U->>K: login form (MySchool theme, FR/AR, ADR-0015), may switch language
    K-->>U: 302 /auth/callback?code&state
    U->>N: GET /auth/callback
    N->>K: token request (code + verifier, client secret)
    K-->>N: access token (tenant_id claim), refresh token, id token (locale claim)
    N->>A: GET /api/v1/me (Bearer)
    A-->>N: user (preferredLocale), active organization, roles, organizations
    opt id token locale differs from preferredLocale (switched on the Keycloak page, F-007)
        N->>N: swap returnTo locale (safe, never the /fr console), set NEXT_LOCALE
        N->>A: PUT /api/v1/me/preferred-locale (best effort)
    end
    N-->>U: Set-Cookie __Host-myschool_session (encrypted JWE), 302 returnTo
    Note over N,K: proxy.ts refreshes the access token before expiry,<br/>a tenant switch = set active_tenant_id attribute + refresh
```

## 5.2 One API request through tenant isolation
ADR-0002, ADR-0009, ADR-0014. The tenant comes only from the JWT.

```mermaid
sequenceDiagram
    autonumber
    participant N as Next.js (Server Action)
    participant F as Security filters
    participant C as Controller
    participant S as Service
    participant T as TenantAwareJpaTransactionManager
    participant DB as PostgreSQL (RLS)

    N->>F: PUT /api/v1/establishments/{id}/academic-years/{yearId}<br/>Bearer JWT, X-Request-Id
    F->>F: validate JWT, read tenant_id claim
    F->>F: load memberships → AccessGrants (cached 60 s)
    F->>C: authenticated principal (CurrentUser)
    C->>C: @PreAuthorize @establishmentAccess.can(#establishmentId, 'OWNER','DIRECTOR')
    alt director of another establishment
        C-->>N: 403 auth.forbidden
    end
    C->>S: replaceYear(...)
    S->>T: begin transaction
    T->>DB: set_config app.tenant_id / app.user_id / app.platform (transaction-local)
    S->>DB: SELECT ... FOR UPDATE establishment (serialize overlap check)
    S->>DB: UPDATE academic_year, terms (version check)
    DB->>DB: RLS policy tenant_isolation filters every row
    S->>T: commit (settings reset automatically)
    S-->>C: result
    C-->>N: 200 JSON  (errors: RFC 9457 ProblemDetail with i18n code)
```

## 5.3 Owner invitation, end to end
F-004, ADR-0011, ADR-0013.

```mermaid
sequenceDiagram
    autonumber
    actor P as Platform admin
    actor I as Invitee
    participant N as Next.js BFF
    participant A as Spring API
    participant K as Keycloak
    participant M as Mail
    participant DB as PostgreSQL

    P->>N: console: invite owner (email, language)
    N->>A: POST /platform/organizations/{id}/invitations
    A->>DB: organization open? (TRIAL / ACTIVE)
    A->>K: find user by email (Admin API)
    A->>DB: account_binding_allows(user, tenant, OWNER)?
    alt bound to another organization
        A-->>N: 409 invitation.accountInOtherOrganization
    end
    A->>DB: runAsPlatformInTenant: INSERT invitation (SHA-256 token hash), audit
    A->>M: invitation email (FR/AR) with link /{lang}/invitations/{token}
    A-->>N: 201 + one-time link (shown once)

    I->>N: open link (public page, per-IP rate limit, Referrer-Policy strict-origin)
    N->>A: GET /invitations/{token} (preview)
    A-->>N: organization name, role, expiry
    I->>N: "Créer mon compte"
    N->>A: POST /invitations/{token}/account
    A->>DB: lock invitation, check token, status, 5-min cooldown, reserve
    A->>K: create user (no password), execute-actions-email<br/>(client myschool-invitations, redirect to /accept)
    K->>M: "choose your password" email
    I->>K: set profile + password (policy enforced)
    K-->>I: redirect /{lang}/invitations/{token}/accept
    I->>N: accept page → normal login (5.1) → back to accept
    N->>A: POST /invitations/{token}/accept (Bearer)
    A->>DB: runInTenant: lock invitation, recheck, account_binding_allows,<br/>INSERT membership OWNER (trigger updates account_binding), mark ACCEPTED, audit
    A-->>N: 200
    N->>A: POST /me/active-tenant → Keycloak attribute
    N->>K: refresh token (new tenant_id)
    N-->>I: redirect /{lang}/setup (wizard, 5.4)
```

**A staff invitation (F-107)** follows the same steps, with these differences:
- It is sent by the owner or a director (`POST /staff-invitations`), for one school or for all. Keycloak is not asked and the sender never learns that the e-mail belongs to another organization (ADR-0013 §3.4).
- At most 30 e-mails per hour and organization.
- When it is accepted, the **current** rights of the sender are checked again (`409 invitation.noLongerValid`), and the membership is created for the school of the invitation.
- The person arrives on the home page, not in the wizard.

## 5.4 Setup wizard step (resume and completion)
F-101.

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner
    participant N as Next.js BFF
    participant A as Spring API
    participant P as platform (SetupProgressService)
    participant Ac as academic (SPI impl)

    O->>N: GET /fr (home)
    N->>A: GET /setup-progress
    A-->>N: nextStep = {ACADEMIC_YEAR, establishmentId}
    N-->>O: redirect /fr/setup/{establishmentId}/academic-year
    O->>N: submit year + 3 terms (Server Action, zod)
    N->>A: POST /establishments/{id}/academic-years
    A-->>N: 201 (or 400 field errors terms[i].startDate ...)
    N->>A: POST /setup-progress/completed-steps {ACADEMIC_YEAR, establishmentId}
    A->>P: completeStep
    P->>Ac: SetupStepRequirement.isSatisfied(establishmentId)?
    Ac-->>P: true (a year exists)
    P-->>A: progress with next step LEVELS
    A-->>N: 200
    N-->>O: navigate to /fr/setup/{id}/levels (draft cleared)
```

## 5.5 Record a payment and print its receipt
F-105, ADR-0019. The sharing is proposed by the server and checked again under locks.

```mermaid
sequenceDiagram
    autonumber
    actor S as Secretary
    participant N as Next.js BFF
    participant A as Spring API (finance)
    participant DB as PostgreSQL

    S->>N: type the amounts
    N->>A: POST …/family-accounts/{familyId}/sharing-proposals
    A-->>N: which installments each means pays, credit
    S->>N: Enregistrer
    N->>A: POST …/payments (idempotencyKey, means, sharing)
    A->>DB: lock the money of the family, then look for the key
    alt same key, same content
        A-->>N: 201, the same payment
    else new
        A->>DB: lock students, plans (shared), installments; read again
        opt something changed
            A-->>N: 409 resource.conflict (new proposal)
        end
        A->>DB: lock the receipt counter, take the next number
        A->>DB: INSERT payment, means, allocations, receipt (frozen), audit
        Note over DB: triggers check the sums at commit
        A-->>N: 201 payment and receipt number
    end
    S->>N: Imprimer le reçu (FR or AR)
    N->>A: POST …/payments/{paymentId}/receipt-prints
    A->>DB: first_opened_at, only if empty: original, else duplicate; audit
    A->>A: PDF from the frozen copy (Apache FOP)
    A-->>N: PDF, never cached
```

## 5.6 One click in the payment table
F-106, ADR-0027. The same locks and rules as a payment of F-105; only the way in is shorter.

```mermaid
sequenceDiagram
    autonumber
    actor S as Secretary
    participant N as Next.js BFF
    participant A as Spring API (finance)
    participant DB as PostgreSQL

    S->>N: click the circle of a month (a second click within 0.7 s is ignored)
    N->>A: POST …/payment-grid/students/{id}/months/{month}/payments (idempotencyKey, left, date)
    A->>DB: lock the money of the family, then look for the key
    alt same key
        A-->>N: 201, the same payment (a lost answer is asked again)
    else what is left is not the amount on the screen
        A-->>N: 409 resource.conflict, the table is read again
    else the family has a credit here
        A-->>N: 409 payment.creditAvailable, the window opens
    else
        A->>DB: INSERT payment (one_click), cash, allocations, receipt, audit
        A-->>N: 201 receipt number, end of the undo, new row of the student
    end
    N-->>S: the box is paid, with « Annuler » and « Imprimer le reçu »
    opt Annuler, by the same person, within 10 minutes, receipt not opened
        N->>A: POST …/payments/{paymentId}/undo
        A->>DB: cancel as in F-105, reason « Erreur de saisie », audit
    end
```

## 5.7 A teacher opens a class, and an access that stops
F-111, ADR-0029. The two conditions are read again at each request, so nothing waits for the end of a session.

```mermaid
sequenceDiagram
    autonumber
    actor T as Teacher
    actor O as Owner
    participant A as Spring API (teaching)
    participant I as identity
    participant DB as PostgreSQL

    T->>A: GET /my-classes/{schoolClassId}
    A->>I: schools where this person has an active TEACHER access
    A->>DB: open link to this class, active, in the current year of one of these schools
    alt one is missing
        A-->>T: 404 class.notFound, the same answer for any class
    else
        A->>DB: audit teacherClass.viewed (ids only), then the pupils of today
        A-->>T: names, matricule, girl or boy
    end

    O->>I: POST …/staff-members/{userId}/stop
    I->>DB: lock the person, membership REVOKED
    I->>A: StaffAccessEnded, in the same transaction
    A->>DB: close the open links of this school, one audit event per class
    I-->>O: 200 (if closing a link fails, the access is not stopped either)
```

## 5.8 Opening balances with an Excel file
F-110, ADR-0030. The file and its lines are never stored: the browser keeps them until they are saved.

```mermaid
sequenceDiagram
    autonumber
    actor D as Owner or director
    participant N as Next.js (BFF)
    participant A as Spring API (finance)
    participant DB as PostgreSQL

    D->>N: Télécharger
    N->>A: POST …/opening-balance-files
    A->>DB: running students, price of the first month billed, audit
    A-->>D: .xlsx with names and prices
    D->>N: the file filled in
    N->>A: POST …/opening-balance-file-previews
    A->>DB: students and present balances (read only)
    A-->>N: each line with its calculation and its problems
    D->>N: corrects, answers for the empty lines, Enregistrer
    N->>A: PUT …/opening-balances (chosen lines)
    A->>DB: lock money of the families, students, plan (shared), installments, means; read again
    alt a balance changed, or its money was refunded
        A-->>N: 409 with rows[i], nothing saved
    else
        A->>DB: debts as installments, money paid ahead as payments without receipt
        A->>DB: allocations on the oldest months, history, one audit event per student
        A-->>N: 200 numbers of students
    end
```
