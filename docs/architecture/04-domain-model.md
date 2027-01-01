# 4. Domain model (class diagram)

Entities as persisted (Flyway migrations up to `V202612171160`). Audit columns (`created_*`, `updated_*`) and `version` are left out. Stereotypes:
- **«tenant»**: has `tenant_id`, Hibernate `@TenantId`, RLS `ENABLE + FORCE` (ADR-0002, ADR-0009). Links between tenant tables include `tenant_id` on both sides (ADR-0014).
- **«global»**: no tenant; either platform-owned or a read-only reference catalog.
- **«guard»**: bookkeeping maintained by database triggers; the app role cannot read it (ADR-0013).

```mermaid
classDiagram
    direction LR

    class Organization {
        «global»
        UUID id
        String slug
        String legalNameFr
        String legalNameAr
        String taxId
        String phone, email
        String addressFr, addressAr
        OrganizationStatus status
        Integer planMaxStudents
        LocalDate planExpiresOn
    }
    class AppUser {
        «global»
        UUID id
        String keycloakSub
        String email
        String displayName
        String preferredLocale
    }
    class Membership {
        «tenant»
        Role role
        UUID establishmentId [0..1]
        MembershipStatus status
    }
    class Invitation {
        «tenant»
        String email
        Role role
        String language
        String tokenHash
        UUID establishmentId [0..1]
        UUID sentBy
        InvitationStatus status
        Instant expiresAt
        int sentCount
        Instant accountEmailSentAt
    }
    class StaffAccessEvent {
        «tenant, insert-only»
        Instant occurredAt
        UUID actorUserId
        Action action
        Role role
        UUID establishmentId [0..1]
        Role previousRole [0..1]
        UUID previousEstablishmentId [0..1]
    }
    class AccountBinding {
        «guard»
        int tenantCount
        UUID staffTenantId [0..1]
    }
    class AuditEvent {
        «global, append-only»
        Instant occurredAt
        String actorType
        UUID actorUserId
        UUID tenantId [0..1]
        String action
        String outcome
        String requestId
        String contextType, contextId [0..1]
    }
    class Family {
        «tenant»
        String addressText [0..1]
    }
    class Guardian {
        «tenant»
        String lastNameFr, firstNameFr
        String lastNameAr, firstNameAr
        GuardianRelationship relationship
        String phone [0..1]
        String email [0..1]
        boolean isPrimary
    }
    class Student {
        «tenant»
        String matricule
        String lastNameFr, firstNameFr
        String lastNameAr, firstNameAr
        LocalDate birthDate [0..1]
        Gender gender [0..1]
        StudentStatus status
        ArchiveReason archiveReason [0..1]
        String notes [0..1]
    }
    class StudentNumbering {
        «tenant»
        String prefix
        int width
        long nextNumber
    }
    class Establishment {
        «tenant»
        String nameFr
        String nameAr
        List~Cycle~ cycles
        String directorNameFr, directorNameAr
        String phone
        String authorizationNumber
    }
    class SetupProgress {
        «tenant»
        SetupStep step
        UUID establishmentId [0..1]
        Instant completedAt
    }
    class AcademicYear {
        «tenant»
        String label
        LocalDate startDate
        LocalDate endDate
    }
    class Term {
        «tenant»
        short ordinal
        LocalDate startDate
        LocalDate endDate
    }
    class OfferedLevel {
        «tenant»
        String labelFr, labelAr
        String shortCode
        int catalogVersion
        boolean active
    }
    class SchoolClass {
        «tenant»
        String name
        Short capacity
        boolean active
    }
    class StudentImport {
        «tenant»
        String fileName
        int studentCount
        Instant undoneAt
    }
    class Enrollment {
        «tenant»
        LocalDate enrolledOn, endedOn
        EnrollmentEndReason endReason
    }
    class EnrollmentPlacement {
        «tenant»
        LocalDate fromDate, toDate
    }
    class SchoolService {
        «tenant»
        SchoolServiceType type
        String nameFr, nameAr
        boolean active
    }
    class CatalogSchoolYear {
        «global, read-only»
        String label
        LocalDate startDate, endDate
        Term[3] terms
    }
    class CatalogCycle {
        «global, read-only»
        String code
        String labelFr, labelAr
    }
    class CatalogLevel {
        «global, read-only»
        String code
        String labelFr, labelAr
        String shortCode
        String sectionMode
    }
    class TeacherClass {
        LocalDate fromDate
        LocalDate toDate
    }
    class Subject {
        «tenant»
        String nameFr, nameAr
    }
    class LevelSubject {
        «tenant»
        boolean counted
        BigDecimal coefficient
        int sortOrder
        boolean active
    }
    class TeacherClassSubject {
        «tenant»
        LocalDate fromDate, toDate
    }
    class CatalogSubject {
        «global, read-only»
        String code
        String labelFr, labelAr
    }
    class CatalogLevelSubject {
        «global, read-only»
        BigDecimal coefficient
        int sortOrder
    }
    class CatalogSection {
        «global, read-only»
        String code
        String labelFr, labelAr
    }

    Organization "1" *-- "0..*" Establishment : tenant
    Organization "1" *-- "0..*" Membership : tenant
    Organization "1" *-- "0..*" Invitation : tenant
    Organization "1" *-- "0..*" SetupProgress : tenant
    AppUser "1" -- "0..*" Membership : holds
    AppUser "1" -- "0..1" AccountBinding : guarded by
    Invitation "0..*" --> "0..1" AppUser : acceptedBy
    Invitation "0..*" --> "0..1" Establishment : for (null = all)
    StaffAccessEvent "0..*" --> "0..1" AppUser : about
    StaffAccessEvent "0..*" --> "0..1" Invitation : about
    Membership "0..*" --> "0..1" Establishment : scoped to (null = all)
    TeacherClass "0..*" --> "1" AppUser : who teaches (F-111)
    TeacherClass "0..*" --> "1" SchoolClass : from a day to a day
    Establishment "1" *-- "0..*" AcademicYear
    Establishment "1" *-- "0..*" SchoolService
    Establishment "1" -- "0..*" SetupProgress : per-establishment steps
    AcademicYear "1" *-- "1..6" Term : ordinal (3 by default)
    AcademicYear "1" *-- "0..*" OfferedLevel
    OfferedLevel "1" *-- "0..*" SchoolClass
    Establishment "1" *-- "0..*" Subject : names, for all years (F-201)
    OfferedLevel "1" *-- "0..*" LevelSubject : coefficient of the year
    LevelSubject "0..*" --> "1" Subject
    Subject "0..*" --> "0..1" CatalogSubject : copied from
    CatalogLevel "1" *-- "0..*" CatalogLevelSubject : usual subjects, by section
    CatalogLevelSubject "0..*" --> "1" CatalogSubject
    TeacherClass "1" *-- "0..*" TeacherClassSubject : what is given, from a day to a day
    TeacherClassSubject "0..*" --> "1" LevelSubject : same level as the class
    OfferedLevel "0..*" --> "1" CatalogLevel : copied from
    OfferedLevel "0..*" --> "0..1" CatalogSection : copied from
    CatalogCycle "1" *-- "1..*" CatalogLevel
    CatalogLevel "0..*" -- "0..*" CatalogSection : allowed pairs
    Organization "1" *-- "0..*" Family : tenant
    Organization "1" *-- "1" StudentNumbering : tenant
    Family "1" *-- "1..4" Guardian : exactly one primary
    Family "1" *-- "1..*" Student : siblings
    Student "0..*" --> "1" Establishment : belongs to (wide key)
    StudentImport "0..1" -- "0..*" Student : created by
    StudentImport "0..1" -- "0..*" Family : created by
    Student "1" *-- "0..*" Enrollment : one per school year
    Enrollment "0..*" --> "1" AcademicYear : where the year took place
    Enrollment "1" *-- "1..*" EnrollmentPlacement : no gap, no overlap
    EnrollmentPlacement "0..*" --> "1" OfferedLevel
    EnrollmentPlacement "0..*" --> "0..1" SchoolClass : null = without a class
    AcademicYear "1" *-- "0..1" FeePlan : prices of the year (F-104)
    FeePlan "1" *-- "0..*" Fee
    FeePlan "1" *-- "0..*" DiscountRule : sibling, staff, by month
    Fee "0..*" --> "0..1" SchoolService : kind SERVICE only
    Fee "1" *-- "1..*" FeePeriod : month, term or once
    Fee "1" *-- "0..*" FeePrice
    FeePrice "0..*" --> "1" OfferedLevel : from a month
    Student "1" *-- "0..*" StudentFeeFile : one per school year (F-104)
    StudentFeeFile "0..*" --> "1" FeePlan
    Student "1" *-- "0..*" Installment : fee x period, never twice
    Installment "0..*" --> "0..1" Fee : none for an opening balance
    Installment "1" *-- "0..*" InstallmentCorrection : amount typed by hand
    Student "1" *-- "0..*" Subscription : from a month to a month
    Subscription "0..*" --> "1" SchoolService
    StudentFeeFile "1" *-- "0..*" StudentDiscount : sibling, staff, individual
    Family "1" *-- "0..*" StaffFamily : staff mark
    Student "1" *-- "0..*" FeeReview : to verify
    Installment "0..*" --> "0..1" OfferedLevel : the level that was priced
    Family "1" -- "0..*" Payment : pays (F-105)
    Payment "0..*" --> "1" Establishment : received by
    Payment "1" *-- "1..20" PaymentMeans : cash, cheque, traite, transfer
    PaymentMeans "1" *-- "0..*" PaymentMeansStatus : one row per change
    PaymentMeans "1" *-- "0..*" PaymentMeansDeposit : at the bank, or mark removed (F-106)
    PaymentMeans "1" *-- "0..*" PaymentAllocation : what it pays
    PaymentAllocation "0..*" --> "0..1" Installment : live, or released
    CreditUse "1" -- "1..*" PaymentAllocation : one click
    Family "1" -- "0..*" Refund
    Refund "1" *-- "1..*" RefundLine
    RefundLine "0..*" --> "1" PaymentMeans : taken from
    Payment "1" *-- "0..1" Receipt : frozen copy, none for money paid before MySchool
    Student "1" -- "0..*" OpeningBalance : one per establishment (F-110)
    OpeningBalance "1" --> "0..1" Installment : still owed
    OpeningBalance "1" --> "0..1" Payment : paid ahead
    OpeningBalance "1" *-- "1..*" OpeningBalanceChange : who, when, before and after
    AcademicYear "1" *-- "0..1" ReceiptCounter : last number
```

