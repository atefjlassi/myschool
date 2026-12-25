# ADR-0019 — Payments: amounts are assigned by means, receipts are frozen, numbers have no gap

**Status:** accepted · 2026-12-23 · F-105 (Gate 2); builds on ADR-0005 (family pays, numbering), ADR-0010 (audit), ADR-0014 (scope, composite keys), ADR-0017 (stored installments); amends ADR-0017 points 2 and 4; detail in `docs/features/F-105-payments-receipts.md`, section "Design"

## Context
- One payment has several means (cash, cheques, traites). A cheque can be rejected alone, months later.
- The balance, the credit, the refund and F-106 all ask the same question: which money is on which installment, now?
- A receipt is a paper the family keeps. The names, prices and rows behind it change or go away.
- ADR-0005 asks for numbers without gap, per establishment and school year.

## Decision
1. **An allocation links one means to one installment**, not the payment to the installment. The amount of a line never changes. To take money away, the line is **released** (who, when, why); for a part, it is released and a new line holds the rest.
2. **"Live" is one test: `released_at IS NULL`.** A rejection, a return or a cancellation releases the lines. "Paid" or "covered" comes from the status of the means.
3. **Nothing calculated is stored.** Credit = means − live lines − refunds. No balance column.
4. **The database guards the sums** with triggers at commit: an installment never holds more than its amount, a means never gives more than it has, and a dead means gives nothing.
5. **A receipt is a frozen copy** (JSON, both languages) in the payment's transaction. The PDF is made from it at each print and is not stored. An Arabic or French name added later is written beside the copy, once, and never replaces a name.
6. **The number comes from a counter row**, locked last and until the commit. A rollback gives the number back.
7. **One pure class decides which money moves**, and serves the action and its preview, like `InstallmentPlanner`.
8. **ADR-0017 changes:** OWNER and DIRECTOR can release a paid installment. An enrollment of a later year is removed even if one of its installments is paid; that installment stays.

## Alternatives rejected
- **Allocation from the payment:** a rejected cheque could not say which months are due again.
- **Lines that stay live under a rejected cheque:** every sum would join the status of the means, and the triggers too.
- **A stored balance or credit:** a second amount to keep in step.
- **A database sequence:** it leaves a gap at each rollback.
- **The PDF stored as a file:** no file storage yet, two languages, and "Duplicata", "Annulé" and "Rejeté" change on it.
- **Double-entry accounting:** more than a school asks; an export can be built from these tables.

## Consequences
+ Balance, credit, cheque calendar (F-106) and opening balances (F-110) read the same lines.
+ Every amount has its history: nothing is edited, nothing is deleted.
− Two payments in the same establishment and year wait for each other during the last writes (milliseconds).
− `payment_allocation` is written and read with plain SQL (`AllocationStore`), which filters `tenant_id` itself: one more exception in `RlsCoverageIT`, after `installment`.
− A line can outlive its installment (AC-34), so it copies the name of the fee, the period and the due date.
− The frozen copy holds names of minors and of the payer. How long to keep it is a question for counsel.
