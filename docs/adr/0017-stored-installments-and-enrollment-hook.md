# ADR-0017 — Fees are stored installments, kept in step with the enrollment by a synchronous hook

**Status:** accepted · 2026-12-23 · F-104 (Gate 2); builds on ADR-0001 (modules), ADR-0005 (family = billing account), ADR-0010 (audit), ADR-0014 (scope, composite keys); detail in `docs/features/F-104-services-fee-plans.md`, section "Design"

## Context
- F-105 (payments), F-106 (unpaid) and F-110 (opening balances) need one answer to "what does this student owe, and when".
- Prices, levels, discounts and subscriptions change during the year. What is already due or paid must not change behind the school's back.
- Fees follow the enrollment (`student`), but money belongs to `finance`, and `student` must not depend on it.
- `ReferenceProbe` refuses to remove an enrollment as soon as another table points to it. Automatic fees would block every cancel (F-103 AC-9) and every import undo (F-109 AC-12).

## Decision
1. **Installments are rows, not a calculation.** One row per student, fee and period, with its list price, discount, amount and due date copied in. It has a stable id: payments will point to it.
2. **A change rewrites only the periods it names.** Never a paid installment, never a corrected one; one already due only for OWNER and DIRECTOR. No nightly job and no silent recalculation.
3. **`student` calls `finance` through an SPI in the same transaction.** `student` publishes the interface `EnrollmentLifecycle`; `finance` implements it, like `ClassStudents` between `academic` and `student`. Both sides commit or roll back together.
4. **Finance tables reference the student and the school year, not the enrollment row.** The SPI decides if an enrollment may be removed (`409 enrollment.inUse`) and removes its automatic fees first. The foreign key to `student` still protects a student who has fees.
5. **An installment is a fact of its school year** (ADR-0014 §1b (g)). It keeps its establishment when the student moves, and its read and write scope is that establishment. All fee operations of one student are therefore nested under `/establishments/{establishmentId}/…`.

## Alternatives rejected
- **Calculate the amounts at each read:** no id to pay against, and a price change would rewrite the past.
- **Application events after commit:** a student could be enrolled without fees after a failure, and an error could not refuse the action.
- **`finance` tables pointing to `enrollment`:** blocks cancel and undo through `ReferenceProbe`, for rows nobody typed.
- **A generic rule engine for discounts:** three kinds of discounts are enough for R1.

## Consequences
+ F-105, F-106 and F-110 read one table.
+ Every amount can be explained: price, discount, correction, who and when.
− `installment` is written and read with plain SQL (`InstallmentStore`), not as a Hibernate entity: activation writes thousands of rows. The store filters `tenant_id` in every statement, besides RLS. It is the fourth exception to "every tenant table is an entity" (`RlsCoverageIT`).
− Enrollment operations do more work in one transaction. Activation writes about 20,000 rows for 1,500 students, so it uses batch inserts.
− A new module that depends on enrollments (attendance, marks) can implement the same SPI; the order between implementations must then be defined.
