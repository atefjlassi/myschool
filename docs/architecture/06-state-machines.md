# 6. State machines

## 6.1 Organization lifecycle
`platform.OrganizationStatus.allowedTransitions()` (F-004 AC-7). The API returns `allowedTransitions` so the console never duplicates this table.

```mermaid
stateDiagram-v2
    [*] --> TRIAL : created by platform admin
    TRIAL --> ACTIVE : customer pays
    TRIAL --> SUSPENDED
    ACTIVE --> SUSPENDED : non-payment
    SUSPENDED --> ACTIVE : reactivated
    SUSPENDED --> ARCHIVED : confirm by typing the slug
    ARCHIVED --> SUSPENDED : reactivated, then checked

    note right of SUSPENDED
        Users still log in, data is read-only,
        banner shown, invitations refused
    end note
    note right of ARCHIVED
        Hidden from /me and the switcher,
        data kept, comes back suspended
    end note
```

## 6.2 Invitation
F-004 AC-2…6, F-107. "Expired" is not stored: it is `PENDING` with `expiresAt` in the past.

```mermaid
stateDiagram-v2
    [*] --> PENDING : invite (token hash stored, email sent)
    PENDING --> PENDING : resend (new token, old link dies, sentCount + 1)
    PENDING --> PENDING : account setup requested (cooldown 5 min)
    PENDING --> ACCEPTED : accept (membership created)
    PENDING --> REVOKED : revoke, or the director who sent it lost the right (F-107)
    PENDING --> Expired : expiresAt passed
    Expired --> PENDING : resend
    ACCEPTED --> [*]
    REVOKED --> [*]

    note right of PENDING
        Accept refused, invitation stays PENDING:
        email mismatch (403),
        account bound elsewhere (409, ADR-0013),
        sender may no longer give it (409, F-107),
        organization not open (409)
    end note
```

## 6.3 Membership
```mermaid
stateDiagram-v2
    [*] --> ACTIVE : invitation accepted, or access added (F-107)
    ACTIVE --> REVOKED : removed, stopped or replaced (F-107)
    REVOKED --> ACTIVE : same role and school given again
    note right of ACTIVE
        Only ACTIVE memberships count in the
        account binding guard (ADR-0013).
        Role and school never change (ADR-0028)
    end note
```

## 6.4 Setup progress (wizard)
F-101. One row per completed step; the server computes the next step in this order.

```mermaid
stateDiagram-v2
    [*] --> ORGANIZATION
    ORGANIZATION --> ESTABLISHMENTS
    ESTABLISHMENTS --> PerEstablishment
    state PerEstablishment {
        [*] --> ACADEMIC_YEAR
        ACADEMIC_YEAR --> LEVELS : a year exists
        LEVELS --> CLASSES : offered levels saved
        CLASSES --> SERVICES : classes exist
        SERVICES --> [*] : services may be empty
    }
    PerEstablishment --> DONE : every establishment complete (owner)
    DONE --> [*]
    note right of DONE
        Audited (setup.completed),
        the home page stops proposing to resume
    end note
```

## 6.5 Student file
F-102. Archive is the normal end of a file; delete only when nothing references the record.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : registered (new family or sibling)
    ACTIVE --> ARCHIVED : archive with reason (LEFT, TRANSFERRED, OTHER), date not in the future
    ARCHIVED --> ACTIVE : restore (OWNER, DIRECTOR)
    ACTIVE --> [*] : delete if unreferenced (OWNER, DIRECTOR)
    ARCHIVED --> [*] : delete if unreferenced (OWNER, DIRECTOR)
    note right of ARCHIVED
        Still searchable with the "Archivés" filter,
        still editable, history kept
    end note
```

## 6.6 Enrollment of a school year
F-103. One per student and year. The class can change during the year; each class keeps its dates.

```mermaid
stateDiagram-v2
    [*] --> OPEN : enrolled at a level, with or without a class
    OPEN --> OPEN : change of class or level, with a date
    OPEN --> ENDED : student archived, or moved to another establishment
    ENDED --> OPEN : student restored the same year, or enrolled again
    OPEN --> [*] : cancelled (mistake), if nothing depends on it
    ENDED --> [*] : cancelled (mistake), if nothing depends on it
    note right of ENDED
        A year that is over is a fact:
        no change and no cancellation
    end note
```

## 6.7 Cheque or traite
F-105. Its installments are covered from the first day, and paid once it is cleared.

```mermaid
stateDiagram-v2
    [*] --> RECEIVED : payment recorded, installments covered
    RECEIVED --> CLEARED : cashed (OWNER, DIRECTOR, ACCOUNTANT), installments paid
    RECEIVED --> REJECTED : by the bank (OWNER, DIRECTOR, ACCOUNTANT), due again
    RECEIVED --> RETURNED : given back to the family (OWNER, DIRECTOR), due again
    CLEARED --> RECEIVED : wrong status (OWNER, DIRECTOR)
    REJECTED --> RECEIVED : wrong status (OWNER, DIRECTOR)
    RETURNED --> RECEIVED : wrong status (OWNER, DIRECTOR)
    note right of CLEARED
        Not put back when a refund
        used its money (409 cheque.refunded)
    end note
    state RECEIVED {
        [*] --> AtSchool
        AtSchool --> AtBank : deposited on a date (OWNER, DIRECTOR, ACCOUNTANT)
        AtBank --> AtSchool : mark removed (same roles)
    }
```

"At the bank" (F-106) is a date on the cheque, not a status: no amount changes. A cheque at the bank cannot be returned (`409 cheque.deposited`), and one that is put back keeps its date.

A payment itself has two states: live, or cancelled for good (OWNER, DIRECTOR, with a reason). It is refused while a refund uses its money.

## 6.8 Months already paid, to verify
F-105. When a student leaves, changes level or stops a service after paying ahead.

```mermaid
stateDiagram-v2
    [*] --> OPEN : SECRETARY did the action, or "Décider plus tard"
    [*] --> KEPT : "Garder", chosen in the dialog
    [*] --> ENDED : "Libérer", chosen in the dialog
    OPEN --> KEPT : the months stay paid
    OPEN --> ENDED : cancelled or repriced, the money becomes credit
    KEPT --> OPEN : reopened
```
