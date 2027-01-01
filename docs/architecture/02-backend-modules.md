# 2. Backend modules (component diagram)

Spring Modulith with explicitly annotated modules (ADR-0001). Each arrow is an allowed dependency declared in the module's `package-info.java` and checked by `ModularityTest`. A module exposes only its root package; `internal` packages are private.

```mermaid
flowchart TB
    subgraph shared["shared (OPEN)"]
        direction LR
        tenant["tenant<br/>TenantContext, TenantScope,<br/>runAsPlatform / runAsPlatformInTenant / runInTenant"]
        security["security<br/>Role, AccessGrant(s),<br/>establishmentAccess bean"]
        audit["audit<br/>AuditLog (record, guard)"]
        web["web<br/>ProblemDetail + codes, PresentFieldsAdvice,<br/>RequestIdFilter, LogSafe"]
        persistence["persistence<br/>TenantAwareEntity, DataIntegrity"]
        mailp["mail<br/>SMTP / Brevo senders, FR/AR templates"]
        pdf["pdf<br/>PdfRenderer (Apache FOP), fonts (ADR-0018)"]
    end

    subgraph platform["platform"]
        direction LR
        org["Organization<br/>(console + owner profile)"]
        est["Establishment<br/>EstablishmentApi"]
        setup["SetupProgress<br/>SetupStepRequirement (SPI)"]
    end

    subgraph identity["identity"]
        direction LR
        user["AppUser, Membership,<br/>CurrentUser (implements AccessGrants)"]
        inv["Invitations<br/>(console, school, public)"]
        staff["Staff accesses and their history<br/>StaffAccessRules (ADR-0028)"]
        kcclient["Keycloak admin client"]
        binding["AccountBindings<br/>(ADR-0013 guard)"]
    end

    subgraph academic["academic"]
        direction LR
        catalog["Reference catalog<br/>(global, read-only)"]
        structure["AcademicYear, Term,<br/>OfferedLevel, SchoolClass,<br/>Subject, LevelSubject (F-201)<br/>AcademicStructureApi"]
        spi["SetupStepRequirement impl<br/>ACADEMIC_YEAR, LEVELS, CLASSES"]
    end

    subgraph finance["finance"]
        svc["SchoolService<br/>SchoolServiceApi"]
        plan["FeePlan, Fee, FeePeriod, FeePrice,<br/>DiscountRule (F-104)"]
        fees["StudentFeeFile, installment, Subscription,<br/>StudentDiscount, StaffFamily, FeeReview<br/>InstallmentPlanner (F-104)"]
        efees["EnrollmentLifecycle impl"]
        pay["Payment, PaymentMeans, payment_allocation,<br/>CreditUse, Refund, Receipt<br/>SharingPlanner, MoneyPlanner (F-105)<br/>payment table, late families,<br/>cheques, totals (F-106)"]
    end

    subgraph student["student"]
        direction LR
        stu["Family, Guardian, Student<br/>StudentApi (F-104/F-109)"]
        enr["Enrollment, EnrollmentPlacement<br/>(F-103)"]
        imp["StudentImport (F-109)<br/>reads .xlsx through shared.excel"]
        num["Matricule numbering"]
        cnt["ActiveStudentCounts impl<br/>(plan limit)"]
    end

    subgraph teaching["teaching"]
        tc["TeacherClass, TeacherClassSubject<br/>classes and subjects of a teacher, « Mes classes »<br/>(F-111, F-201, ADR-0029, ADR-0031)"]
    end

    subgraph later["Placeholders (no code yet)"]
        direction LR
        grading["grading"]
        attendance["attendance"]
        communication["communication"]
    end

    platform --> shared
    identity --> platform
    identity --> shared
    academic --> platform
    academic --> shared
    finance --> academic
    finance --> platform
    finance --> student
    finance --> identity
    finance --> shared
    student --> platform
    student --> identity
    student --> academic
    student --> shared
    teaching --> identity
    teaching --> academic
    teaching --> student
    teaching --> shared
    spi -. "implements SPI<br/>(no platform → academic edge)" .-> setup
    later -.-> shared
```

**Rules visible here**
- `platform` depends on nothing but `shared`, so every module may depend on it (establishments live there for that reason, ADR-0014 §3).
- `platform` asks `academic` whether a setup step is satisfied through the `SetupStepRequirement` SPI, so there is no dependency cycle.
- `academic` asks how many active students a class or level has through the `ClassStudents` SPI, implemented by `student` (F-103 AC-17): no `academic → student` edge.
- `student` tells `finance` about every change of an enrollment through the `EnrollmentLifecycle` SPI, in the same transaction (F-104, ADR-0017): no `student → finance` edge.
- `teaching` stands above `identity`, `academic` and `student`, because a teacher in a class needs the three (F-111, ADR-0029). When an access or a class stops, `identity` and `academic` publish an event; `teaching` closes the links in the same transaction: no edge back.
- `academic` asks how many teachers have a subject through the `LevelSubjectUse` SPI, implemented by `teaching`, before a subject leaves a level; it then publishes `LevelSubjectWithdrawn` in the same transaction (F-201, ADR-0031): no `academic → teaching` edge.
- Payments live in `finance` beside the installments they pay (F-105, ADR-0019), so "is it paid?" needs no public API.
- Cross-tenant work goes through `TenantContext` only (`runAsPlatform*` for platform admins, `runInTenant` for invitation acceptance; callers restricted by ArchUnit, ADR-0011).
- Every endpoint with `{establishmentId}` is guarded by `@establishmentAccess.can(...)` (ADR-0014 §1; ArchUnit + contract-driven IT).

**Public APIs between modules**

| Provider | API | Used by |
|---|---|---|
| `platform` | `EstablishmentApi` (`findSummary`, `findAll`, `exists`, `lock`, header of a document), `Cycle`, `SetupStep`, `SetupStepRequirement` | `academic`, `finance`, `identity` |
| `academic` | `AcademicStructureApi` (years, terms, offered levels, classes, subjects of a level, `lockOfferedLevel`, `lockClass`), `ClassStudents` and `LevelSubjectUse` SPIs, events `SchoolClassDeactivated` and `LevelSubjectWithdrawn` | `student` (F-103 enrollment, F-109 import), `finance` (F-104 fee plan), `teaching` (F-111, F-201) |
| `identity` | `TeacherAccesses` (active TEACHER access in a school, names of teachers), event `StaffAccessEnded` | `teaching` (F-111) |
| `student` | `StudentApi` (pupils of a class for a teacher: names, matricule, gender only (F-111); students, enrollments of a year, levels of a student over the year, family members, family visible to the caller; for F-105, names only: children and guardians of a family, search of people; for F-106, phone of the primary guardian of a visible family), `EnrollmentLifecycle` SPI | `finance` (F-104, F-105, F-106), `teaching` (F-111) |
| `finance` | `SchoolServiceApi.findActive` | nobody yet |
| `shared` | `TenantContext`, `AuditLog`, `EstablishmentAccess`, `Role` | everyone |