**Enumerations**

| Enum | Values |
|---|---|
| `Role` | staff: `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`; family: `PARENT`, `STUDENT` |
| `OrganizationStatus` | `TRIAL`, `ACTIVE`, `SUSPENDED`, `ARCHIVED` (see diagram 6) |
| `InvitationStatus` | `PENDING`, `ACCEPTED`, `REVOKED` (+ expired, derived from `expiresAt`) |
| `MembershipStatus` | `ACTIVE`, `REVOKED` |
| `StaffAccessEvent.Action` | `INVITED`, `INVITATION_RESENT`, `INVITATION_CANCELLED`, `INVITATION_ACCEPTED`, `ACCESS_ADDED`, `ACCESS_CHANGED`, `ACCESS_STOPPED` |
| `Cycle` | `PRESCHOOL`, `PRIMARY`, `PREPARATORY`, `SECONDARY` |
| `SetupStep` | organization-level: `ORGANIZATION`, `ESTABLISHMENTS`, `DONE`; per establishment: `ACADEMIC_YEAR`, `LEVELS`, `CLASSES`, `SERVICES` |
| `SchoolServiceType` | `CANTEEN`, `TRANSPORT`, `DAYCARE`, `STUDY`, `CLUB`, `OTHER` |
| `FeePlanStatus` | `DRAFT`, `ACTIVE` |
| `FeeKind` | `TUITION`, `REGISTRATION`, `SERVICE`, `OTHER` |
| `FeeRhythm` | `ONCE`, `TERM`, `MONTH` |
| `FeeReview.Type` | `SIBLING_LEFT`, `FAMILY_CHANGED`, `STAFF_MARK_ADDED`, `STAFF_MARK_REMOVED`, `DUE_AFTER_DEPARTURE`, `DUE_AFTER_SUBSCRIPTION_END`, `DUE_AFTER_LEVEL_CHANGE`, `PAID_AFTER_DEPARTURE`, `PAID_AFTER_SUBSCRIPTION_END`, `PAID_AFTER_LEVEL_CHANGE` |
| `FeeReview.Status` | `OPEN`, `KEPT`, `ENDED` |
| `Installment.origin` | `PLAN`, `OPENING` |
| `Payment.Origin` | `RECEIVED`, `OPENING` |
| `OpeningBalances.Kind` | `OWED`, `PAID_AHEAD` |
| `PaymentMeans.Method` | `CASH`, `CHEQUE`, `BILL_OF_EXCHANGE`, `TRANSFER` |
| `PaymentMeans.Status` | `RECEIVED`, `CLEARED`, `REJECTED`, `RETURNED`; cheques and traites only (see diagram 6) |
| `PaymentMeans.RejectionReason` | `NOT_ENOUGH_MONEY`, `ACCOUNT_CLOSED`, `PAYMENT_STOPPED`, `FORM_OR_SIGNATURE`, `OVER_LIMIT`, `OTHER` |
| `StudentStatus` | `ACTIVE`, `ARCHIVED` |
| `GuardianRelationship` | `FATHER`, `MOTHER`, `LEGAL_GUARDIAN`, `GRANDPARENT`, `OTHER` |
| `Gender` | `MALE`, `FEMALE` |
| `ArchiveReason` | `LEFT`, `TRANSFERRED`, `OTHER` |

