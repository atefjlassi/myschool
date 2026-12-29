# F-106 — Unpaid dashboard and cheque due-date tracking

- **Release:** R1
- **Status:** spec (2026-12-29), waiting for the user's approval (Gate 1)
- **Modules:** `finance` (late amounts, cheques, totals); `student` (names, classes, phones)
- **Roles:** OWNER, DIRECTOR, ACCOUNTANT, SECRETARY; TEACHER, PARENT, STUDENT none in R1
- **Depends on:** F-102 (families, phones), F-103 (classes), F-104 (installments, due dates), F-105 (payments, cheques, credit)
- **Feeds:** F-110 (opening balances), F-302 (reminders by SMS)

## Why
MySchool already knows what each family owes, but the user must open the families one by one to see it. The owner cannot answer "who is late, by how much, since when?". The cheques have the same problem: they are in a drawer, each with its own date, and a cheque forgotten there looks like money already received. F-106 adds two lists, late families and cheques to deposit, and gives the owner the totals of the school.

## User stories
- As an **owner**, I open MySchool and see how much is late, for how many families, and how much I hold in cheques.
- As an **owner**, I see first the families that owe the most, or those late for the longest time.
- As an **accountant**, I see each morning which cheques must go to the bank, and I mark those I took there.
- As an **accountant**, I mark all the cheques of one bank statement as cleared in one go.
- As a **secretary**, I call the late families of one class, with the phone number and the amount on the same line.
- As a **director**, I see which student is late before I meet the parents.

## Terms
| Term (code) | French | Arabic | Meaning |
|---|---|---|---|
| Late (`late`) | En retard | متأخر | Something is left on an installment and its due date has passed (F-105 AC-16) |
| Unpaid list | Impayés | المبالغ المتأخرة | The families, or students, with a late amount |
| Late since (`lateSince`) | En retard depuis le | متأخر منذ | The oldest due date that is late |
| To come | À venir | قادم | Left to pay, but not late |
| To deposit | À déposer | للإيداع في البنك | A cheque received, whose date has come, not taken to the bank |
| Deposited (`depositedOn`) | Remis à la banque | مودع في البنك | Taken to the bank, answer not known yet |

Arabic **[VERIFY]** with a native speaker. As in F-105, **"cheque" also means traite**, except where the two are named apart.

## What exists, and what is new
| Need | Today | F-106 adds |
|---|---|---|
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
- **By student:** Child 2, 684.000, since 05/10; Child 1, 414.000, since 05/10.
- **Cheques to deposit:** cheque B, 700.000, dated 05/11, 48 days ago.
- **The year of this family:** paid 900.000 + covered 700.000 + late 1 098.000 + to come 3 732.000 = 6 430.000.
- If cheque B is rejected too, the late amount becomes 1 798.000.

## Acceptance criteria

### Who owes what
- **AC-1** Given an establishment, when a user opens "Impayés", then they see one line per family with a late amount there: family name, children with their class, late amount, "En retard depuis le" with the number of days, and what is still to come. A family with nothing late is not in the list.
- **AC-2** An installment is late by the rule of F-105 AC-16: something is left and the due date is before today. Due today is not late. A part covered by a cheque is not late. The day is the day in Tunisia.
- **AC-3** Late amounts of **every** school year count, ended ones included. A line says which part comes from an earlier year.
- **AC-4** Given the user chooses "Par élève", then there is one line per student with a late amount: name, matricule, class, late amount, since when, and the family. The sum of the lines is the same as by family.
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
- **AC-29** The OWNER sees above the list: total late and number of families; total to come; total of the cheques not cleared, with the part "À déposer". With filters, the total of the lines found is shown too.
- **AC-30** Total late = the sum of all the lines, by family or by student. To come = everything left that is not late, all years included.
- **AC-31** DIRECTOR, ACCOUNTANT and SECRETARY see the lines and the numbers of families and cheques, but no total in TND for the school. The server does not send these totals: they are not only hidden on the screen. The sum of the cheques the user has **ticked** is shown to the person who marks them, because it is needed at the bank.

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
- **AC-39** Logs hold no name, phone, amount, search text, cheque number or holder. This also covers errors of the actions on several cheques.
- **AC-40** Marking deposited, removing the mark and marking cleared write one audit event **per cheque**, in the same transaction, with the family as context: ids only. Reading the lists writes none, as for the other lists (F-102 AC-32).
- **AC-41** Every screen works in French and Arabic (RTL), on a computer and on a phone. Names follow the language of the screen, with the other language when one is missing. Amounts have 3 decimals and stay left to right in Arabic, like phones and cheque numbers.
- **AC-42** "Late" and the groups are never shown by the colour alone.
- **AC-43** A suspended organization can read the lists and change nothing.
- **AC-44** With 1,500 students and 15,000 installments, each list and the home card answer in less than 2 seconds.

