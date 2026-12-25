# F-105 — Payments and family receipts

- **Release:** R1
- **Status:** done, merged 2026-12-25 ([#31](https://github.com/atefjlassi/myschool/pull/31)) · approved (Gate 1, 2026-12-23), with every recommendation · screens approved (Gate 1b, 2026-12-23) in [`docs/design/F-105-payments-receipts/`](../design/F-105-payments-receipts/README.md) · design approved (Gate 2, 2026-12-23)
- **Modules:** `finance` (payments, cheques, credit, receipts, cash desk); `student` (names of the payer and the children)
- **Roles:** OWNER, DIRECTOR, ACCOUNTANT, SECRETARY (record a payment); OWNER, DIRECTOR (cancel, refund); TEACHER, PARENT, STUDENT none in R1
- **Depends on:** F-101 (establishment, school year), F-102 (families, guardians), F-104 (installments)
- **Feeds:** F-106 (unpaid, cheque calendar), F-110 (opening balances), F-301 (parent portal)

## Why
F-104 says what each family must pay. It does not know what was paid. Today the school writes a receipt by hand, keeps the cheques in a drawer and updates an Excel file later, so nobody is sure what a family still owes. With F-105 the secretary records the money in front of the parent, prints a clean receipt, and the balance is right at once. The owner sees who received what, and nobody can make a payment disappear.

## User stories
- As a **secretary**, I record what a parent gives me for all the children in one go, and I print one receipt.
- As a **secretary**, I tell a parent what is paid, what is covered by a cheque and what is left.
- As an **accountant**, I mark a cheque as cleared or rejected, so that the balance is true.
- As an **owner**, I see every payment, cancellation and refund, with who did it and why.
- As an **owner**, I see at the end of the day how much each person received.
- As a **director**, I decide what to do with money already paid when a student leaves.
- As a **parent**, I get a clear receipt in French or in Arabic.

## Terms
| Term (code) | French | Arabic | Meaning |
|---|---|---|---|
| Payment (`Payment`) | Paiement | دفع / خلاص | What one family gives one school in one visit |
| Means (`PaymentMeans`) | Moyen de paiement | وسيلة الدفع | One part of a payment: cash, one cheque, one traite, one transfer |
| Bill of exchange (`BillOfExchange`) | Traite | كمبيالة | A signed promise to pay on a date, collected by the bank |
| Sharing (`Allocation`) | Répartition | توزيع المبلغ | Which part of a means pays which installment |
| Covered | Couvert par chèque / par traite | مغطى بصك / بكمبيالة | Cheque or traite received, money not yet on the account |
| Credit (`Credit`) | Avoir | رصيد دائن | Money of the family not yet used for an installment |
| Refund (`Refund`) | Remboursement | استرجاع مبلغ | Credit given back to the family |
| Balance due | Reste à payer | الباقي للدفع | Amount of the installments, less what is paid and what is covered |
| Receipt (`Receipt`) | Reçu | وصل خلاص | The paper given for one payment |
| Cash desk of the day | Caisse du jour | صندوق اليوم | What was recorded on one day |

Arabic **[VERIFY]** with a native speaker. In this spec, **"cheque" also means traite**, except where the two are named apart. **"Live"** means not cancelled, not rejected and not returned.

## Example
Two children in the same school, with the prices of the F-104 example. Tuition is 280.000 for Child 1 and 252.000 for Child 2. Registration is 150.000 each. Child 2 also has the canteen, 90.000 from October. September and registration are due on 15/09, then the 5th of each month. The year costs 2 950.000 + 3 480.000 = **6 430.000**.

**On 20 September** the parent gives 900.000 in cash, cheque A of 622.000 dated 05/10 and cheque B of 700.000 dated 05/11. Total: **2 222.000**. One payment, one receipt.

| Due | Installments | Amount | Cash | Cheque A | Cheque B | Left |
|---|---|---|---|---|---|---|
| 15/09 | Child 1: registration 150, tuition 280 | 430.000 | 430.000 | | | 0.000 |
| 15/09 | Child 2: registration 150, tuition 252 | 402.000 | 402.000 | | | 0.000 |
| 05/10 | Child 1: tuition | 280.000 | 68.000 | 212.000 | | 0.000 |
| 05/10 | Child 2: tuition 252, canteen 90 | 342.000 | | 342.000 | | 0.000 |
| 05/11 | Child 1: tuition | 280.000 | | 68.000 | 212.000 | 0.000 |
| 05/11 | Child 2: tuition 252, canteen 90 | 342.000 | | | 342.000 | 0.000 |
| 05/12 | Child 1: tuition | 280.000 | | | 146.000 | 134.000 |
| | **Total shared** | | **900.000** | **622.000** | **700.000** | |

The family page says: paid 900.000, covered 1 322.000, left to pay 4 208.000.

**On 8 October** the bank rejects cheque A. Its 622.000 are due again: 554.000 of October, now "En retard", and 68.000 of November. The page says: paid 900.000, covered 700.000, left to pay 4 830.000.

**On 12 October** the parent brings 622.000 in cash. This is a new payment with a new receipt. It covers the same 554.000 and 68.000. The amounts are invented.

## Acceptance criteria

### Record a payment
- **AC-1** Given a family with a student, an installment or a credit in establishment E, when a user of E records a payment, then the payment belongs to this family and is received by E. It pays installments of E only, for one or several children. Installments of another establishment are refused (`400 payment.otherEstablishment`).
- **AC-2** Given a student who left E for another school of the organization, when a user of E opens "Paiements", then they find what is due to E and can record a payment. They see the student's name, matricule and amounts, and the guardians' names. They do not see the student's file, the phones or the family page.
- **AC-3** A payment has 1 to 20 means. Each is cash, a cheque, a traite or a transfer, with an amount above 0.000. The total is calculated. Cash appears once at most.
- **AC-4** A cheque needs a bank, a number and a date. The holder's name is optional, because the holder can be someone else. A traite needs a due date; its number, bank and signer are optional. MySchool stores no bank account number and no photo.
- **AC-5** A transfer is recorded when the school sees it on its account, with its date and reference. It has no status. Cash paid by the parent at the bank or post office counter is recorded in the same way.
- **AC-6** The payer is a guardian of the family, the primary guardian by default. The name is copied into the payment, so a guardian can be changed or removed later.
- **AC-7** Given the user types the means, then MySchool proposes the sharing: oldest due date first, over all children and all school years of E. With the same due date, the order is matricule, then the order of the fees in the plan. The user sees it before saving and can change the amount of each installment.
- **AC-8** A part of an installment can be paid. An installment never gets more than what is left on it (`409 payment.exceedsInstallment`). The amounts shared never exceed the total of the payment (`400 payment.sharingMismatch`).
- **AC-9** Inside a payment, cash and transfers are used first, then cheques in the order of their dates. The user always sees which installments each cheque covers.
- **AC-10** Given money is left after the sharing, then it becomes credit, and the screen says so before saving. A payment can be all credit, for example when the plan is not active yet.
- **AC-11** The payment date is today by default and never in the future. SECRETARY and ACCOUNTANT can go back 7 days. OWNER and DIRECTOR can go back to the first billing start month of the establishment, or to the first day of the current school year if no plan is active. Outside: `400 payment.dateNotAllowed`. Older money is an opening balance (F-110).
- **AC-12** Installments of a school year that has ended can still be paid.
- **AC-13** Given a double click or a request sent again, then one payment and one receipt exist, and both answers give the same payment.
- **AC-14** Given a live cheque with the same bank and number exists in the establishment, or a payment of the same family with the same amount and date, when the user saves, then a warning asks to confirm (`409 payment.possibleDuplicate`). After confirmation it is saved.
- **AC-15** Given two users pay the same installment at the same time, then the second gets `409 resource.conflict` and a new proposal. Nothing is paid twice.

### Balance
- **AC-16** Each installment shows its amount, what is paid, what is covered and what is left, with one label, the first that fits: **Payé** (all of it is paid), **Couvert par chèque**, **Couvert par traite** or **Couvert par chèque et traite** (nothing is left, but a part is not cashed yet), **En retard** (something is left and the due date has passed), **Partiel** (a part is paid or covered), **À venir**. An installment of 0.000 has nothing to pay and no label.
- **AC-17** The student page and the family page show the totals paid, covered and left, and the credit. "Covered" is never added to "paid" without saying it. On the family page, amounts of another establishment follow F-104 AC-42.

### Cheques and traites
- **AC-18** A cheque is **received** when it is recorded. It can become **cleared**, **rejected** or **returned to the family**. Its installments are covered from the first day, so nobody asks for them again.
- **AC-19** Given a received cheque, when OWNER, DIRECTOR or ACCOUNTANT marks it cleared with a date, not in the future, then its installments become paid.
- **AC-20** Given a received cheque, when OWNER, DIRECTOR or ACCOUNTANT marks it rejected with a date and a reason from a short list, then its installments are due again with their first due dates, and the credit it gave is removed. The other means of the payment do not change.
- **AC-21** Given a received cheque that the school gives back (the parent pays in cash instead, or the student left), when OWNER or DIRECTOR marks it returned with a date and a reason, then the effect is the same as in AC-20, but the cheque does not count as rejected.
- **AC-22** Given a wrong status, when OWNER or DIRECTOR puts the cheque back to received, then it covers its installments again. If one was paid another way in the meantime, that part becomes credit. It is refused when a refund used the money of this cheque (`409 cheque.refunded`).
- **AC-23** A rejected or returned cheque is replaced by a new payment, with a new receipt.

### Credit and refund
- **AC-24** Credit belongs to one family in one establishment. It is the part of a live means that pays no installment. It is never negative and stays from one school year to the next.
- **AC-25** Credit is never used silently. When a family has credit and something to pay, the screen says so. A user who can record a payment clicks to use it, with the same proposal as AC-7. No receipt is created, because no new money came in. Money already cashed is used before cheques not cleared.
- **AC-26** OWNER and DIRECTOR can undo a use of credit. The amount becomes credit again.
- **AC-27** Given credit from cash, transfers or cleared cheques, when OWNER or DIRECTOR records a refund with an amount, a method (cash, cheque or transfer), a date and a reason, then the credit goes down. More than this credit is refused (`409 refund.exceedsCredit`). A cheque not cleared is returned (AC-21), not refunded. There is no refund PDF in this version.

### When the fees change (F-104 rule 5)
- **AC-28** For F-104, an installment is "paid" when any live amount is on it: a part, a received cheque or used credit.
- **AC-29** Given a price, a discount or a first month changes, then paid installments keep their amount. The preview gives their number.
- **AC-30** Given a level change, an archive, a move to another establishment or the end of a subscription, then later installments already paid stay, and the dialog lists them. OWNER or DIRECTOR chooses there: **keep**, or **release**. Release cancels the installment, or gives it the new price; what is too much becomes credit, what is missing is due.
- **AC-31** Given a SECRETARY does the action, or nobody chooses, then these installments go to "À vérifier" with the same two choices. The action itself is never blocked, also when an installment of the next school year is already paid.
- **AC-32** After a move, credit stays in the former establishment. It is refunded there and paid again in the new one. There is no transfer between schools.
- **AC-33** Given a correction (F-104 AC-40) below the amount paid, then the difference becomes credit. Above it, the rest is due.
- **AC-34** Cancelling an enrollment or undoing an import is refused while a live amount is on one of its installments (`409 enrollment.inUse`). A cancelled payment does not block it, and its receipt can still be opened.
- **AC-35** Given a student moves to another family, then paid installments stay paid and the new family owes the rest. Payments, receipts and credit stay with the family that paid. If such a payment is cancelled later, the new family owes the amount.
- **AC-36** A family with a payment cannot be deleted (`409 family.inUse`).

### Cancel a payment
- **AC-37** A saved payment is never edited and never deleted. A wrong one is cancelled and recorded again.
- **AC-38** Given OWNER or DIRECTOR cancels a payment with a reason, then its installments are due again, including those paid later with its credit, and its credit is removed. The payment and its receipt number stay visible, with who, when and why.
- **AC-39** A payment is cancelled as a whole. It is refused while a refund used its money (`409 payment.refunded`): the refund is cancelled first, by OWNER or DIRECTOR, with a reason.
- **AC-40** The OWNER finds every cancelled payment and refund with a filter in "Paiements". When the same person recorded and cancelled a payment, the list says so.

### Receipt
- **AC-41** Given a payment is saved, then one receipt is created in the same transaction, or neither is.
- **AC-42** Its number is sequential and without gap, per establishment and per school year (ADR-0005), for example `2026-2027 / 00042`. Two payments saved at the same time get two numbers in a row. The number follows the order of recording, not the payment date.
- **AC-43** The school year of the number is the one that contains the day of recording. Between two years, it is the last one that began. Before the first one, it is the first one.
- **AC-44** The receipt shows: name, address and phone of the establishment; legal name of the organization and its tax ID if known; number; payment date and recording date; payer; total in figures and in words; each means with its bank, number and date; each child with fee, period and amount; the part left as credit; who received the money; room for a signature and a stamp.
- **AC-45** For cheques and traites the receipt says "sous réserve d'encaissement" **[VERIFY with an accountant]**.
- **AC-46** Months in a row for the same child, fee and amount are printed on one line ("Scolarité, septembre à juin"). The PDF is A4 with two copies, one for the family and one for the school. They are identical, except for one small line: "Exemplaire de la famille" or "Exemplaire de l'école". When one copy does not fit on half a page, each copy gets its own page.
- **AC-47** The user chooses French or Arabic at each print. The Arabic PDF is right to left, with Latin digits (ADR-0004).
- **AC-48** The content is frozen when the receipt is created. A later change of name, price or header does not change it. A cancelled enrollment does not change it either.
- **AC-49** The first PDF opened is the original. Every later one says "Duplicata", in either language.
- **AC-50** Given the payment is cancelled, then the PDF says "Annulé", without the reason. Given a cheque is rejected or returned, then its line says so.
- **AC-51** Given the tax ID is missing, then a warning is shown, and the payment and the receipt are still created. The line is not printed.
- **AC-52** Given the Arabic name of the establishment is missing, then the French receipt works and the Arabic one is refused with a link to the setting (`409 receipt.arabicNameMissing`). Given another Arabic name is missing, then the French one is printed. An Arabic name added later can complete an old receipt; it never replaces a name already there.

### Cash desk of the day
- **AC-53** "Caisse du jour" shows, for one day of **recording**, the payments per person and per method, with totals. A payment typed today with yesterday's date is in today's list, with its own date shown.
- **AC-54** Refunds and cancellations are shown apart, on the day they are made. A past day therefore never changes. A payment cancelled later keeps its line there, with a mark.
- **AC-55** For cash, the page gives one net amount: received, less refunded, less cancelled on that day. A cash refund cancelled later comes back into the net amount of the day it is cancelled.
- **AC-56** SECRETARY sees only the payments they recorded. When another person cancels one of them, it is taken off their net cash. Refunds are not shown to them. ACCOUNTANT, DIRECTOR and OWNER see the whole establishment. The page is read-only. The day is the day in Tunisia.

### Access, isolation, audit
- **AC-57** Rights follow the table in "Roles". Users act only in their establishments; another establishment answers `404` or `403` as in ADR-0014.
- **AC-58** Tenant isolation: every new table is tenant-owned with RLS. Another organization can read, pay, print or change nothing by id, filter or number.
- **AC-59** Recording, cancelling, a cheque status, a use of credit and its undo, a refund, and opening a receipt PDF write an audit event in the same transaction. The family is the context, and the student for decisions about one student. No name, amount, cheque number or reason in logs or audit rows.
- **AC-60** Every screen works in French and Arabic (RTL) and on a phone. Amounts show 3 decimals and stay readable left to right in Arabic.
- **AC-61** A payment with 20 means and 120 installments is saved in less than 2 seconds. Its PDF opens in less than 3 seconds.

## Roles
All rights are limited to the user's establishments, except for OWNER.

| Action | OWNER | DIRECTOR | ACCOUNTANT | SECRETARY |
|---|---|---|---|---|
| Record a payment, use credit, print a receipt | ✔ | ✔ | ✔ | ✔ |
| See payments and balances | ✔ | ✔ | ✔ | ✔ |
| Payment date more than 7 days back | ✔ | ✔ | — | — |
| Cheque cleared or rejected | ✔ | ✔ | ✔ | — |
| Cheque returned, or status put back | ✔ | ✔ | — | — |
| Cancel a payment or a refund, refund, undo a use of credit | ✔ | ✔ | — | — |
| Decide on paid installments ("À vérifier") | ✔ | ✔ | — | — |
| Caisse du jour | all | all | all | own payments |

## Business rules
1. **Money:** `BigDecimal`, TND, scale 3.
2. **Always true:** each live means = what it pays + its credit + what was refunded from it. Each installment = paid + covered + left.
3. **Who receives money does not remove it.** SECRETARY and ACCOUNTANT cannot cancel, refund or return a cheque. A DIRECTOR can do both, so the OWNER sees it (AC-40).
4. **Rejection reasons:** not enough money, account closed, payment stopped, wrong form or signature, amount above the limit of the cheque, other **[VERIFY with the bank]**. No free text.
5. **Reasons** for cancel, return and refund: at most 200 characters, with the hint "Pas d'informations médicales ni privées".
6. **No reminder and no overdue list** in F-105. "En retard" is a label on a row; the list is F-106.
7. **Paid does not mean owed forever.** MySchool does not say whether money must be given back **[VERIFY with counsel]**. The school decides and MySchool keeps the trace.

### To check with a professional before the first sale
MySchool states none of these as facts.

**Post-dated cheques: the most important point.** The press reports that law no. 41-2024 changed the cheque on 2 February 2025. As reported:
- paying in parts with post-dated cheques is banned, and was already illegal before; this is the comment of a banking expert, without the article of the law ([La Presse, January 2025](https://www.lapresse.tn/2025/01/22/cheques-antidates-interdits-comment-la-loi-n-41-2024-redessine-le-paysage-financier-tunisien/));
- new cheques carry a QR code and a maximum amount set by the bank ([Tunisie Numérique](https://www.tunisienumerique.com/cheques-avec-qr-code-et-nouveaux-plafonds-la-reforme-bancaire-expliquee/));
- the number of cheques fell by about 66 % in the first half of 2025 ([allAfrica, September 2025](https://fr.allafrica.com/stories/202509120411.html)), while traites rose strongly ([allAfrica, September 2025](https://fr.allafrica.com/stories/202509160595.html)); one economist sees the traite as a possible way to pay in parts, but calls its legal frame weak today ([Business News, January 2025](https://businessnews.com.tn/2025/01/14/hadidane-la-traite-un-substitut-possible-au-cheque-mais-sous-certaines-conditions/1351882/));
- after an unpaid cheque, the person who holds it must file a complaint within seven days (same Business News interview).

We read the La Presse and Business News articles, and only search summaries of the others. We did not read the law. We found nothing about what private schools do now.
- **[VERIFY with counsel]** May a school accept or keep a cheque with a later date? What is the risk for the school and for the parent? Is there a time limit to cash a cheque, or to act after a rejection?
- **[VERIFY with counsel and the bank]** Traite: what must be written on it, who may sign, how it is given to the bank, and what happens when it is not paid.
- **[VERIFY with an accountant]** Receipt: required texts, fiscal stamp, VAT, format of the tax ID, a cancelled number, numbering per school year and not per calendar year, and whether a receipt is enough without an invoice.
- **[VERIFY with an accountant]** Is there a limit on cash payments? What paper does a refund need?
- **[VERIFY with counsel]** How long payments and receipts must be kept, and the refund rules when a student leaves.

## Data
All tenant-owned, RLS `ENABLE` + `FORCE`, audit columns, composite tenant keys, module `finance`. Money is `NUMERIC(12,3)`. The architect designs types and indexes.

| Entity | Fields | PII |
|---|---|---|
| `Payment` | establishment, family, payer (guardian, name copied FR/AR), payment date, total, recorded by and when, cancelled by, when, reason, idempotency key | payer's name; free text |
| `PaymentMeans` | payment, method (`CASH`, `CHEQUE`, `BILL_OF_EXCHANGE`, `TRANSFER`), amount, bank, number or reference, date, holder, status (`RECEIVED`, `CLEARED`, `REJECTED`, `RETURNED`), status date, reason | holder's name, cheque number; free text |
| `Allocation` | means, installment, amount, origin (payment or credit), who, when, released when | link to a minor |
| `Refund` | establishment, family, amount per means, method, date, reason, who; cancelled by, when, reason | free text |
| `ReceiptCounter` | establishment, school year, last number | no |
| `Receipt` | payment, establishment, school year, number, frozen content FR/AR, first opened when | names of the payer and of minors |

Credit is calculated from the means (AC-24); it is not a second amount to keep in step.

**For the architect:**
- **`InstallmentPayments`** stays an internal class of `finance`: payments live in the same module, so no public interface is needed (recommendation).
- **Archive and paid next year.** Today `EnrollmentFees.beforeRemoved` refuses an archive or a move when an installment of a later year is paid. AC-31 wants the action accepted: the enrollment goes, the paid installment stays. Installments do not point to the enrollment (ADR-0017), so this looks possible.
- **Cancelled enrollment.** Its installments are deleted (F-104 AC-39) although an old, released `Allocation` may point to them. The receipt has its own copy.
- **Former school (AC-2).** ADR-0014 §1b hides the family from this school. Reading what is due needs its own rule, probably an amendment.
- **Number without gap.** Lock the counter row, not a database sequence. Decide the lock order with the plan and the installments of F-104.
- **First opening of a PDF** writes data ("original", audit), so it is not a pure read.
- **PDF engine** with Arabic shaping and RTL: chosen in F-105 (ADR-0004). Amount in words is needed in French and Arabic, with dinars and millimes.
- **Moved students:** a payment stays with the family that paid, while its installment can belong to a student of another family (AC-35).

## What F-105 gives to the next features
| Feature | Gets from F-105 | Adds itself |
|---|---|---|
| **F-106** unpaid | What is left per installment; cheques and traites with bank, date, status | Overdue list, reminders with phones (also for a former school), calendar, deposit slips, change of a deposit date, replacing cheques in bulk |
| **F-110** opening balances | Sharing by oldest due date, and credit per family and establishment | Amounts owed before MySchool, payable like an installment and first in the order. Amounts paid before, as credit with no receipt number and not in the cash desk |
| **F-301** parent portal | Balance, payments and receipts of a family, per establishment | Access for parents; one family can have several establishments |

## API (needs; the architect designs paths and schemas in `openapi.yaml`)
| Need | Roles |
|---|---|
| Families and former students with something due, by name or matricule | all four |
| What a family owes to one establishment, with its credit; proposal of a sharing | all four |
| Record a payment; use credit | all four |
| Payments: list with filters (date, method, status, person), detail | all four |
| Receipt PDF in FR or AR | all four |
| Cheque: cleared, rejected | OWNER, DIRECTOR, ACCOUNTANT |
| Cheque: returned, put back | OWNER, DIRECTOR |
| Cancel a payment; refund; cancel a refund; undo a use of credit | OWNER, DIRECTOR |
| Caisse du jour | all four (SECRETARY: own) |
| Existing: paid, covered and left in the fees of a student and a family; paid installments in the effect previews; new type and decision in "À vérifier" | as today |

## UI (needs and states; layouts come after approval)
| Screen | Must show | States |
|---|---|---|
| **Paiements** (sidebar, today a placeholder) | Payments of the school, search, filters, "Nouveau paiement" | no payment yet, no result, cancelled, cheque rejected |
| **Nouveau paiement** | Family, credit, means, proposed sharing, credit left, total | nothing to pay, plan not active, amount too high, possible duplicate, changed by someone else, former school |
| **Payment page** | Means and their status, sharing, receipt, history, actions by role | live, cancelled, part rejected, refund made |
| **Receipt PDF** | AC-44 to AC-52 | original, duplicate, cancelled, Arabic not available |
| **Dialogs** | Cleared, rejected, returned, cancel, use credit, refund, with the effect before confirming | refused, with the reason |
| **Caisse du jour** | Totals per person and per method, net cash, refunds, cancellations | empty day, own payments only |
| **Student page → "Frais"** (changes) | Paid, covered, left and label per installment | nothing paid, all paid |
| **Family page** (changes) | Totals, credit, last payments, "Nouveau paiement" | children in another establishment |
| **Dialogs of F-103 and F-104** (change) | Paid installments and the choice keep or release | none paid; SECRETARY has no choice |
| **À vérifier** (changes) | Paid installments to decide | nothing to verify |
| **Price change preview** (changes) | Number of paid installments kept | none |
| **Organization and establishment settings** (change) | Warning: tax ID or Arabic name missing for receipts | complete |

After saving, the first action offered is "Imprimer le reçu". The secretary has the parent in front of them, so the usual case (one amount in cash, proposed sharing accepted) must fit on one screen.

## Design (Gate 2, approved 2026-12-23)

Decision records: [ADR-0018](../adr/0018-pdf-engine-apache-fop.md) (PDF engine), [ADR-0019](../adr/0019-payments-allocations-receipts.md) (payments, receipts, numbers), [ADR-0014 §1b (h)](../adr/0014-establishment-scope-and-composite-tenant-fks.md) (former school). Contract: `docs/api/openapi.yaml`, tags `family-accounts` and `payments`; the 19 new operations are marked `x-planned` until they are built.

### Tables (three new migrations, module `finance`)
All with `tenant_id`, RLS `ENABLE` + `FORCE` in the same migration, audit columns, `version`, composite tenant keys. Money is `NUMERIC(12,3)`. `…_on` columns are days in Africa/Tunis, written by the service.

**1. Payments**

| Table | Main columns | Rules in the database |
|---|---|---|
| `payment` | establishment, family, `payer_guardian_id?`, payer's names FR/AR (copied), `payment_date`, `total`, `recorded_at`, `recorded_on`, `recorded_by`, `idempotency_key`, `request_hash`, `cancelled_at?`, `cancelled_on?`, `cancelled_by?`, `cancel_reason?` | one per key; `total > 0`; the four cancel columns together or none; the family cannot be deleted (AC-36). A guardian can: the link becomes empty, the name stays |
| `payment_means` | payment, establishment, `line_no`, `method`, `amount`, `bank?`, `number?`, `means_date?`, `holder_name?`, `status?`, `status_date?`, `status_changed_at?`, `rejection_reason?`, `return_reason?` | `amount > 0`; cash once; bank, number and date required by method; a status only for a cheque or a traite |
| `payment_means_status` | means, `from_status`, `to_status`, `effective_date`, `rejection_reason?`, `return_reason?` | insert only: one row per change, so a status put back keeps its history |
| `payment_allocation` | establishment, means, `installment_id?`, `amount`, `origin` (`PAYMENT`, `CREDIT`), `credit_use_id?`, `released_at?`, `released_by?`, `release_reason?`, copy of `student_id`, fee name FR/AR, `period_key`, `due_date` | `amount > 0`; same establishment for the means and the installment (AC-1); without an installment only when released |
| `credit_use` | establishment, family, `idempotency_key`, `undone_at?`, `undone_by?` | groups the lines of one click, so that one click is undone (AC-26) |
| `refund`, `refund_line` | refund: establishment, family, `amount`, `method`, `refund_date`, `recorded_on`, `reason`, `idempotency_key`, `cancelled_at?`, `cancelled_on?`, `cancelled_by?`, `cancel_reason?`; line: refund, means, `amount` | one line per refund and means; `method` without traite |

**2. Receipts**

| Table | Main columns | Rules in the database |
|---|---|---|
| `receipt_counter` | establishment, school year, `last_number` | one per establishment and year |
| `receipt` | payment, establishment, school year, `year_label`, `number`, `content` (JSON), `content_version`, `added_names` (JSON), `first_opened_at?`, `first_opened_by?` | one per payment; number unique per establishment and year; a school year with a receipt cannot be deleted |

**3. "À vérifier":** `fee_review` accepts `PAID_AFTER_DEPARTURE`, `PAID_AFTER_SUBSCRIPTION_END`, `PAID_AFTER_LEVEL_CHANGE` (the last one with its level). `installment` gets the wide key `(tenant, establishment, id)`.

**Indexes:** live lines by installment and by means (partial, `released_at IS NULL`); payments by `(establishment, recorded_on)`, `(establishment, cancelled_on)`, `(establishment, payment_date)` and `(family, establishment)`; cheques and traites by `(establishment, lower(bank), lower(number))` for AC-14, and by `(establishment, means_date)` while `RECEIVED` for F-106; refunds by `recorded_on` and `cancelled_on`.

**PII:** names of the payer and of minors (`payment`, `receipt.content`), holder, cheque number, reasons. Never logged, never in an audit row.

### How amounts move
One rule everywhere: a line's amount never changes. Taking money away **releases** the line; for a part, a new line holds the rest.

| Action | Lines | Then |
|---|---|---|
| Record | new lines, origin `PAYMENT`, split by AC-9 | the rest of each means is credit |
| Use credit | new lines, origin `CREDIT`: cash and transfers first, then cheques by date | credit goes down |
| Undo a use | the live lines of this use are released | credit again |
| Rejected, returned | all lines of the means are released | due again; no credit any more |
| Put back | the lines released by that change come again, each at most what is left on its installment now | the rest is credit. From "cleared", no line moves |
| Cleared | none | "covered" becomes "paid" |
| Cancel a payment | all lines of all its means are released, those of a later use too | due again |
| Refund, cancel a refund | `refund_line` on cashed means, oldest payment first; cancelled with the refund | credit goes down, or comes back |
| Release an installment, or correct it below what is paid | released down to the new amount (0 if cancelled): cheques with the latest date first, then transfers, then cash | what is too much is credit of the family **that paid** (AC-35) |

`paid` = live lines of cash, transfers and cleared cheques. `covered` = live lines of received cheques. `left` = amount − paid − covered.

**Balance of a family:** the installments of its children today, in this establishment, for the current and later years, plus every ended year where something is left. Credit: the means of the payments made by this family.

### Always true, and who guards it

| Invariant | Service | Database |
|---|---|---|
| Live lines ≤ amount of the installment; 0 if cancelled | ✔ | trigger at commit |
| Live lines + refunds ≤ amount of the means; 0 if rejected, returned or cancelled | ✔ | trigger at commit |
| Total = sum of the means, 1 to 20 means, one receipt (AC-41) | ✔ | trigger at commit |
| An installment with a live amount is never deleted | `409 enrollment.inUse` | check on the line |
| Nothing is edited or deleted (AC-37) | no such operation | the app role has no `DELETE`, and `UPDATE` only on the cancel, status, release and opening columns |
| No gap, no double number (AC-42) | counter | unique key |
| The family of the credit used or refunded is the one that paid | ✔ | — |
| Refund only from cashed money (AC-27) | ✔ | — |

The triggers are deferred, like those of `guardian`. They look only at rows that changed, and only when an amount goes down or a status changes, so an activation does not pay for them. They stop a bug; a user never sees them.

### Locks and concurrency
One order for everything:

> levels · classes · matricule · **money of the family** · students by id · plans by id (shared) · ranks · fee file · **installments by id · means by id · receipt counter**

New parts in bold. "Money of the family" is an advisory lock per family and establishment; only F-105 operations take it, before any row. F-104 operations that release money do not need it: they lock the installments, then the means.

Every money action reads which students it touches, locks, then reads again. If the list changed, it answers `409 resource.conflict`.

| Case | What happens |
|---|---|
| **AC-13** double click | The second request waits for the family lock, finds the key, returns the same payment. Without the lock, the unique key would stop it. `request_hash` is a SHA-256 of the request without the confirmation: same key and other content is `409 payment.keyReused`, so an amount changed after a timeout is never lost in silence |
| **AC-15** same installment, two users | The second waits for the student. The `left` it was shown is not true any more: `409 resource.conflict`. If `left` is true but the amount is higher: `409 payment.exceedsInstallment` |
| **AC-42** two numbers | The counter is locked last, just before the rows are written, and until the commit. `recorded_at` is read after it, so the order of the numbers is the order of recording. A rollback gives the number back |
| Archive or level change during a payment | Both lock the student: the second one sees the first |
| Price change during a payment | The payment holds the plan shared, the price change needs it alone |

### Receipt
- **Year of the number (AC-43):** the year that contains the day of recording; else the last one that began; else the first one. No school year at all: `409 payment.academicYearMissing`.
- **Frozen content:** header, organization and tax ID, year label, payer, dates, means, lines already grouped (AC-46), credit, name of the person who received; French and Arabic side by side, with the ids of what has a name. Layout and amount in words are calculated at print: they depend only on the frozen amounts.
- **Names added later (AC-52):** at print, a name missing in the language asked is searched again by its id. If it exists now, it is written in `added_names` and stays the same after that. A name in `content` is never replaced. The same works for a missing French name, because an import (F-109) can create families in Arabic only.
- **Original or duplicate (AC-49):** `first_opened_at` is set by one conditional update in the transaction that makes the PDF. Two people at the same time: one original, one duplicate. If the PDF fails, nothing is written. If the download fails after that, the next one says "Duplicata".
- **"Annulé", "Rejeté", "Rendu" (AC-50)** come from the payment at each print, not from the frozen copy.
- **Amount in words:** one class per language, without a library, tested with a table of cases.
- The file name holds the number only. No name in the PDF properties. Never cached.

### What changes in F-103 and F-104

| Today | With F-105 |
|---|---|
| `InstallmentPayments.paid` answers "none" | The installments with a live line (AC-28) |
| A paid installment is skipped and counted | Same, and the planner returns the list with the amount it would have. A corrected one is still left alone first |
| Archive, move, level change, end of a subscription | The choice travels with the call: `EnrollmentLifecycle.ended`, `levelChanged` and `beforeRemoved` get `KEEP`, `RELEASE` or `LATER`. Default `LATER`. From a SECRETARY, the two others are `403` |
| — | A review item is always written: open for `LATER`, already decided for the others. So the decision keeps who and when |
| `beforeRemoved` refuses a paid later year | It never refuses when the student leaves (AC-31). Unpaid installments and subscriptions are deleted; paid ones stay with the fee file, which is ended. `StudentFees` and "À vérifier" no longer need an enrollment to show them |
| `END` of a review item answers `409 installment.paid` | `END` is "Libérer", for every item about amounts: the money becomes credit |
| Correction answers `409 installment.paid` | Accepted (AC-33) |
| First month answers `409 installment.paid` | Accepted: paid months stay (AC-29), the effect gives their number |
| Cancel an enrollment, undo an import | Refused only for a live line (AC-34). Old lines lose their link to the installment and keep their copy |
| Cancel a subscription made by mistake | Still `409 installment.paid` (F-104 AC-21) |

If the money of a waiting item goes away (cheque rejected), the installment is due again (AC-20) and stays in "À vérifier": OWNER or DIRECTOR can still cancel it.

### Modules
- No new module and no new dependency between modules. Code in `finance.internal`.
- `SharingPlanner` (AC-7, AC-9) and `MoneyPlanner` (which lines to add or release) are pure. The action and its preview call the same method on the same data; the preview runs in a read-only transaction and writes nothing.
- `student` gives, without phones: guardians of a family by id, names of several students, running enrollments of several students, and a search of families by name or matricule limited to an establishment plus the ids `finance` gives.
- `platform` gives the document header: names, addresses and phone of the establishment, legal names and tax ID of the organization.

### Former school (AC-2)
The scope is the establishment of the path. `finance` answers when the family has a student, an installment, a payment or a credit there; otherwise `404`. If F-102 hides the family, the answer has names, matricule and amounts, and `visible = false`. It never says that another child exists. A former student with nothing due is found only through a past payment.

### Screens that need an effect before confirming
`previewPaymentEffect` serves every dialog of F-105 and "Libérer": balance before and after, installments due again with their new label, or the refusal. `proposeSharing` serves "Nouveau paiement" while the user types. The dialogs of F-103 and F-104 keep `previewStudentFeeEffect`, with the paid installments and the balance.

The history on the payment page comes from these tables, because audit rows hold no amount and no reason.

### Cash desk
Always by `recorded_on` and `cancelled_on`, never by payment date. Net cash = cash received − cash refunded − cash of the payments cancelled that day + cash refunds cancelled that day. SECRETARY: `recorded_by` = the user, for payments and their cancellations; no refund. A cheque rejected later changes nothing here.

### Who may do what
As in "Roles", with `@establishmentAccess.can(...)` and one operation per action, so that the contract says who may do it. Only two rules depend on more than the operation: the earliest date (AC-11), sent as `earliestPaymentDate`, and `KEEP`/`RELEASE`.

### Audit
`payment.recorded|cancelled`, `cheque.cleared|rejected|returned|putBack`, `credit.used|useUndone`, `refund.recorded|cancelled`, `receipt.opened`: context = the family, so they appear in its Historique. `feeReview.decided` (existing, context = the student) also for a choice made in a dialog. Failed and refused attempts are written as today.

### What F-106 and F-110 will use
- **F-106:** `left` per installment, and received cheques by date. It may add a deposit date to `payment_means`.
- **F-110:** an amount owed before MySchool becomes a second possible target of a line, first in the order of `SharingPlanner`. Money paid before becomes a payment with another source, without a receipt and outside the cash desk. Nothing of this is built now.

### Build in parts, one branch

| Part | Content | Tested by |
|---|---|---|
| 0 | Spike of the PDF engine (ADR-0018) | the Arabic page, read by a person |
| A | Tables, sharing, record, receipt number and frozen content, credit, account, list, detail. `paid` is real: F-104 already protects paid installments | the example up to 20 September, AC-13, 15, 42 |
| B | Cheques, cancel, refund, effects, cash desk | the whole example |
| C | F-103 and F-104: keep or release, correction, balances in the fees | every F-103, F-104 and F-109 test, changed only where the table above says so |
| D | PDF, amount in words, duplicate, Arabic | reference pages in both languages |
| E | Screens 1 to 7 | the flow in French, Arabic and on a phone |
| F | Screens 8 | the same |

### Tests
Every AC has a test. Beyond them:
- the example of this spec to the millime, on the four days, and by due date and means;
- the two sums ("Always true" 2) checked after each of 1,000 random sequences of actions;
- each trigger, with the service bypassed;
- isolation: every operation from another organization; the 19 operations added to `EstablishmentScopeSecurityIT` (47 → 66); `RlsCoverageIT` and `CompositeTenantFkIT` see the new tables;
- a former school: what it gets, and what it never gets;
- at the same time: same key, same installment, two numbers, payment and archive, payment and price change, cheque put back and new payment;
- a rollback after the number: the next payment takes the same number;
- a day that begins at midnight in Tunis, not in UTC;
- words: 0 to 1,999 and special cases, in both languages;
- no name, amount, cheque number or reason in logs and audit rows;
- AC-61: 20 means and 120 installments saved in less than 2 seconds, PDF in less than 3.

### Changes to what exists
- **Contract, additions:** optional fields in `Installment`, `StudentFees`, `FamilyFees`, `StudentFeeEffect`, `FeeReview`; an optional choice in the requests to archive, move, change level and end a subscription. Three new values in `FeeReviewType`.
- **Behaviour:** `409 installment.paid` disappears from the correction, the first month and the decision; archive and move no longer answer `409 enrollment.inUse` for a paid later year.
- **Existing rows:** none changes.
- **To update while building:** `docs/architecture/02` (what `student` and `platform` give), `04` (nine new tables, enums, invariants), `05` (record a payment; first print), `06` (cheque or traite; review item), `03` (roles); `docs/testing/manual-test-scenarios.md`.

### Gaps found, and what was decided
Details the spec left open. The user accepted the proposals of 1 and 2 at Gate 2 (2026-12-23), with Apache FOP and the Noto fonts (ADR-0018).

1. **Undo of an import with a cancelled payment.** AC-34 says it is not refused; AC-36 says a family with a payment is never deleted; the undo deletes the families it created. **Decided:** the undo works, and a family with a payment stays, without a student. *Alternative:* refuse the undo in this case.
2. **Receipt on the screen.** Screen 6 shows the paper inside the page, also on a phone. Many phone browsers do not show a PDF inside a page. **Decided:** one frontend library, `pdfjs-dist` (Apache 2.0). *Alternative:* open the PDF in the phone's own viewer, without the preview of the mockup.
3. **Suspended organization:** it can read payments but not print a receipt, because printing writes. Same rule as every write.
4. **Balance over several years:** see "How amounts move". AC-17 does not say which years.
5. **Dates of a cheque status:** not in the future, and not before the payment date. A refund date: not in the future.
6. **"Annulés et remboursements" for a SECRETARY:** visible, as in the approved screens. AC-56 hides refunds in "Caisse du jour" only.
7. **"Reçu par" in Arabic:** staff have one display name, so the Arabic receipt prints it as it is.
8. **Two cheques with the same bank and number in one request:** refused as a typing mistake (`validation.invalid`).

Found while building and in the reviews (2026-12-24 and 25):

9. **A change that is undone** (a service taken again, a level put back, a student restored) takes its months out of "À vérifier", and "Libérer" checks again that its reason still holds. If nothing is left to decide: `409 feeReview.decided`. This also corrects the unpaid months of F-104.
10. **Credit that goes to another family** (AC-35): the effect before confirming gives this amount, without a name.
11. **PDF files made at the same time:** two at most (`myschool.pdf.parallel`); the next one waits 10 seconds, then `503`. Nothing is written in that case.
12. **First receipt after a start:** the engine warms up in the background. Measured on the slow development machine: 4.3 s when it is asked for in the first seconds, 2 s after the warm-up, then about 1 s.
13. **A student who paid ahead leaves, then comes back in the same year at another level.** **Decided** (user, 2026-12-25): the return is never blocked. The later months already paid, with another price at the new level, go to "À vérifier" (`PAID_AFTER_LEVEL_CHANGE`), with "Garder" or "Libérer", whoever did the action. Months not paid take the new price at once. Same price: nothing to decide. The same when a level change was still to decide before the student left.

## Out of scope
- Overdue list, reminders, cheque calendar, deposit slips, bulk replacement (F-106); amounts from before MySchool (F-110).
- Printing or filling in a traite; checking a cheque on a bank platform; bank fees after a rejection.
- Online payment and card terminal; import of bank statements; import of past payments from Excel.
- Opening amount, counting and closing of the cash desk; expenses; export to accounting software.
- Refund PDF, legal invoice, VAT lines, receipt sent by SMS or e-mail.
- Transfer of credit between schools, one payment for several schools, payer outside the family.
- Logo on the receipt: its own small feature right after, with file storage. The header leaves room for it.

## Impact on other specs
- **F-104 AC-17** ends: screens may now say "reste à payer" and "en retard".
- **F-104 AC-37 and its design table** ("only a payment refuses"): an archive or a move is no longer refused for a paid later year (AC-31).
- **F-104 AC-39** is made precise: only a live amount blocks.
- **F-004, tax ID rule** ("required before the first receipt"): becomes a warning.
- **F-101 AC-2** (Arabic name before any print): blocks only the Arabic receipt.
- **F-101 AC-13** ("one rule for the current school year"): receipt numbers use their own rule in summer (AC-43). The F-101 rule jumps to the next year as soon as it is created, so the book could change on any day in July.
- **F-102 AC-23:** a family with a payment cannot be deleted.

## Decisions (Gate 1, 2026-12-23)

The user approved the spec and every recommendation below.

1. **Post-dated cheques and traites.** The press reports that paying in parts with post-dated cheques is banned (law in force since February 2025). **Recommend:** accept the traite as a fourth method, with the same follow-up as a cheque, and let the school record the cheques it really holds, without advising it. *Alternative A:* cheques only, as in the roadmap. *Alternative B:* refuse a cheque dated after the payment. *Consequence:* without the traite, a school that has replaced its cheques cannot use the product well; it adds little work now and more later. Ask counsel before the first sale.
2. **When does a cheque count?** **Recommend:** the installment is covered when the cheque is received, and shown apart until the money arrives. *Alternative:* it counts only when cleared. *Consequence:* with the alternative, a family that gave all its cheques in September looks unpaid all year.
3. **One visit, one receipt.** **Recommend:** one payment with several means and one receipt. *Alternative:* one receipt per cheque. *Consequence:* with the recommendation, one wrong cheque means cancelling the whole payment and recording it again.
4. **Who may cancel, refund and return a cheque?** **Recommend:** OWNER and DIRECTOR, and the OWNER sees everything. *Alternatives:* OWNER only; or also the person who recorded the payment, on the same day. *Consequence:* the secretary must ask for each typing mistake.
5. **A family with children in two schools.** **Recommend:** each school receives its own money and gives its own receipt. *Alternative:* one school receives for the group. *Consequence:* the alternative needs accounts between schools and is much more work.
6. **Money already paid when a student leaves or changes level.** **Recommend:** keep it until OWNER or DIRECTOR decides, then credit, then a refund if they want. *Alternative:* it becomes credit by itself. *Consequence:* with the alternative, a secretary who archives a student creates money to give back.
7. **A price change and families who paid ahead.** **Recommend:** what is paid keeps its old amount, even when paid in part or covered by a cheque. *Alternative:* the new price applies and the difference is due or becomes credit. *Consequence:* a family that gave all its cheques in September does not pay an increase in January.
8. **Daily rights.** **Recommend:** all four roles record payments; SECRETARY and ACCOUNTANT up to 7 days back; SECRETARY does not mark cheques as cleared or rejected. *Alternative:* SECRETARY marks them too, for a school without an accountant. *Consequence:* without an accountant, the director marks the cheques.
9. **Missing tax ID or Arabic name.** **Recommend:** a warning for the tax ID; only the Arabic receipt is blocked without the Arabic name of the school. *Alternative:* no payment before both are filled in, as F-004 says for the tax ID. *Consequence:* the alternative means money received and not recorded. The recommendation changes an approved rule.
10. **The paper.** **Recommend:** French or Arabic, chosen at print, two copies on one A4 page, and one number series per school year. *Alternative:* one page in both languages. *Consequence:* the bilingual page has less room and is harder to read with several children.
11. **Logo.** **Recommend:** not now; a small feature right after, with file storage. *Alternative:* in F-105. *Consequence:* the first receipts have no logo, but payments arrive sooner.
12. **Caisse du jour.** **Recommend:** include the read-only page. *Alternatives:* leave it out; or add opening amount, counting and closing. *Consequence:* without it, the owner cannot compare the drawer with MySchool.

Facts to ask a real school:
- Since 2025, do parents still give cheques for later months? Do they give traites, and how many?
- Which other ways of paying do they accept: card, e-Dinar, D17, cash at the bank or post office?
- Do they give one receipt per visit or per cheque? Can we see one (without names)?
- What do they do with the remaining cheques when a student leaves?
- Who receives the money, and who checks the drawer in the evening?
