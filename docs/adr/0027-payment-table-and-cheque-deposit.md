# ADR-0027: A click in the payment table is a real payment, and a deposit is a date

**Status:** accepted · 2026-12-29 · F-106 (Gate 2); builds on ADR-0019 (allocations, receipts), ADR-0014 (scope), ADR-0010 (audit); detail in `docs/features/F-106-unpaid-cheques.md`, section "Design" · called ADR-0026 until the merge of the redrawn pages; the comment of the migration `V202612291200` still has this old number

## Context
- The office wants to mark a month as paid in one click, in a table of students and months, and to set it back.
- A payment is never edited or deleted, has a receipt number without gap, and is cancelled by OWNER or DIRECTOR only (ADR-0019, F-105).
- F-105 warns when a family pays the same amount twice on the same day. Two clicks on two months do exactly that.
- Nobody knows whether a cheque is still in the drawer or already at the bank.
- The lists of a whole school need sums that today are made for one family at a time.

## Decision
1. **No "paid" flag.** A click records a cash payment with its receipt, through the same service, locks and rules as F-105. The answer to "is it paid?" stays in one place.
2. **A click has its own operation.** It names the student, the month and the amount the user saw. The server finds the installments and the payer, and refuses if the amount changed. It skips one check of F-105 only: "same amount, same day". The key of the request stops the double click.
3. **Undo is a cancellation with its own right.** The payment remembers that it comes from a click (`payment.one_click`). The person who clicked can cancel it for 10 minutes, whatever their role, while its receipt has not been opened. `cancelPayment` does not change.
4. **A deposit is a date on the cheque, not a status.** The status stays `RECEIVED`, so no balance, trigger or label of F-105 changes. Each mark and each removal is one row in an insert-only table.
5. **Sums are read, never stored** (ADR-0019 point 3). PostgreSQL adds up per student. Families, filters, order and pages are done in the service, on one row per student who owes something.
6. **School totals are separate operations for OWNER.** The operations of the other roles have no field for them.

## Alternatives rejected
- **A flag "paid" on the installment:** a second truth beside the payments; no receipt, nothing in the cash desk.
- **`recordPayment` for a click:** the table would carry every installment and its version, about 4,000 for a level, and most clicks would meet the duplicate warning.
- **Letting every role cancel for 10 minutes:** it would open all payments, cheques included, for a need that is only the wrong click.
- **A new status `DEPOSITED`:** every sum, label and trigger that tests `RECEIVED` would change, for no change of money.
- **A materialized view or a stored late amount:** late changes every midnight without any write.
- **A SQL join between `finance` and `student`:** it breaks the module border (ADR-0001). The number of rows is small enough without it.

## Consequences
+ Balance, receipts, cash desk and history stay right without new code.
+ A wrong click is repaired without calling the director, and the OWNER still sees it.
− Wrong clicks use receipt numbers: the book has more "Annulé" lines.
− Two receipts for two clicks. One receipt for several months needs the window.
− The late list reads all the students who owe something at each page. Measured target: 2 seconds for 1,500 students; beyond about 10,000 students, this needs another design.