**Invariants worth knowing**
- `OWNER` memberships and invitations are organization-wide (`establishmentId` null).
- The role and the place of a membership never change: a change stops one row and activates another (ADR-0028). `StaffAccessEvent` keeps what was true at that time.
- An account with a staff role has memberships in **one** organization only; family-only accounts may have several (ADR-0013, enforced by the `AccountBinding` triggers).
- Class names are unique per academic year (case-insensitive); establishment names per organization; offered level per (year, catalog level, section).
- Offered levels are **copies** of catalog entries (labels can be edited per school); the catalog itself is versioned (`catalog_release`) and never written by the app. Its national school calendars (`catalog_school_year`, one per school year) only pre-fill a new academic year; nothing references them.
- A `TeacherClass` links a **person** to a class, not a membership, which is replaced when an access changes. It is open at most once per person and class, closed with a date when the access or the class stops, and never deleted (F-111, ADR-0029).
- Subjects (F-201, ADR-0031): a `Subject` holds the names, for all levels and years of one school; a `LevelSubject` holds the coefficient, for one level of one school year. No coefficient on a counted subject means "to complete". A `LevelSubject` that a teacher ever had is hidden, never deleted. The database refuses a `TeacherClassSubject` of another level than the class. A list is saved as a whole under the version of its `OfferedLevel`.
- A `TEACHER` membership always has an establishment; one without opens nothing (F-111).
- An offered level or class that is referenced cannot be deleted: deactivate it instead (F-101 AC-8).
- Fees (F-104, ADR-0017): an installment copies its price, discount and due date; a change rewrites only the periods it names, never a paid one unless OWNER or DIRECTOR releases it (F-105). It keeps the establishment where it was charged when the student moves.
- Payments (F-105, ADR-0019): an allocation never changes its amount, it is released. The live allocations of an installment never exceed its amount, and those of a means, with its refunds, never exceed the means; triggers check both at commit. Credit is calculated, never stored. A payment is never edited or deleted. The receipt is a frozen copy, numbered without gap per establishment and school year.
- Opening balances (F-110, ADR-0030): a debt from before is an `Installment` and money paid ahead is a `Payment`, both with `origin = OPENING`. The first has no fee; the second has no receipt and is never in the list of payments nor in the cash desk. Every query says which origin it reads. The amount is read from the installment or the payment, never copied.
- Payment table (F-106, ADR-0027): a click is a real cash payment (`Payment.oneClick`), so nothing says "paid" twice. "Remis à la banque" is a date on the means (`depositedOn`), not a status; `PaymentMeansDeposit` keeps who set it and who removed it. Late amounts, groups of cheques and totals are calculated at each read, never stored.
- Students and families (F-102): a guardian phone is unique per organization; a family has 1–4 guardians with exactly one primary, who has a phone (deferred trigger); a matricule is unique per organization and never reissued (`used_matricule`); archive is the normal end of a file, delete only when nothing references the record. Students are establishment-scoped, families organization-wide (visible through their children, ADR-0014 §1b).
