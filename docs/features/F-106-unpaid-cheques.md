# F-106 — Payment table by class, unpaid dashboard and cheque due-date tracking

- **Release:** R1
- **Status:** done, merged 2026-12-30 ([#43](https://github.com/atefjlassi/myschool/pull/43)) · approved (Gate 1, 2026-12-29), with every recommendation · design approved (Gate 2, 2026-12-29) · screens approved (Gate 1b, 2026-12-29) in [`docs/design/F-106-unpaid-cheques/`](../design/F-106-unpaid-cheques/README.md) · payment table by class added at the user's request the same day
- **Modules:** `finance` (payment table, late amounts, cheques, totals); `student` (names, classes, phones)
- **Roles:** OWNER, DIRECTOR, ACCOUNTANT, SECRETARY; TEACHER, PARENT, STUDENT none in R1
- **Depends on:** F-102 (families, phones), F-103 (classes), F-104 (installments, due dates), F-105 (payments, cheques, credit)
- **Feeds:** F-110 (opening balances), F-302 (reminders by SMS)

## Why
MySchool already knows what each family owes, but the user must open the families one by one to see it. The owner cannot answer "who is late, by how much, since when?". The cheques have the same problem: they are in a drawer, each with its own date, and a cheque forgotten there looks like money already received. Recording has it too: for each payment, the user looks for the family and fills in a page. F-106 adds a **table by class**, students in rows and months in columns, where one click marks a month as paid. It adds two lists, late families and cheques to deposit, and gives the owner the totals of the school.

## User stories
- As a **secretary**, I open the table of a class and mark each month paid in one click, without opening the families one by one.
- As a **secretary**, I open a small window on a month when the parent gives a cheque, or only a part of the amount.
- As an **accountant**, I click a month covered by a cheque and set the status of this cheque there.
- As an **owner**, I open MySchool and see how much is late, for how many families, and how much I hold in cheques.
- As an **owner**, I see first the families that owe the most, or those late for the longest time.
- As an **accountant**, I see each morning which cheques must go to the bank, and I mark those I took there.
- As an **accountant**, I mark all the cheques of one bank statement as cleared in one go.
- As a **secretary**, I call the late families of one class, with the phone number and the amount on the same line.
- As a **director**, I see in one table which students of a class have paid, month by month.

## Terms
| Term (code) | French | Arabic | Meaning |
|---|---|---|---|
| Late (`late`) | En retard | متأخر | Something is left on an installment and its due date has passed (F-105 AC-16) |
| Payment table (`PaymentGrid`) | Suivi par classe | متابعة حسب القسم | Students of a class × months, with the state of each month |
| Unpaid list | Impayés | المبالغ المتأخرة | The families with a late amount |
| Late since (`lateSince`) | En retard depuis le | متأخر منذ | The oldest due date that is late |
| To come | À venir | قادم | Left to pay, but not late |
| To deposit | À déposer | للإيداع في البنك | A cheque received, whose date has come, not taken to the bank |
| Deposited (`depositedOn`) | Remis à la banque | مودع في البنك | Taken to the bank, answer not known yet |

Arabic **[VERIFY]** with a native speaker. As in F-105, **"cheque" also means traite**, except where the two are named apart.

## What exists, and what is new
| Need | Today | F-106 adds |
|---|---|---|
| State of each month of a student | `YearStrip`, on the page of one student or family (ADR-0023) | The same boxes for a whole class, in one table |
| Record a payment | "Nouveau paiement", one family at a time | One click in the table, or a small window. Behind it, the same payment and receipt as F-105 |
| Is an installment late? | Rule and label of F-105 AC-16, on the student and family pages | The same rule, for a whole school. No second rule |
| What one family owes | `getFamilyAccount`, one family at a time | The list, sorted and filtered |
| Cheques with bank, number, date, holder, status | Stored by F-105; seen inside each payment | The list of all cheques by date |
| Cleared, rejected, returned, put back | On the payment page, one cheque at a time | "Cleared" for several cheques at once |
| Cheque taken to the bank | Not known | A deposit date |
| Totals of the school | None | Late, to come, cheques held |

## Example
The family Ben Salah of the F-105 example, on **23 December**. Cheque A was rejected and not replaced. Cheque B (700.000, dated 05/11) is still in the drawer.

| Due | Child 1, left | Child 2, left | Late? |
|---|---|---|---|
| 05/10 | 212.000 | 342.000 | yes |
| 05/11 | 68.000 | 0.000 (cheque B) | yes |
| 05/12 | 134.000 | 342.000 | yes |
| January to June | 1 680.000 | 2 052.000 | no |
| **Late** | **414.000** | **684.000** | **1 098.000** |

- **Unpaid list, by family:** Ben Salah, late 1 098.000, since 05/10/2026 (79 days), "Chèque rejeté".
- **Payment table, class of Child 1:** September paid; October late, 212.000; November late, 68.000; December late, 134.000; January to June to come, 280.000 each.
- **One click on October of Child 1:** a cash payment of 212.000, dated today, with its receipt number. October becomes paid. The late amount of the family becomes 886.000.
- **One click on a month of Child 2** in the other class is another payment, with another receipt.
- **Cheques to deposit:** cheque B, 700.000, dated 05/11, 48 days ago.
- **The year of this family:** paid 900.000 + covered 700.000 + late 1 098.000 + to come 3 732.000 = 6 430.000.
- If cheque B is rejected too, the late amount becomes 1 798.000.

## Acceptance criteria

### Payment table by class
- **AC-45** Given an establishment and a school year, when a user opens "Suivi par classe", then they choose a level or a class and see a table: one row per student, one column per month billed. The rows are grouped by class, each group with its name and "18 / 25 payés" for the current month. Students without a class are in a group "Sans classe".
- **AC-46** A box holds everything the student must pay for this month: tuition, canteen, registration… It uses the months and the states of the student page (F-105 AC-16, ADR-0023): paid, covered by a cheque or a traite, late, partly paid, to come, nothing charged. A box not settled shows what is left.
- **AC-47** **One click = paid.** Given a box with something left, when a user clicks its circle, then a payment in **cash** of all that is left in this box is saved with a receipt number, by the rules of F-105, and the box becomes paid. No page opens. A message offers "Annuler" and "Imprimer le reçu". When an older month of this student is still late, the message says so; nothing is blocked.
- **AC-48** The date of these payments is shown above the table. It is today, and can be changed inside the limits of F-105 AC-11 to type a list of yesterday. It goes back to today when the page is opened again.
- **AC-49** Given the user opens the details of a box not settled, then a small window shows the fees of the month and lets them choose: amount (all by default, or a part), method (cash, cheque, traite, transfer), date, and for a cheque its bank, number, date and holder.
- **AC-50** In this window the user can tick other months of the same student, and months of brothers and sisters in this establishment, so that one cheque or one visit gives **one** payment and one receipt. The amount follows the ticks. For several means, or another sharing, a link opens "Nouveau paiement" with this family.
- **AC-51** Given a box paid or covered, when the user opens its details, then the window shows each payment on it: date, method, amount, receipt number, who recorded it. For a cheque it also shows the **current status**, and the user can change it there: deposited, cleared, rejected, returned, put back, by the rules and rights of F-105 and of this spec. The window says when this cheque also pays other months.
- **AC-52** **Not paid any more.** Clicking a paid box only opens its details: a click never cancels. Given a box paid by a click, when it is set back to "not paid" in this window or with "Annuler" in the message, then this payment is cancelled as in F-105 AC-38: the receipt keeps its number and says "Annulé", and the box takes back its state. The reason "Erreur de saisie" is written by itself. OWNER and DIRECTOR can always do it. The person who clicked can do it for 10 minutes, also a SECRETARY or an ACCOUNTANT (question 8).
- **AC-53** Given the payment of a box also pays other boxes, or has several means, then "not paid" does not cancel it at once: the window shows everything that would be cancelled, and asks OWNER or DIRECTOR for a reason.
- **AC-54** Given the family has a credit here, then one click does not save: the window opens and offers to use the credit first, because credit is never used silently (F-105 AC-25).
- **AC-55** Given a double click, or two users on the same box, then one payment exists and it is not cancelled (F-105 AC-13, AC-15). The second user is told, and the box shows its new state.
- **AC-56** Given the server refuses or does not answer, then the box goes back to its state and a message says why. A box never looks paid before the payment is saved.
- **AC-57** Late amounts of an earlier school year are in one column "Avant", before the first month. It opens the window; it has no one-click payment.
- **AC-58** A student who left during the year stays in the class where they were, marked "Ancien élève", while something is left to pay for this year. A student who changed class has one row, in the class of today, with all the months.
- **AC-59** The table can show only the students late, or only those who have not paid a chosen month. Search by name or matricule works inside the table.
- **AC-60** The name of the student and the months stay visible while scrolling, and the row in use is highlighted. Everything works with the keyboard: Tab enters the table once, the arrow keys move from box to box. On a phone, the user chooses one month and sees the students as a list, with the same click and the same window. On a tablet, the list shows three months, with places to touch of at least 44 px.
- **AC-61** A level of 200 students opens in less than 2 seconds. A click is saved in less than 1 second.

### Who owes what
- **AC-1** Given an establishment, when a user opens "Impayés", then they see one line per family with a late amount there: family name, children with their class, late amount, "En retard depuis le" with the number of days, and what is still to come. A family with nothing late is not in the list.
- **AC-2** An installment is late by the rule of F-105 AC-16: something is left and the due date is before today. Due today is not late. A part covered by a cheque is not late. The day is the day in Tunisia.
- **AC-3** Late amounts of **every** school year count, ended ones included. A line says which part comes from an earlier year.
- **AC-4** The late amounts **per student** are in the payment table (AC-45), with the filter "late only". The sum of the late boxes of a family is the late amount of its line in "Impayés".
- **AC-5** Given the user opens a line, then they see its late installments: child, fee, period, due date, amount, what is left. The amounts are the same as on the family page at the same moment.
- **AC-6** Given a family has a credit in this establishment, then the line shows it. The credit is **not** taken off the late amount, because credit is never used silently (F-105 AC-25).
- **AC-7** Given a cheque of this family was rejected and one of the installments it paid is late now, then the line says "Chèque rejeté".
- **AC-8** Given a student was archived or moved to another establishment and something is late here, then the family stays in the list, marked "Ancien élève". If F-102 hides the family from the user, the line has names, matricule and amounts only: no phone and no link to the family page (ADR-0014 §1b (h)).
- **AC-9** On a family with children in several establishments, the amounts are those of the establishment shown. The page never says that something is due elsewhere.
- **AC-10** Each line gives the name and the phone of the primary guardian, with a link to call. "Nouveau paiement" opens F-105 with this family already chosen.
- **AC-11** Given a payment, a rejection, a correction or a cancellation is saved, then the list is right at the next load. Nothing calculated is stored.

### Sort and filters
- **AC-12** The list opens with the highest late amount first. The user can choose the oldest first.
- **AC-13** Filters: search (same as F-105: names in French or Arabic, matricule), level, class, how long (1 to 30 days, 31 to 60, more than 60), "Chèque rejeté", "Ancien élève". They work together and stay after a reload and with "Back".
- **AC-14** Level and class are those of the student today, in the establishment shown, also for a debt of an earlier year. A family is kept when at least one **late** child is in this level or class.
- **AC-15** A filter chooses lines. It never changes the amounts inside a line: a family found by the class of one child still shows its whole late amount.
- **AC-16** A user with several establishments chooses one, as in "Paiements".

### Cheques and traites
- **AC-17** "Chèques et traites" shows the cheques of the establishment in four groups, each with its number of cheques:

| Group | Which ones | Order |
|---|---|---|
| **À déposer** | received, not deposited, date today or before | oldest date first |
| **À venir** | received, not deposited, date after today | next date first, by month |
| **Remis à la banque** | received, deposited | oldest deposit first |
| **Rejetés** | rejected | last rejection first |

- **AC-18** A line shows: date, cheque or traite, amount, bank, number, holder, family, and a link to the payment. In "À déposer", it also shows how many days ago the date was. In "Rejetés", it shows the reason and what the family has late now.
- **AC-19** A cheque of a cancelled payment, a cleared one and a returned one are in no group. They stay in "Paiements".
- **AC-20** Filters: cheque or traite, bank, date from and to, search by family or by cheque number.
- **AC-21** Given one or several cheques of "À déposer" or "À venir", when OWNER, DIRECTOR or ACCOUNTANT marks them "Remis à la banque" with a date, then they go to that group. The date is not in the future and not before the day of their payment. No amount changes: the installments stay "covered".
- **AC-22** Given a **cheque** (not a traite) with a date after the day of the deposit, then the window says so before the user confirms. It is not refused.
- **AC-23** Given a mark was a mistake, when OWNER, DIRECTOR or ACCOUNTANT removes it, then the cheque goes back to its group.
- **AC-24** Given one or several cheques received, deposited or not, when OWNER, DIRECTOR or ACCOUNTANT marks them cleared with one date, then the effect on each is that of F-105 AC-19. The date is not before the deposit.
- **AC-25** An action on several cheques takes 1 to 100 of them, all or none. Given one of them changed in the meantime, then nothing is saved, the user is told which one, and the list is loaded again (`409 resource.conflict`). A double click saves once.
- **AC-26** Rejected stays one cheque at a time, because each has its own reason and effect. It opens the window of F-105 from the list, with the same preview.
- **AC-27** Given a cheque is deposited, then it cannot be returned to the family until the mark is removed (`409 cheque.deposited`). "Put back" (F-105 AC-22) keeps the deposit date: the cheque goes to "Remis à la banque".
- **AC-28** The payment page shows the deposit date, and its history says who marked it and when.

### Totals of the school
- **AC-29** The OWNER sees above the list, and above the payment table for the class shown: total late and number of families; total to come; total of the cheques not cleared, with the part "À déposer". With filters, the total of the lines found is shown too.
- **AC-30** Total late = the sum of all the lines. To come = everything left that is not late, all years included.
- **AC-31** DIRECTOR, ACCOUNTANT and SECRETARY see the lines, the boxes and the numbers of families and cheques, but no total in TND for a class or the school. The server does not send these totals: they are not only hidden on the screen. The sum of the cheques the user has **ticked** is shown to the person who marks them, because it is needed at the bank.

### Home page
- **AC-32** The OWNER sees a money card on the home page, for each establishment: late amount and number of families, cheques to deposit (number and amount), and the current school year in four parts: paid, covered, late, to come. The four parts add up to everything charged for that year. Late amounts of earlier years are on their own line.
- **AC-33** DIRECTOR, ACCOUNTANT and SECRETARY see two numbers without amounts: families late and cheques to deposit.
- **AC-34** Each number opens the list it counts, on the same establishment. If the card cannot be loaded, the rest of the home page still works.

### Empty states
- **AC-35** The page never says "everything is paid" when it cannot know:

| Case | Message | Action |
|---|---|---|
| No active fee plan, nothing charged | The prices are not active, so MySchool does not know what families owe | "Ouvrir les tarifs" (OWNER, DIRECTOR) |
| Fees charged, nothing late | Nobody is late today, with the next due date | — |
| Filters without a result | No family for these filters | "Effacer les filtres" |
| No cheque in the group | A short sentence for each group | — |
| Never a cheque or traite | Cheques recorded in "Paiements" will appear here | "Nouveau paiement" |

- **AC-36** Given some students are enrolled at a level without a price ("Tarif manquant"), then the page says how many, because their debt is not counted.

### Access, isolation, privacy
- **AC-37** Rights follow the table in "Roles". Users act only in their establishments; another establishment answers `404` or `403` as in ADR-0014. A user without one of the four roles gets no menu entry and `403`.
- **AC-38** Tenant isolation: another organization can read, count or change nothing, by id, filter, search or action on several cheques. One foreign id in a group of cheques refuses the whole request.
- **AC-39** Payments made from the table write the audit events of F-105. Logs hold no name, phone, amount, search text, cheque number or holder. This also covers errors of the actions on several cheques.
- **AC-40** Marking deposited, removing the mark and marking cleared write one audit event **per cheque**, in the same transaction, with the family as context: ids only. Reading the lists writes none, as for the other lists (F-102 AC-32).
- **AC-41** Every screen works in French and Arabic (RTL), on a computer and on a phone. Names follow the language of the screen, with the other language when one is missing. Amounts have 3 decimals and stay left to right in Arabic, like phones and cheque numbers.
- **AC-42** "Late" and the groups are never shown by the colour alone.
- **AC-43** A suspended organization can read the lists and change nothing.
- **AC-44** With 1,500 students and 15,000 installments, each list and the home card answer in less than 2 seconds.

## Roles
All rights are limited to the user's establishments, except for OWNER.

| Action | OWNER | DIRECTOR | ACCOUNTANT | SECRETARY |
|---|---|---|---|---|
| See the payment table and the late families, with their amounts | ✔ | ✔ | ✔ | ✔ |
| Mark a month paid, in one click or in the window | ✔ | ✔ | ✔ | ✔ |
| Set back to "not paid" | ✔ | ✔ | own click, 10 minutes | own click, 10 minutes |
| See the cheques | ✔ | ✔ | ✔ | ✔ |
| Totals of the school in TND ("Impayés", cheques, home) | ✔ | — | — | — |
| Mark deposited, remove the mark, mark cleared | ✔ | ✔ | ✔ | — |
| Rejected, returned, put back | as in F-105 | as in F-105 | as in F-105 | as in F-105 |

The amount of one family is not new for these roles: F-105 already shows it to the four of them.

## Business rules
1. **One rule for "late"**, that of F-105 AC-16. The lists, the family page and the home page use the same code.
2. **The family owes the money** (ADR-0005). A row of the table is a view of the same amounts, not a second debt.
3. **Always true:** late + to come = left to pay. Paid + covered + left = charged.
4. **The table writes no "paid" mark.** A click records a real payment, so the balance, the receipt, "Caisse du jour" and the history stay right. "Not paid" cancels it. Nothing is edited or deleted (F-105 AC-37).
5. **Covered is not paid.** The total of the cheques not cleared is always shown apart (F-105 AC-17).
6. **Deposited is a date, not a new status.** The cheque stays "received", so nothing changes in the balances of F-105. The mark is optional: a cheque can be cleared or rejected without it.
7. **Rejected again:** a cheque sent back to the bank is first "put back" (F-105 AC-22), by OWNER or DIRECTOR.
8. **Money:** `BigDecimal`, TND, scale 3.

### To check with a professional before the first sale
MySchool states none of these as facts. The questions of F-105 about post-dated cheques stay open; this feature makes them more visible, because it lists cheques by date.
- **[VERIFY with counsel]** May a school keep cheques with a later date, and deposit one before its date? Until the answer, the screen gives dates and no advice.
- **[VERIFY with the bank]** How long after its date can a cheque still be deposited? When must a traite be given to the bank? With the answers, a warning can be added.
- **[VERIFY with counsel]** What a school may do about unpaid fees (documents kept, student refused). MySchool only shows the amounts and blocks nothing.

## Data
| Change | Fields | PII |
|---|---|---|
| `PaymentMeans` (existing, tenant-owned, RLS) | deposit date, marked by, marked at; empty when not deposited | no |
| Late amounts, totals | calculated at each read, never stored (ADR-0019) | names and phones, only on the screen |

**For the architect:**
- One read gives the table of a level: students, months, state and what is left. The state comes from the code of `AccountRow.label`, applied to the sum of the month as `YearStrip` does today in the frontend.
- A click uses the existing `recordPayment`, with the sharing given by hand. Check that one click needs no other read before it (version of the installments, payer = primary guardian).
- Undo by the person who clicked (AC-52): `cancelPayment` is for OWNER and DIRECTOR today. It needs its own rule on the server: same person, 10 minutes, one cash means, one student and one month.
- Receipt numbers wait for each other during a save (ADR-0019): test many clicks in a row and two users in the same class.
- `FamilyAccounts.load` reads whole families. A list of a full school, sorted by amount and paged, needs its own query. It must give the same result as `AccountRow.label`: test one against the other.
- `ix_installment_due` and `ix_payment_means_to_cash` exist for these two lists. A cancelled payment leaves its cheques "received": the query must leave them out (AC-19).
- The class filter and the phones belong to `student`. `StudentApi` gives neither today. A phone is given only for a family the user may open (ADR-0014 §1b (c) and (h)).
- The app role may update only some columns of `payment_means`: the new ones need a grant.
- History of the mark (AC-28): `payment_means_status` keeps changes of status only. Choose where a removed mark is kept.
- Lock order for several cheques of several families: extend the order of F-105.
- Totals for the OWNER only (AC-31): choose between a separate operation and an optional field. A separate operation is easier to test.
- "Current school year" (AC-32) uses the rule of F-101 AC-13.

## What F-106 gives to the next features
| Feature | Gets from F-106 | Adds itself |
|---|---|---|
| **F-110** opening balances | Lists and totals ready for one more kind of debt | The amount owed before MySchool, which counts as late from its own date |
| **F-302** notifications | Late families with the primary guardian | SMS and e-mail |
| **F-301** parent portal | — | The parent's own view |

Until F-110 is built, debts from before MySchool are **not** in these lists.

## API (needs; the architect designs paths and schemas in `openapi.yaml`)
| Need | Roles |
|---|---|
| Payment table of a class or a level for a school year | all four |
| Details of a box: fees, payments, cheques | all four |
| Record from the table, in one click | all four |
| Set back to "not paid" | OWNER, DIRECTOR; ACCOUNTANT and SECRETARY for their own click |
| Late families of an establishment, with sort and filters | all four |
| Late installments of one line | existing `getFamilyAccount` if it is enough |
| Cheques by group, with filters and the number in each group | all four |
| Mark several cheques deposited; remove a mark; mark several cleared | OWNER, DIRECTOR, ACCOUNTANT |
| Totals of an establishment, and of its current year | OWNER |
| Numbers without amounts for the home page | all four |

## UI (needs and states; layouts come after approval)
Follows the look on `main` (ADR-0022 to ADR-0025). The place in the menu is proposed with the mockups.

| Screen | Must show | States |
|---|---|---|
| **Suivi par classe** (main screen) | Class or level, year, payment date, table, legend, filters | no active prices, class without students, box being saved, save refused, read-only (suspended), phone |
| **Window of a box** | Fees of the month; new payment (amount, method, cheque); payments made; status of the cheque | not settled, paid, covered, rejected cheque, credit to use, several months, no right |
| **Impayés** (by family) | Lines, sort, filters, phone, "Nouveau paiement"; totals for the OWNER | AC-35, AC-36, former student, several establishments, error, loading |
| **Chèques et traites** | Four groups, filters, ticked cheques with their sum | empty group, late to deposit, read-only for SECRETARY |
| **Windows** | Deposited (date, warning of AC-22), cleared for several, remove the mark | one cheque changed, wrong date |
| **Home page** | Money card of the OWNER; two numbers for the others | nothing late, prices not active, card not loaded |
| **Payment page** (change) | Deposit date, new line in the history | deposited: "Rendre" refused, with the reason |

Main texts, to complete with the mockups:

| FR | AR **[VERIFY]** |
|---|---|
| Impayés | المبالغ المتأخرة |
| Suivi par classe | متابعة حسب القسم |
| Payé / Non payé | مدفوع / غير مدفوع |
| Annuler (le clic) | تراجع |
| Avant | سابقا |
| En retard depuis le {date} ({n} jours) | متأخر منذ {date} ({n} يوما) |
| Chèques et traites | الصكوك والكمبيالات |
| À déposer / À venir / Remis à la banque / Rejetés | للإيداع / قادمة / مودعة في البنك / مرفوضة |
| Marquer « Remis à la banque » | تسجيل الإيداع في البنك |
| Aucune famille en retard aujourd'hui | لا توجد عائلة متأخرة اليوم |
| Les tarifs ne sont pas activés | التعريفة غير مفعّلة |

## Design (Gate 2, approved 2026-12-29)

Decision record: [ADR-0027](../adr/0027-payment-table-and-cheque-deposit.md). Contract: `docs/api/openapi.yaml`, tag `payment-tracking`; the 12 new operations are marked `x-planned` until they are built.

### Tables (one new migration, module `finance`)
| Table | Change | Rules in the database |
|---|---|---|
| `payment` | `one_click BOOLEAN NOT NULL DEFAULT false` | written once, at the insert: no `UPDATE` right for the application |
| `payment_means` | `deposited_on DATE NULL` | only for a cheque or a traite, never when `RETURNED`; `UPDATE` right on this column |
| `payment_means_deposit` (new) | means, `deposited_on DATE NULL` (null = mark removed), `changed_at`; who = `created_by` | insert only; `tenant_id`, RLS `ENABLE` + `FORCE`, audit columns, composite key to the means |

**Indexes:** history by means; rejected cheques by `(tenant_id, establishment_id, status_date)` while `REJECTED`. The two indexes made for F-106 already exist: `ix_installment_due`, `ix_payment_means_to_cash`.

**Existing rows:** none changes. Every payment of today is "not a click", and every cheque is "not deposited". **PII:** no new personal data.

### Operations
All under `/api/v1/establishments/{establishmentId}`. "Four" = OWNER, DIRECTOR, SECRETARY, ACCOUNTANT.

| Operation | Method and path | Roles |
|---|---|---|
| `getPaymentGrid` | GET `/academic-years/{academicYearId}/payment-grid` | four |
| `getPaymentGridMonth` | GET `…/payment-grid/students/{studentId}/months/{month}` | four |
| `payGridMonth` | POST `…/payment-grid/students/{studentId}/months/{month}/payments` | four |
| `undoGridPayment` | POST `/payments/{paymentId}/undo` | four, own click only |
| `listLateFamilies` | GET `/late-families` | four |
| `listCheques` | GET `/cheques` | four |
| `depositCheques` | POST `/cheque-deposits` | OWNER, DIRECTOR, ACCOUNTANT |
| `undoChequeDeposits` | POST `/cheque-deposits/undo` | OWNER, DIRECTOR, ACCOUNTANT |
| `clearCheques` | POST `/cheque-clearings` | OWNER, DIRECTOR, ACCOUNTANT |
| `getMoneyOverview` | GET `/money-overview` | four, no amount |
| `getMoneyTotals` | GET `/money-totals` | OWNER |
| `getPaymentGridTotals` | GET `/academic-years/{academicYearId}/payment-grid/totals` | OWNER |

**Used as they are:** `getFamilyAccount` and `recordPayment` (the window), `rejectPaymentMeans`, `returnPaymentMeans`, `putBackPaymentMeans`, `clearPaymentMeans`, `previewPaymentEffect`, `cancelPayment`, and the receipt PDF.

### Payment table
- **Rows:** students enrolled in the year at the level or in the class asked, by their last placement (AC-58). An ended enrollment stays while something is left for this year. One of the two filters is required: a level has about 200 students, so the answer is not paged.
- **Month of an installment:** the month of its period, or the month of its due date for a fee paid once or per term. The frontend has this rule today (`monthOf`); the server now has it too, and one table of cases tests both.
- **State of a box:** the rule of F-105 AC-16 on the sums of the month, **late as soon as one late installment has something left**. Same as `sumMoney` in the frontend.
- **Column "Avant":** what is late from earlier school years.
- **Filters inside the table** (late only, a month not paid, name) work in the browser on the rows already there. No request, and no name in an address.

### One click
1. The browser sends a key, the amount it shows (`left`) and the date.
2. The server takes the locks of F-105, finds the installments of the month and adds up what is left. Another amount: `409 resource.conflict`. Nothing left: the same.
3. The family has a credit here: `409 payment.creditAvailable`, and the window opens (AC-54).
4. The payer is the primary guardian. One cash means, the whole amount shared, one receipt.
5. The answer is the row of the student as it is now, the payment, its receipt number and until when it can be undone.

The warning "same amount, same day" of F-105 AC-14 is **not** used here. It stays in "Nouveau paiement" and in the window.

### Undo
Allowed when all are true, else `409 payment.undoNotAllowed`:
- the payment comes from a click, and the caller made it;
- it was recorded less than 10 minutes ago (clock of the server);
- it is not cancelled, and its receipt PDF was never opened.

Then it is the cancellation of F-105, with the same locks, effects and audit (`payment.cancelled`). The reason is sent by the screen in its language ("Erreur de saisie"). After that, only `cancelPayment` works, for OWNER and DIRECTOR.

### Late families
- One query gives, per student who owes something here: late amount, oldest late date, part of earlier years, still to come. Then `student` gives families, names and class, and the service filters, sorts and cuts the page. Names, phones, credit and badges are read for the page only.
- **Class and level:** those of the current school year (F-101 AC-13).
- **Same amount, then:** oldest late date, then family id. So a page never repeats or skips a line.
- **"Chèque rejeté":** a line released by a rejection points to an installment that is late now.
- **"Ancien élève":** the student is archived, or their file is in another establishment.

### Cheques
- Groups by status, deposit date and today's date, **without the cheques of cancelled payments**.
- **Several at once:** 1 to 100, each with the `version` of its payment. Two cheques of one payment send the same version, and the payment changes version once. One cheque not possible: nothing is saved, and `errors` names `cheques[i]`.
- **Dates:** not in the future, not before the payment date. Cleared or rejected: not before the deposit.
- **Deposited cheque:** `returnPaymentMeans` answers `409 cheque.deposited`. "Put back" keeps the deposit date.

### Locks
Order of F-105, with one addition: the money of **several families is locked in the order of their ids**, then the means by id. A deposit mark takes the same locks, although no money moves, so that it cannot cross a rejection.

### Modules
- Everything is in `finance.internal`. No new module, no new dependency.
- `student` gives two more things: the phone of the primary guardian, **only for the families the caller may open** (the check is inside `student`), and whether a student is archived.
- The rule of the state of a box is one pure class, tested against `AccountRow.label`.

### Totals
`getMoneyOverview` has numbers and no amount: late families, cheques per group, next due date, "is anything charged", students without a price (AC-35, AC-36). `getMoneyTotals` and `getPaymentGridTotals` are for OWNER. A test reads the contract and fails if an operation of the other roles has a school total.

### Tests
Every AC has a test. Beyond them:
- the example of this spec on 23 December, to the millime, in the table, the list and the totals;
- **the same sums everywhere:** table, late list, totals and `getFamilyAccount` compared after 500 random sequences of actions;
- double click, two users on one box, 30 clicks in a row by two users: numbers without gap;
- two months of the same amount on the same day: two payments, no warning;
- undo at 9 min 59 s and at 10 min, by another person, after the PDF, on a payment that is not a click;
- several cheques: one changed, one of another organization, two of one payment, two actions crossing each other;
- a day that begins at midnight in Tunis;
- isolation: the 12 operations in `EstablishmentScopeSecurityIT`; the new table in `RlsCoverageIT` and `CompositeTenantFkIT`;
- a former school never gets a phone;
- no name, phone, amount, cheque number or search text in logs and audit rows;
- AC-44 and AC-61 with 1,500 students and 15,000 installments.

### Build in parts, one branch
| Part | Content |
|---|---|
| A | Migration, deposit, several cheques, list of cheques |
| B | Late families, overview, totals |
| C | Payment table, one click, undo |
| D | Screens: table, window, phone and tablet |
| E | Screens: Impayés, cheques, home page, payment page; manual scenarios, diagrams |

### Changes to what exists
- **Contract, additions only:** `depositedOn` in `PaymentMeans`; new values `DEPOSIT`, `UNDO_DEPOSIT` (actions) and `CHEQUE_DEPOSITED`, `CHEQUE_DEPOSIT_REMOVED` (history). Only our frontend reads these lists, and both are delivered together.
- **Behaviour:** a deposited cheque cannot be returned; a cleared or rejected date before the deposit is refused.
- **"Paiements" opens on the table.** The list of today moves to its own tab; old links with a filter still open the list.
- **To update while building:** `docs/architecture/03`, `04`, `05` (a click), `06` (deposit); `docs/testing/manual-test-scenarios.md`.

### Gaps found, and what was decided
The user accepted both proposals at Gate 2 (2026-12-29).

1. **Warning "same amount, same day".** With it, the second month of the same price would be stopped at almost every family. **Proposal:** no warning for a click. *Alternative:* keep it, and lose the one click.
2. **Undo after printing.** The parent may already hold the receipt. **Proposal:** once the receipt PDF was opened, only OWNER or DIRECTOR can cancel. *Alternative:* undo for 10 minutes in every case; then a paper that looks valid can be outside the school.

Found while building (2026-12-30). None changes a rule of the spec; the user can still ask for something else.

3. **One API tag became three.** The generated Java interface of a tag must be implemented by one class, so `payment-tracking` is now `payment-grid`, `late-families` and `cheques`. Paths, bodies and answers are the approved ones.
4. **A primary guardian without a phone** (possible after an Excel import, F-109). `FamilyContact.phone` can be null, and "Impayés" says "Pas de téléphone".
5. **AC-59, "those who have not paid a chosen month"** was not in the drawings. It is one more field above the table: "Pas encore payé" with the months.
6. **AC-57:** the column "Avant" is there only when somebody at this level has an older debt. An empty column would take the place of a month.
7. **AC-60, arrow keys:** a box has two places to press, so the arrows stop on the circle, then on the amount. The arrow down keeps the same place in the next row.
8. **AC-13, "stay after a reload":** the search text is a name, so it is not in the URL (rule of F-105). It is kept in this tab of the browser (`sessionStorage`) and removed at the logout, like the drafts of the forms.
9. **AC-35 on the home card:** while no price is active, the number of late families is not shown at all, and the card says why. "0" would look like good news.
10. **Transfer in the window:** its date is the date of the payment. The window asks for the reference only.
11. **AC-27 on the payment page:** "Rendre à la famille" can be opened while the cheque is at the bank; the window then says why it is refused and what to do first. In the window of a box the choice is there, disabled, with the reason.
12. **AC-35, a new school year whose prices are not active yet.** Something was charged before, so "nothing charged" was not true, but nobody can say who is late this year. `getMoneyOverview` has one more field, `yearCharged`; the table, "Impayés" and the home card say it.
13. **AC-52 with AC-53:** one's own click cannot be undone when a credit it left has paid another month since. OWNER and DIRECTOR cancel it, with everything shown first.
14. **AC-59 with AC-55:** a student paid while a filter is on stays in the table until the filters change. If the row left at once, the second press of a double click would pay the next student.

### Where each criterion is tested
Backend: `backend/src/test/java/com/myschool/finance/`. Frontend: `tracking/` = `frontend/src/features/payments/tracking/`; e2e = `frontend/e2e/tracking.spec.ts`.

| Criteria | Backend | Frontend |
|---|---|---|
| AC-1 to AC-16 | `LateFamilyIT`; AC-4 `TrackingSumsIT` | `tracking/lists.test.tsx`, `tracking/grid.test.ts` (AC-13), e2e |
| AC-17 to AC-28 | `ChequeIT`; AC-26 `MoneyActionsIT` | `tracking/lists.test.tsx`, `tracking/grid-view.test.tsx`, e2e |
| AC-29 to AC-36 | `LateFamilyIT`, `PaymentGridIT`, `TrackingSumsIT` (500 random actions, AC-30); AC-31 also `SchoolTotalsContractTest` | `tracking/lists.test.tsx`, e2e |
| AC-37 to AC-40 | `ChequeIT`, `LateFamilyIT`, `PaymentGridIT`, `EstablishmentScopeSecurityIT`, `RlsCoverageIT` | `payment-routes.test.ts` (nothing logged), e2e (roles) |
| AC-41 to AC-43 | `LateFamilyIT`, `PaymentGridIT` (AC-43) | `tracking/*.test.tsx`, e2e with axe: French, Arabic, phone, tablet, dark |
| AC-44, AC-61 | `TrackingLoadIT` (1,500 students) | — |
| AC-45 to AC-60 | `PaymentGridIT`, `MonthSumsTest` | `tracking/grid-view.test.tsx`, `tracking/grid.test.ts`, e2e |

## Out of scope
- SMS, e-mail or WhatsApp reminders (F-302); letters to parents.
- Notes about calls and promises to pay (question 4).
- Marking a whole class or several students as paid in one click: each family pays for itself.
- Print and Excel file of the lists (question 6).
- Deposit slip for the bank (bordereau de remise); replacing several cheques at once; a new deposit date agreed with the parent (question 7).
- Late fees, interest, blocking a student or a document.
- Debts from before MySchool (F-110).
- Lists and totals over several establishments together (roadmap, "Later"); the home page has one card per establishment.
- Charts by month, comparison between years, forecast.

## Impact on other specs
- **F-105 AC-38 and decision 4:** the person who clicked can cancel their own click for 10 minutes (AC-52), as decided in question 8. All the rest of F-105 stays: "Nouveau paiement" is still there for the other cases.
- **F-105 AC-21:** a deposited cheque cannot be returned until the mark is removed (AC-27).
- **F-105, "What F-105 gives":** deposit slips, a new deposit date and replacing in bulk were named for F-106. They are left out here.
- **F-105 AC-17:** no change; the same amounts are added up for the school.
- **ADR-0023:** its last line (late families need new data) is answered by this feature.
- **ADR-0014 §1b (h):** no change (question 5).

## Decisions (Gate 1, 2026-12-29)

The user approved the spec and every recommendation below.

1. **Who sees the money?** On the home page you decided: only the OWNER. Does this apply here too?
   **Recommend:** the four roles see each family with its amount, because they call the parents and they already see it in F-105. Only the OWNER sees the **totals of the school**, here and on the home page. *Alternative A:* DIRECTOR and ACCOUNTANT see the totals too. *Alternative B:* only the OWNER opens "Impayés". *Consequence:* with B, the secretary cannot call late families from the list. With the recommendation, a person can still add up the lines by hand.
2. **Mark a cheque "Remis à la banque"?**
   **Recommend:** yes, with a date, for several cheques at once, by OWNER, DIRECTOR and ACCOUNTANT, as for "Encaissé". *Alternative:* no mark; a cheque stays in "À déposer" until it is cleared. *Consequence:* without the mark, nobody knows if a cheque is in the drawer or at the bank.
3. **How much on the home page now?**
   **Recommend:** one money card for the OWNER with the current year in four parts (paid, covered, late, to come), and two numbers without amounts for the others. *Alternative:* all the charts of the home page drawn on 2026-12-27. *Consequence:* the charts by month need more totals and new drawings in the current look; they can come later, as their own small feature.
4. **Write down the calls to parents** ("called on 12/12, will pay on 20/12")?
   **Recommend:** not now. First use the list, then decide with a real school. *Alternative:* a date "Relancé le" without text. *Consequence:* until then, two people can call the same family.
5. **Phone of a family that left for another school of the organization?**
   **Recommend:** the former school still does not see it (rule of today). The OWNER sees it and can call. *Alternative:* show the phone while something is late. *Consequence:* the alternative changes an approved privacy rule (ADR-0014).
6. **Print the list, or export it to Excel?**
   **Recommend:** not now. A file with names, phones and debts can be lost or sent to anyone. *Alternative:* a printed page for OWNER, DIRECTOR and ACCOUNTANT. *Consequence:* without it, the calls are made in front of the screen or from a phone.
7. **A parent asks to wait before the deposit?**
   **Recommend:** not in this version. The date written on the cheque stays the only date, and the legal question on post-dated cheques is still open. *Alternative:* a second date, "Déposer à partir du", with who agreed. *Consequence:* the cheque stays in "À déposer", and the office must remember the agreement.
8. **Who can set a month back to "not paid"?** Today only OWNER and DIRECTOR can cancel a payment.
   **Recommend:** they keep this right, and the person who clicked can undo their own click for 10 minutes. The OWNER sees it in "Annulés". *Alternative:* OWNER and DIRECTOR only. *Consequence:* with one-click payments, wrong clicks will happen; with the alternative, the secretary must call the director each time.
9. **One click = cash, with a receipt number?**
   **Recommend:** yes. Every click is a real payment, so the numbers are always right. For another method, open the window. *Alternative:* a simple mark "paid" without a payment. *Consequence:* with the alternative, the money is not in "Caisse du jour", there is no receipt, and two answers exist to "has this family paid?".

Facts to ask a real school:
- Who calls the late families, how often, and from which list today?
- After how many days do they start to call?
- How often do they go to the bank, and with how many cheques each time?
- How do they learn that a cheque was cleared: bank statement, web site, phone call?
