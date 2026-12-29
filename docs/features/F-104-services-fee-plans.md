# F-104 — Services & fee plans, sibling and staff discounts

- **Release:** R1
- **Status:** done, merged 2026-12-23 ([#29](https://github.com/atefjlassi/myschool/pull/29)) · approved (Gate 1, 2026-12-23), with every recommendation · design approved (Gate 2, 2026-12-23) · screens approved (Gate 1b, 2026-12-23, version 2 in [`docs/design/F-104-services-fee-plans/`](../design/F-104-services-fee-plans/README.md))
- **Modules:** `finance` (prices, discounts, subscriptions, installments); `student` and `academic` (they tell `finance` when an enrollment changes)
- **Roles:** OWNER, DIRECTOR (write); SECRETARY (subscriptions, read); ACCOUNTANT (read); TEACHER, PARENT, STUDENT none in R1
- **Depends on:** F-101 (school years, terms, levels, services), F-102 (families), F-103 (enrollment)
- **Feeds:** F-105 (payments), F-110 (opening balances), F-106 (unpaid), F-108 (rollover)

## Why
An owner wants to know "who owes what". Today MySchool knows the students, their level and the services, but no price. Schools keep prices, brothers' discounts and special agreements in Excel or in someone's memory, so two people can give a family two different amounts. F-104 gives one answer: what each student must pay, and when. Payments come next (F-105).

## User stories
- As an **owner**, I set the prices of the year once, per level and per service, so that every family gets the right amount.
- As an **owner**, I set the discount for brothers and sisters and for staff children, so that it is applied the same way for everyone.
- As an **owner**, I give one family a special price with a reason, so that the agreement is written down.
- As a **secretary**, I sign a student up for the canteen or the bus from a given month, so that it is charged from that month.
- As a **secretary**, I tell a parent on the phone what each child costs, month by month.
- As a **director**, I change a student's level and see the effect on the price before I confirm.
- As an **accountant**, I see what a family must pay for all its children in my school.

## Terms
| Term (code) | French | Arabic | Meaning |
|---|---|---|---|
| Fee plan (`FeePlan`) | Grille tarifaire | تعريفة | All prices of one establishment for one school year |
| Fee (`Fee`) | Frais | معلوم | One line of the plan: tuition, registration, canteen… |
| Tuition | Scolarité | معلوم الدراسة | |
| Registration fee | Frais d'inscription | معلوم الترسيم | |
| Subscription (`Subscription`) | Abonnement | اشتراك | A student uses a service from one month to another |
| Installment (`Installment`) | Échéance | قسط | One amount to pay for one student, one fee, one period, with a due date |
| Discount (`Discount`) | Remise | تخفيض | Sibling, staff or individual |

Arabic **[VERIFY]** with a native speaker. The glossary has "Invoice — Facture / Échéance". This spec uses `Installment` for the échéance and keeps `Invoice` for a legal invoice, if one is ever needed. The glossary has these terms.

## Example
Family with two children, 2026-2027, months billed September to June (10). The second child is in 7ème.

| Fee | List price | Second child (sibling discount 10 % on tuition) | Year |
|---|---|---|---|
| Registration, once | 150.000 | 150.000 | 150.000 |
| Tuition, monthly | 280.000 | 252.000 | 2 520.000 |
| Canteen, monthly, from October | 90.000 | 90.000 | 810.000 |
| **Total** | | | **3 480.000 TND** |

- **Level change on 12 January** to a level at 300.000: January stays at 252.000; February to June become 270.000.
- **The child then leaves on 10 March:** March stays due. April, May and June are cancelled, for tuition and canteen.

The amounts are invented.

## Acceptance criteria

### Fee plan
- **AC-1** Given an establishment and a school year, then there is one fee plan. It holds fees of four kinds: tuition, registration, service, other. A service fee is linked to one service of the establishment (F-101). A plan can have several tuition or other fees.
- **AC-2** Each fee has a price per offered level (2ème to 4ème secondaire: per level and section). One price can be copied to all levels at once. **Empty** means "this fee is not for this level"; **0.000** means "free".
- **AC-3** Each fee has one rhythm: **once**, **per term** or **per month**. The price is the amount of one period. For a monthly fee the user ticks the months billed; by default, all months of the school year. Each fee has its due dates: a day of the month (1 to 28), a date per term, or one date.
- **AC-4** A plan is a **draft** until OWNER or DIRECTOR activates it. A draft charges nobody and can be changed freely.
- **AC-5** The plan has a **billing start month** ("Facturer à partir de"). Nothing is charged for periods before it. A school that starts with MySchool in January sets January; the past is an opening balance (F-110).
- **AC-6** Before activation the user sees a preview: number of students, total for the year, total of discounts, levels with students but without tuition price, subscribed services without price. Activation is refused while a level **with enrolled students** has no tuition price, or a subscribed service has no price (`409 feePlan.incomplete`, with the list).
- **AC-7** Given a plan is activated, then every enrolled active student gets their installments, all or none. Activating twice, or two users at the same time, never creates an installment twice.
- **AC-8** A plan can be started from the plan of another year or another establishment that the user manages. Levels are matched by the national catalog, services by type and name. What does not match is listed. The copy is a draft.
- **AC-9** The plan of a school year that has ended is read-only (`409 academicYear.closed`).

### Changing a price during the year
- **AC-10** Given an active plan, when a price or a discount rule is changed, then the user chooses the month from which it applies (next month by default) and sees the number of students and the difference in TND before confirming. Earlier periods do not change. The old price and its dates stay visible.
- **AC-11** A new fee can be added to an active plan in the same way. A fee can be stopped from a month. It is never deleted once it has installments.

### Fees of a student
- **AC-12** Given an active plan, when a student is enrolled (registration, enrollment, adding students to a class), then their tuition, registration and other fees are created in the same transaction. The class is not needed, only the level. The period that contains the enrollment date is charged in full.
- **AC-13** Students already enrolled when the plan is activated are charged from the billing start month, because the enrollment date may only be the day the file was typed. The preview lists those enrolled after that month, and the user can choose their enrollment month instead, for one or for all.
- **AC-14** OWNER and DIRECTOR can change the first month charged for one student, not before the billing start month.
- **AC-15** Given a student enrolled at a level without tuition price while the plan is active, then the enrollment is accepted and the student is shown as "Tarif manquant". When the price is added, their fees are created.
- **AC-16** The student's page shows their installments: fee, period, due date, list price, discount and its reason, amount to pay, and the total for the year. The family page shows the same total per child and for the family.
- **AC-17** Until F-105 exists, no screen says "impayé", "solde" or "en retard": MySchool does not know the payments yet.

### Subscriptions
- **AC-18** A student with an enrollment in the year can be subscribed to an active service of the same establishment, from a month and, if known, to a month. Whole periods are charged. Without an end, it runs to the end of the year.
- **AC-19** A student has at most one subscription to the same service for the same period (`409 subscription.overlap`).
- **AC-20** While the plan is a draft, a subscription is accepted and charged at activation. With an active plan, a service without a price for that level is refused (`409 service.notPriced`).
- **AC-21** A subscription is ended from a month: later periods are cancelled. One created by mistake can be cancelled if nothing was paid.
- **AC-22** A service has a page with its subscribers (name, class, months). Up to 100 students are added at once, all or none.
- **AC-23** A service with current or future subscribers cannot be deactivated (`409 service.hasSubscribers`, with their number). A service with a price or any subscription cannot be deleted (`409 service.inUse`, F-101 AC-8).

### Discounts
- **AC-24** The plan holds the **sibling discount**: a rate or an amount for the 2nd, 3rd, and 4th child and more, and the fees it applies to (tuition by default). Empty means no discount.
- **AC-25** The rank of a child is 1 + the number of brothers and sisters who already have fees running in the organization, in any establishment. Students who get their fees at the same moment are ordered by the date of their file, then by matricule. Each child gets the rate of **their own** establishment's plan.
- **AC-26** The rank is fixed when the fees are created. A new brother or sister never changes the amounts of the first ones.
- **AC-27** The plan holds the **staff discount**: one rate or amount, and the fees it applies to. It applies to the children of a family marked "Enfant du personnel" by OWNER or DIRECTOR, from a chosen month. It is a mark on the family, not a link to a staff account.
- **AC-27a** (2026-12-29, IMP-009) Each discount has its own window. Saving one sends the other as it is in the chosen month. Both are one set per start month: a set planned later is replaced for both, and the window says so.
- **AC-28** An **individual discount** is given to one student, on one fee, as a rate or an amount, from a month to a month, with a required reason. Several children of a family can get it in one action.
- **AC-29** One discount at most applies to a fee. An individual discount replaces the others. Otherwise the better one for the family is used (sibling or staff). An amount to pay is never below 0.000.
- **AC-30** When the reason of a discount is gone (the brother left, the student moved to another family, the staff mark was removed), then the discount **stays** and the student appears in "Remises à vérifier". OWNER or DIRECTOR keeps it or ends it from a month.

### Change of class, level, establishment, family
- **AC-31** A change of class inside the same level changes nothing.
- **AC-32** Given a change of level, then the new prices apply to the periods that **start on or after** the effective date. The dialog shows the old and new amounts before confirming. A subscription continues at the price of the new level; if the service has no price there, the change is accepted and the subscription is shown as "Tarif manquant".
- **AC-33** After a change of level, fees charged once are not changed. The dialog lists the ones that differ; OWNER or DIRECTOR ticks those to add or correct.
- **AC-34** Given a level typed by mistake, then OWNER or DIRECTOR can apply the new prices from an earlier period (business rule 4).
- **AC-35** Given an OWNER moves a student to another establishment (F-103 AC-12), then the current period stays due in the old one, later periods and subscriptions end there, and fees in the new one start with the next period. The registration fee of the new establishment is charged only if the OWNER ticks it. What is due to the old establishment stays visible to it.
- **AC-36** Given a student moves to another family (F-102 AC-12), then their installments go with them and their discounts are to be verified (AC-30), in both families.

### Archive, restore, cancel
- **AC-37** Given a student is archived with a date, then the period that contains this date and the earlier ones stay due, later ones are cancelled, and subscriptions end. Fees and subscriptions of a later school year are removed with its enrollment (F-103 AC-10). The dialog shows what stays due and what is cancelled. Archiving is never blocked by money owed.
- **AC-38** Given an archived student is restored in the same year, then their fees start again with the period of the restore date, with the same discount. A period still due from before is not charged twice. Subscriptions are not restored; the page reminds the user of them.
- **AC-39** Given an enrollment made by mistake is cancelled (F-103 AC-9) or an import is undone (F-109 AC-12), then the fees created automatically are removed with it. It is refused (`409 enrollment.inUse`) when a payment, a subscription, an individual discount or a corrected installment exists. If a period is already due, only OWNER and DIRECTOR can do it.
- **AC-40** OWNER and DIRECTOR can correct one installment: a new amount (0.000 included) and a required reason. The first amount stays visible.

### Access, isolation, audit
- **AC-41** Rights follow the table in "Roles". Users act only in their establishments; another establishment answers `404` or `403` as in ADR-0014.
- **AC-42** On a family with children in several establishments, a user limited to one sees the amounts of their own students only. The others show name and establishment (F-102 AC-28), and the total says "pour votre établissement".
- **AC-43** Tenant isolation: every new table is tenant-owned with RLS. Another organization can read or change nothing by id, filter, copy or bulk action. The sibling rank counts only the same organization.
- **AC-44** Activation, price and discount changes, subscriptions, corrections and the staff mark write an audit event in the same transaction. Those about one student appear in their Historique. No name, amount or free text in logs or audit rows; amounts and reasons stay in the finance tables, with who and when.
- **AC-45** Every screen works in French and Arabic (RTL) and on a phone. Amounts show 3 decimals and stay readable left to right in Arabic.
- **AC-46** Activating a plan for 1,500 students takes less than 30 seconds.

## Roles
| Action | OWNER | DIRECTOR | SECRETARY | ACCOUNTANT |
|---|---|---|---|---|
| Fee plan and discount rules: change, activate | ✔ | own establishments | — | — |
| Fee plan: read | ✔ | ✔ | ✔ | ✔ |
| Subscriptions: add, end, cancel | ✔ | ✔ | ✔ | — |
| Staff mark, individual discount, correction, "Remises à vérifier" | ✔ | ✔ | — | — |
| Fees of a student or family: read | ✔ | ✔ | ✔ | ✔ |

SECRETARY and ACCOUNTANT often receive the money, so they cannot lower what is due.

## Business rules
1. **Money:** `BigDecimal`, TND, scale 3. A discount is computed per installment and rounded to the millime (`HALF_UP`).
2. **Whole periods.** A period that has begun is charged in full, on arrival and on departure. A date between two terms (holidays) counts for the next term on arrival and for the previous one on departure.
3. **Due date.** The date in the plan, or the day the installment is created if that is later. "Already due" means the due date has come.
4. **Only OWNER and DIRECTOR lower or cancel an installment already due.** When a SECRETARY archives a student with a past date, changes a level with a past date to a cheaper one, or ends a subscription in the past, the installments already due stay and appear in "À vérifier".
5. **A paid installment never changes by itself**, even partly paid or paid in advance. F-105 says how a difference is given back or kept as credit.
6. **Price per level, not per class.** Two prices for one service (near and far bus lines) are two services.
7. **The debt is the family's** (ADR-0005), the detail is per student.
8. **After the year has ended,** prices, subscriptions and discounts are closed. AC-40 stays possible on what is still owed.
9. **Reasons** are at most 200 characters, with the hint "Pas d'informations médicales ni privées".

### To check with a professional before the first sale
MySchool states none of these as facts.
- **[VERIFY with an accountant]** VAT: do tuition, canteen, transport and the other services carry it? Until then the price is **the full amount the family pays**, with no tax line.
- **[VERIFY with an accountant]** Fiscal stamp and legal texts on receipts or invoices (F-105), and whether an échéance needs a legal invoice.
- **[VERIFY with counsel]** Rules on private-school prices: publication, approval, changes during the year.
- **[VERIFY with counsel]** Whether the registration fee must be paid back when a family withdraws, and whether a month that has begun can be charged in full.

## Data
All tenant-owned, RLS `ENABLE` + `FORCE`, `version`, audit columns, composite tenant keys, module `finance`. Money is `NUMERIC(12,3)`. The architect designs types and indexes.

| Entity | Fields | PII |
|---|---|---|
| `FeePlan` | establishment, school year, status (`DRAFT`, `ACTIVE`), billing start month | no |
| `Fee` | plan, kind, service (optional), name FR/AR, rhythm, months billed, due dates | no |
| `FeePrice` | fee, offered level, amount, from period | no |
| `DiscountRule` | plan, type (`SIBLING`, `STAFF`), rank, rate or amount, fees concerned | no |
| Staff mark | family, from month, to month | family of an employee |
| `StudentDiscount` | student, fee, type, rank, rate or amount, from, to, reason | link to a minor; free text |
| `Subscription` | student, establishment, year, service, from month, to month | link to a minor |
| `Installment` | student, establishment, year, fee, period, due date, list price, discount, amount to pay, status, correction | link to a minor |

Bilingual: fee names (FR required, AR with a warning when missing), as for services.

**For the architect:**
- **Existing cancel and undo check.** `ReferenceProbe` refuses to remove an enrollment as soon as another table points to it. With automatic fees that would block every cancel and every import undo, so AC-39 needs an explicit rule.
- **Module direction.** `finance` will depend on `student` and `academic`, never the reverse. Enrollment, level change, archive, restore, move, cancel and undo must update the fees **in the same transaction**, so `student` needs an SPI that `finance` implements, like `ClassStudents`.
- **Establishment.** An installment is a fact of its school year (ADR-0014 §1b (g)): it keeps its establishment when the student moves (AC-35), and its read scope is that establishment, not the student's current one.
- **Two brothers saved at the same time** must not get the same rank: lock the family.

## What F-104 gives to the next features
| Feature | Gets from F-104 | Adds itself |
|---|---|---|
| **F-105** payments | Installments with a stable id, amount to pay and due date, by student and by family, in the order of due dates. One question to answer for F-104: "is this installment paid, even partly?" (always "no" until F-105) | Payments, sharing a payment between installments, credit, receipts, balance |
| **F-110** opening balances | The billing start month: MySchool charges nothing before it, so an opening balance never counts a month twice | The amount owed or paid before |
| **F-106** unpaid | Due date, amount, family, establishment and level of each installment | Overdue amounts, reminders, cheques |
| **F-108** rollover | Copy of a plan to a new year (AC-8) | Doing it with the rest of the structure |

## API (needs; the architect designs paths and schemas in `openapi.yaml`)
| Need | Roles |
|---|---|
| Fee plan of a year: read | all four staff roles |
| Fee plan: change fees, prices, discount rules; copy; preview; activate; preview and confirm a price change | OWNER, DIRECTOR |
| Services readable by SECRETARY and ACCOUNTANT (today OWNER and DIRECTOR only) | + SECRETARY, ACCOUNTANT |
| Subscriptions: list by service, add one or several, end, cancel | read: all four; write: OWNER, DIRECTOR, SECRETARY |
| Fees of a student; fees of a family | all four |
| Staff mark, individual discount, correction, list "À vérifier" and its decision | OWNER, DIRECTOR |
| Effect on fees before a level change, an archive or a move | roles of that action |
| Internal: installments for F-105, F-106, F-110 | — |

## UI (needs and states; layouts come after approval)
| Screen | Must show | States |
|---|---|---|
| **Tarifs** (sidebar, for the four roles; decided with the screens) | Table of fees × levels, rhythm, months, due dates; discounts; activate | no price yet, draft, active, price missing, closed year, read-only |
| **Activation** and **price change** | Preview (AC-6, AC-10), students enrolled late (AC-13) | incomplete, in progress, done |
| **Student page → tab "Frais"** | Installments, discounts, subscriptions, actions by role | plan not active, "Tarif manquant", archived |
| **Family page** | Total per child and for the family, staff mark | children in another establishment |
| **Services** (sidebar: Cantine, Transport…) | Subscribers, add several | no subscriber, no price |
| **À vérifier** (home card and list) | Discounts and past amounts to decide | nothing to verify |
| **Existing dialogs:** Changer de classe, Archiver, Changer d'établissement, Annuler l'inscription | The effect on the fees | no effect |
| **Registration** | The price of the chosen level, for information | plan not active |

The setup wizard does not get a new step. Its last page links to "Tarifs", and "Les tarifs viendront plus tard" is replaced.

## Design (Gate 2, approved 2026-12-23)

Decision record: [ADR-0017](../adr/0017-stored-installments-and-enrollment-hook.md). Contract: `docs/api/openapi.yaml`, tags `fee-plans`, `subscriptions`, `student-fees`, `fee-reviews`.

### Periods
Every fee has a list of **periods** with a start, an end and a due date: the months billed, the terms, or one period for "once".

| Question | Rule |
|---|---|
| First month of the year | Starts on the first day of the school year (15/09), not on 01/09 |
| Arrival on day D | Every period that ends on or after D |
| Departure on day D | Every period that starts on or before D stays due |
| New level on day D | Every period that starts on or after D |
| Level replaced on the day of arrival | The new level counts from the first period. "Arrival" is the day of the enrollment, not the first day billed |
| Enrolled in a new school some time after a move | Every period that ends on or after the enrollment and did not begin before the student left the old school. No registration fee |
| Price or discount that starts later | Counts from its month only: a student who arrives before does not get it earlier |
| Fee "once" without a date, added from month M | Owed by everyone, due on the 1st of M or on arrival if that is later |
| Billing start month | A period counts when its middle day is in this month or later. A term that starts on 28/12 is charged by a school that starts in January |
| Fee "once" with a date | Starts and is due on that date: a departure before it cancels it |
| Fee "once" without a date | Due on arrival. When billing starts after the first month of the year, it is **not** created for students already enrolled at activation: it belongs to the opening balance. The preview says so |

Periods are copied when the fee is saved. If the dates of the terms change later, a draft takes the new dates at its next save; an active plan keeps its own.

### Tables (three migrations, module `finance`)
All with `tenant_id`, RLS `ENABLE` + `FORCE`, audit columns, `version`, composite tenant keys. Money is `NUMERIC(12,3)` with `CHECK (>= 0)`. Months are stored as their first day.

**1. The plan**

| Table | Main columns | Rules in the database |
|---|---|---|
| `fee_plan` | establishment, school year, `status`, `billing_start_month`, `due_day`, `activated_at`, `activated_by` | one per establishment and year; `due_day` 1 to 28 |
| `fee` | plan, school year, `kind`, `school_service_id?`, names, `rhythm`, `sibling_discount`, `staff_discount`, `stopped_from?`, `sort_order` | service only when `kind = SERVICE`; one fee per service and plan |
| `fee_period` | fee, `period_key` (`2026-09`, `T1`, `ONCE`), start, end, `due_date?` | one row per fee and key |
| `fee_price` | fee, offered level, `amount`, `from_month` | one price per fee, level and month; the level is of the same year |
| `discount_rule` | plan, `type`, `child_rank?` (2, 3, 4 = 4 and more), `rate?` or `amount?`, `from_month`, `fee_ids` (the fees it lowers from that month) | a rate (0 to 100) or an amount, never both |

A new price or rule is a new row with its first month, so the old one stays visible (AC-10).

**2. The students**

| Table | Main columns | Rules in the database |
|---|---|---|
| `student_fee_file` | student, establishment, school year, plan, `first_month`, `sibling_rank`, `ended_on?` | one per student, establishment and year |
| `subscription` | student, establishment, school year, service, `from_month`, `to_month?` | end not before start |
| `staff_family` | family, `from_month`, `to_month?` | one open mark per family |
| `student_discount` | fee file, `type`, fee (individual only), `rate?` or `amount?`, `from_month`, `to_month?`, `reason?` | reason required for `INDIVIDUAL` |
| `installment` | student, establishment, school year, fee, level, `period_key`, start, end, `due_date`, `list_amount`, `discount_type?`, `discount_rate?`, `discount_amount`, `amount`, `status`, `cancel_reason?` | one per student, fee and period; `discount_amount <= list_amount` |
| `installment_correction` | installment, old amount, new amount, `reason` | insert only |
| `fee_review` | student, establishment, `type`, discount or first period, `status`, decision, who, when | one open item per student, type and object |

- `installment.level` is the level that was priced. A price change finds its installments with it.
- In an active plan, a level that has a price keeps one: `0.000` makes it free, and stopping a fee stops it for every level (AC-11). Removing one price answers `fee.priceMissing`.
- A cancelled installment stays as a row and comes back if the student does (AC-38). It is deleted only when the enrollment itself is removed (AC-39).
- Indexes for the next features: `(tenant, establishment, year, status, due_date)` and `(tenant, student, year)`.

### Modules
- `finance` gets two dependencies: `academic` and `student`. No cycle: `student` never depends on `finance`.
- **New SPI in `student`:** `EnrollmentLifecycle`, called inside the transaction:

| Call | From | What `finance` does |
|---|---|---|
| `enrolled` (a list) | registration, enroll, add to class, import, move | creates the fees, if the plan is active |
| `placementChanged` | change of class or level | new level on the later periods |
| `ended` | archive, move | cancels the later periods, ends subscriptions, checks the brothers' discounts |
| `reopened` | restore, enrolled again in the same year | brings fees back from that period |
| `beforeRemoved` (a list) | cancel, import undo | refuses, or deletes the automatic fees |
| `beforeRemoved`, `leaving` | later years at archive or move | deletes the fees and the subscriptions; only a payment refuses (AC-37) |
| `familyChanged` | move to another family | adds to "À vérifier" |

- `StudentApi` gets: active enrollments of a year with their level, several students by id, the running enrollments of a family.
- `AcademicStructureApi` gets the terms of a year.
- New SPI in `finance`, implemented in F-105: `InstallmentPayments.paid(ids)`. Until then, it answers "none".
- Deleting a service (AC-23) also removes its fee when that fee has no price; with a price it answers `409 service.inUse`.
- `409 service.hasSubscribers` is checked in `finance`, where services already live.

### How amounts change
One class calculates an amount (price, discounts, rounding) and is tested alone. One class writes installments and applies the same four filters to **every** change:
1. only the periods asked for;
2. not paid;
3. **not corrected by hand:** a corrected installment keeps its amount after a price or level change. The preview gives their number;
4. already due: only for OWNER and DIRECTOR. Otherwise it stays, and an item is added to "À vérifier".

Months when a student was away are never charged by a later price change (AC-38).

A departure cancels corrected installments of later periods too: the student is gone.

### Preview, then confirm
The previews use the same code as the change. For a student: the same calculation, in a read-only transaction. For a change of the plan: the change itself, measured on every student and then undone, so it locks the plan for a moment. Nothing is stored. If something changed in between, the confirm answers `409 resource.conflict` and the screen asks for a new preview.

### Discounts
- **Rank:** counted under one lock per organization, so two brothers saved at the same time never get the same rank.
- **"À vérifier" for brothers:** a child of rank *n* is listed when fewer than *n* − 1 brothers or sisters still have running fees. If the first of three leaves, the second keeps a valid discount and only the third is listed.
- **Staff mark by a DIRECTOR:** the discount starts for the children of their own establishments. For a child in another one, that establishment gets an item in "À vérifier".

- **What a decision does:** `KEEP` changes nothing and can be reopened. `END` ends the discount from a month, or cancels the amounts already due; after a change of level it gives them the price of the new level. `APPLY` is for a staff mark set from another school: the discount starts from a month (added while building part C, the other decisions could not give a discount).
- **Out of the list by itself:** the brother is back, the family is marked again, the amount was cancelled another way, or the student is back in the period.
- A discount that lowers nothing (no rule in the plan) is never listed.
- **A change of level charges nobody new either**, except where the old level had no price, or for a fee charged once that is ticked.
- **A new price or rule charges nobody new**, except where the fee had no price before. A student who moved from another school keeps paying no registration fee.

### Concurrency
Lock order: levels, classes, matricule numbering, students (as today), then the plan, then the rank lock, then the fee file. Activation locks the plan alone; an enrollment takes a shared lock on it. A student enrolled during an activation is therefore charged exactly once. The unique key of `installment` is the last guard.

### Who may do what
As in "Roles", with `@establishmentAccess.can(...)`. Fees are read in the establishment where they were charged, so a former school still sees what is due to it (AC-35): name, matricule and amounts, not the student's file.

### Audit
`feePlan.created|updated|activated`, `fee.created|updated|stopped|deleted`, `discountRule.updated`, `subscription.created|ended|cancelled`, `studentDiscount.created|ended`, `staffFamily.marked|unmarked`, `installment.corrected`, `studentFees.firstMonthChanged`, `feeReview.decided`. Student events have the student as context, so they appear in the Historique. Fees created by an enrollment write no event of their own: the enrollment event is there.

### Build in five parts, one branch
**All five parts are built.** What differs from the mockup is listed in the [design README](../design/F-104-services-fee-plans/README.md).

A. Plan: tables, prices, rules, copy, draft. B. Student fees: calculation, activation, SPI, the existing student actions. C. Subscriptions, individual and staff discounts, corrections, "À vérifier". D. Screens "Tarifs" and activation. E. The other screens. Each part is tested before the next.

### Tests
Every AC has a test. Beyond them: the example of this spec to the millime; the period rules as a table of cases; tenant isolation and a DIRECTOR of another establishment on each operation; an enrollment during an activation; two brothers at the same time; every existing F-103 and F-109 test unchanged; 1,500 students activated in less than 30 seconds.

### Changes to what exists
- **API, additions only:** `listSchoolServices` opens to SECRETARY and ACCOUNTANT; `PlacementChangeRequest` gets `feesFromMonth` and `onceFeeIds`; `StudentEstablishmentChangeRequest` gets `chargeRegistrationFee`.
- **Behaviour:** a service with subscribers is no longer deactivated.
- **Existing rows:** none changes. Schools have no plan until they create one.

## Out of scope
- Payments, receipts, balance, credit, refunds (F-105); amounts from before MySchool (F-110); overdue lists, reminders and cheques (F-106).
- Legal invoices, VAT and fiscal stamp lines (see "To check").
- Late penalties, discount for paying the year at once, a payment calendar per family.
- Bus lines and stops, canteen menus, presence at the canteen, stock and books.
- A price list or quote as PDF; import of prices or discounts from Excel.
- Linking a guardian to a staff account (F-301); salary deductions.

## Impact on other specs
- **F-103 AC-9:** automatic fees do not block the cancel of an enrollment (AC-39).
- **F-109 AC-12:** the same for the undo of an import.
- **F-101 AC-8:** a service with subscribers is not deactivated (AC-23).
- **F-102 AC-23:** a student with fees cannot be deleted; the enrollment is cancelled first.

## Decisions (Gate 1, 2026-12-23)
The product owner approved the spec and every recommendation below.

1. **How is tuition priced?** **Recommend:** the school sets one rhythm per fee (month, term or once). A family may still pay several months ahead (F-105). *Alternative:* each family chooses month, term or year, each with its own price (more work for you to fill in, more cases).
2. **A month that has begun.** **Recommend:** charged in full on arrival and on departure; OWNER or DIRECTOR can correct one amount. *Alternative:* count by days or by half month.
3. **Which child gets the sibling discount?** **Recommend:** the ones who come after the first registered. It is stable, and many files have no birth date. *Alternatives:* the youngest, or the child with the lowest tuition; then a new child can change the price of the others.
4. **The brother leaves during the year.** **Recommend:** the discount stays until OWNER or DIRECTOR decides. *Alternative:* it stops by itself the next month.
5. **Sibling and staff discount together.** **Recommend:** only the better one. *Alternative:* add them.
6. **Special price for one family.** **Recommend:** include it now, with a reason. Without it, the amounts of these families are wrong from the first day. *Alternative:* only sibling and staff discounts in the first version.
7. **Who sets prices and discounts?** **Recommend:** OWNER and DIRECTOR. *Alternative:* OWNER only, stricter, but the owner must do every correction.
8. **Registration fee for new and returning students.** **Recommend:** one price; a different case is corrected by hand. *Alternative:* two prices, but in its first year MySchool cannot know who is returning, so someone must mark each student.
9. **Student who moves to another school of the group.** **Recommend:** no second registration fee unless the OWNER ticks it. *Alternative:* always charge it.
10. **Discount on which fees?** **Recommend:** tuition by default, and the school can tick others. *Alternative:* tuition only, always.

Two facts to ask a real school: do they bill September in full, and do they use prices per term?