## Roles
All rights are limited to the user's establishments, except for OWNER.

| Action | OWNER | DIRECTOR | ACCOUNTANT | SECRETARY |
|---|---|---|---|---|
| See late families and students, with their amounts | ✔ | ✔ | ✔ | ✔ |
| See the cheques | ✔ | ✔ | ✔ | ✔ |
| Totals of the school in TND ("Impayés", cheques, home) | ✔ | — | — | — |
| Mark deposited, remove the mark, mark cleared | ✔ | ✔ | ✔ | — |
| Rejected, returned, put back | as in F-105 | as in F-105 | as in F-105 | as in F-105 |

The amount of one family is not new for these roles: F-105 already shows it to the four of them.

## Business rules
1. **One rule for "late"**, that of F-105 AC-16. The lists, the family page and the home page use the same code.
2. **The family owes the money** (ADR-0005). "Par élève" is another view of the same amounts, not a second debt.
3. **Always true:** late + to come = left to pay. Paid + covered + left = charged.
4. **Covered is not paid.** The total of the cheques not cleared is always shown apart (F-105 AC-17).
5. **Deposited is a date, not a new status.** The cheque stays "received", so nothing changes in the balances of F-105. The mark is optional: a cheque can be cleared or rejected without it.
6. **Rejected again:** a cheque sent back to the bank is first "put back" (F-105 AC-22), by OWNER or DIRECTOR.
7. **Money:** `BigDecimal`, TND, scale 3.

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
| Late families of an establishment, with sort and filters | all four |
| Late students, same filters | all four |
| Late installments of one line | existing `getFamilyAccount` if it is enough |
| Cheques by group, with filters and the number in each group | all four |
| Mark several cheques deposited; remove a mark; mark several cleared | OWNER, DIRECTOR, ACCOUNTANT |
| Totals of an establishment, and of its current year | OWNER |
| Numbers without amounts for the home page | all four |

## UI (needs and states; layouts come after approval)
Follows the look on `main` (ADR-0022 to ADR-0025). The place in the menu is proposed with the mockups.

| Screen | Must show | States |
|---|---|---|
| **Impayés** (by family, by student) | Lines, sort, filters, phone, "Nouveau paiement"; totals for the OWNER | AC-35, AC-36, former student, several establishments, error, loading |
| **Chèques et traites** | Four groups, filters, ticked cheques with their sum | empty group, late to deposit, read-only for SECRETARY |
| **Windows** | Deposited (date, warning of AC-22), cleared for several, remove the mark | one cheque changed, wrong date |
| **Home page** | Money card of the OWNER; two numbers for the others | nothing late, prices not active, card not loaded |
| **Payment page** (change) | Deposit date, new line in the history | deposited: "Rendre" refused, with the reason |

Main texts, to complete with the mockups:

| FR | AR **[VERIFY]** |
|---|---|
| Impayés | المبالغ المتأخرة |
| Par famille / Par élève | حسب العائلة / حسب التلميذ |
| En retard depuis le {date} ({n} jours) | متأخر منذ {date} ({n} يوما) |
| Chèques et traites | الصكوك والكمبيالات |
| À déposer / À venir / Remis à la banque / Rejetés | للإيداع / قادمة / مودعة في البنك / مرفوضة |
| Marquer « Remis à la banque » | تسجيل الإيداع في البنك |
| Aucune famille en retard aujourd'hui | لا توجد عائلة متأخرة اليوم |
| Les tarifs ne sont pas activés | التعريفة غير مفعّلة |

## Out of scope
- SMS, e-mail or WhatsApp reminders (F-302); letters to parents.
- Notes about calls and promises to pay (question 4).
- Print and Excel file of the lists (question 6).
- Deposit slip for the bank (bordereau de remise); replacing several cheques at once; a new deposit date agreed with the parent (question 7).
- Late fees, interest, blocking a student or a document.
- Debts from before MySchool (F-110).
- Lists and totals over several establishments together (roadmap, "Later"); the home page has one card per establishment.
- Charts by month, comparison between years, forecast.

## Impact on other specs
- **F-105 AC-21:** a deposited cheque cannot be returned until the mark is removed (AC-27).
- **F-105, "What F-105 gives":** deposit slips, a new deposit date and replacing in bulk were named for F-106. They are left out here.
- **F-105 AC-17:** no change; the same amounts are added up for the school.
- **ADR-0023:** its last line (late families need new data) is answered by this feature.
- **ADR-0014 §1b (h):** no change if question 5 is accepted as recommended.

## Open questions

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

Facts to ask a real school:
- Who calls the late families, how often, and from which list today?
- After how many days do they start to call?
- How often do they go to the bank, and with how many cheques each time?
- How do they learn that a cheque was cleared: bank statement, web site, phone call?
