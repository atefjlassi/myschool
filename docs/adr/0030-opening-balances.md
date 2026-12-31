# ADR-0030: An opening balance is an installment or a payment that says where it comes from

**Status:** accepted · 2026-12-31 (approved by the user) · F-110 (Gate 2); builds on ADR-0016 (Excel), ADR-0017 (stored installments), ADR-0019 (payments, receipts), ADR-0027 (sums are read); amends ADR-0017 point 1 and ADR-0019 point 5; detail in `docs/features/F-110-opening-balances.md`, section "Design"

## Context
- A school starts in the middle of a year. A student may owe money from before the first month billed, or may have paid months that are still to come.
- Balance, sharing, late lists, payment table, totals, credit and refund all read two things: installments and the live lines of payments.
- Today every installment has a fee of the plan, and every payment has a receipt number and is in the cash desk of its day. An opening balance has neither.
- F-105 planned a second target for a payment line, and money paid before as credit only.

## Decision
1. **A debt from before is one row of `installment`** with `origin = 'OPENING'`, without a fee and without a level. Payments, late lists and totals see it with no second path.
2. **The planner never sees it.** What reads installments to calculate prices asks for `origin = 'PLAN'`. A price, a level or a departure cannot change it.
3. **Money paid ahead is one row of `payment`** with `origin = 'OPENING'`: one means in cash, no receipt. Its lines pay the months at once, so the credit is only what is left over.
4. **An opening payment is not a payment of the school's day.** The list "Paiements", the cash desk, the cancellations and the check for duplicates leave it out, and it cannot be opened or cancelled by the operations of F-105. The database checks that it has no receipt, and that every other payment has one.
5. **One small table says what the balance of a student is now** (`opening_balance`), and one insert-only table keeps every change. The amount is not copied in the first one: it is read from the installment or the payment.
6. **A change of money paid ahead cancels the old row and writes a new one**, in one transaction: a payment is still never edited (F-105 AC-37).
7. **One operation saves both ways of entering** (typed, Excel). The Excel file is read and calculated without storing anything (ADR-0016).
8. **The backend writes the Excel file** with `fastexcel`, the sister library of the reader. It is in the project for tests today and moves to the application.

## Alternatives rejected
- **A second target for payment lines** (`opening_debt`): every sum, trigger, lock and list of F-105 and F-106 would need a second branch.
- **A hidden fee "Solde d'ouverture" in the plan:** no new column, but it would show up in prices, copies of plans, price changes and rights to correct, and each would need an exception.
- **Money paid ahead as credit only:** the months would look unpaid until someone uses the credit, and the one-click payment would stop for these families.
- **A normal payment with a past date:** it takes a receipt number and enters today's cash desk.
- **Keeping the months of the file:** the user chose one balance per student.
- **Writing the file in the frontend,** like the model of F-109: that one is a fixed file. This one has names, prices and a changing number of months, and the code that writes the columns must be the code that reads them.

## Consequences
+ Balance, sharing, late lists, payment table, refund and totals work with small changes.
+ The history of a balance is complete, and no amount exists twice.
− `installment.fee_id` and `offered_level_id` can be empty, for this origin only. A check in the database keeps them required for the others.
− Every new query on `payment` or `installment` must choose an origin. A test lists the queries that read them and fails for a new one without a choice.
− The means says "cash" although nobody knows how it was paid. No screen shows it.
− One more library in the application: `fastexcel` (Apache 2.0), same version as the reader.
