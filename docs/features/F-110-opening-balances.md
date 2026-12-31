# F-110 — Opening balances for mid-year onboarding

- **Release:** R1
- **Status:** approved (Gate 1, 2026-12-31), with the eight decisions at the end · screens drawn on a [Claude Design canvas](https://claude.ai/artifact/95EMYxGJoiaW3eHxRRckU3), waiting for approval (Gate 1b)
- **Modules:** `finance`; `student` (names and classes, read only); `shared` (Excel)
- **Roles:** OWNER, DIRECTOR (write); SECRETARY, ACCOUNTANT (see the result on the existing pages); TEACHER, PARENT, STUDENT none
- **Builds on:** F-103 (classes), F-104 (prices, first month billed), F-105 (payments, credit), F-106 (payment table, "Impayés"), F-109 (reading of Excel files)

From the user: the need ("opening balances"), the five decisions at the end, and the content of the Excel file: the previous months, with the amount paid by each student. The rest is a proposal.

## Why
A school can start with MySchool in January. Some families still owe money for the months before. Others have already paid months that are still to come. MySchool knows neither, so its lists are wrong from the first day. The owner must be able to enter these amounts once, and then see exactly who owes what.

**Success:** on the first day, "Impayés" shows the same families and the same amounts as the school's own list.

**It fails if:** a month is counted twice, a family is called for money it has already paid, or old money appears in today's cash.

## What exists, and what is missing
Checked in the code on 2026-12-31.

| Situation of the family | Today | Missing |
|---|---|---|
| Owes nothing, paid nothing ahead | Works. The prices have a first month billed ("Facturer à partir de", F-104 AC-5). With January, nothing is charged for September to December | Nothing |
| **Still owes money from before** | No place to enter it. Payments and "Impayés" only know the amounts created by the prices | **Yes** |
| **Already paid months that are to come** | Only as a normal payment. It gets a new receipt number, and cash is added to today's "Caisse du jour", although no money came in today | **Yes** |
| Gave cheques that are still in the drawer | "Nouveau paiement" records them, and "Chèques et traites" follows them. A new receipt is created | See decision 3 |
| One student starts later than the others | Works: first month of the student (F-104 AC-14) | Nothing |
| Registration fee of the year | When billing starts later in the year, it is not charged to students already enrolled (F-104). If it is not paid, it is a debt from before | Covered by the first missing case |
| Excel import | Reads names, phones, sex, address and birth date. It ignores the payment columns (F-109) | **Yes:** a file with the amounts paid (decision 4) |

So three things are missing: **a debt from before**, **money paid ahead**, and **a file** to enter them for many students.

**A trap that exists today:** the first month billed is September by default, and it cannot be changed once the prices are active. A school that starts in January and forgets it sees September to December late for everybody. AC-14 asks the question before activation.

## Approaches

| | A. One balance per student (**chosen**) | B. Month by month | C. Excel file |
|---|---|---|---|
| How | Billing starts in January. For each student who is not up to date, type one amount: still owed, or paid ahead | Billing starts in September. In the table by class, mark each old month "paid before MySchool" | Same result as A, with the amounts read from the school's file |
| Typing | Only the students who are not up to date | Every student, for every month since September | Little, but the file must be checked |
| Debts of last year | Yes | No | Yes |
| Detail of the old months | No, one total | Yes | No |
| Risk | The school must calculate the total itself | Old prices and discounts must be exactly right in MySchool | A line matched to the wrong child |
| Size | Small | Medium | A, plus the file: medium |

**Chosen by the user (2026-12-31): A, by hand and with an Excel file (C).** Both give the same result: one balance per student. The file holds the months, and MySchool calculates the balance from them. The price of A: the yearly figures on the home page start in January, not in September.

## Terms
| Term (code) | French | Arabic | Meaning |
|---|---|---|---|
| Opening balance (`OpeningBalance`) | Solde d'ouverture | الرصيد الافتتاحي | What one student still owed, or had paid ahead, when billing started in MySchool |
| Still owed | Reste dû | باقٍ للدفع **[VERIFY]** | Debt from before the first month billed |
| Paid ahead | Payé d'avance | مدفوع مسبقا **[VERIFY]** | Money received before MySchool, for months billed in MySchool |

"First month billed" is "Facturer à partir de" (F-104 AC-5). The new terms go in the glossary once this spec is approved.

## Example
Billing starts in **January 2027**. Tuition is 280.000 per month, due on the 5th, January to June. The amounts are invented.

| Student | Family | Situation | Typed |
|---|---|---|---|
| Child 1 | X | November and December not paid | Reste dû **560.000** |
| Child 2 | X | Up to date | nothing |
| Child 3 | Y | Paid until March | Payé d'avance **840.000** |

**The same with the Excel file.** MySchool fills in the names and "À payer par mois"; the school types the rest.

| Matricule | Élève | À payer par mois | Sept. | Oct. | Nov. | Déc. | Autre reste dû | Payé d'avance | Result |
|---|---|---|---|---|---|---|---|---|---|
| 001 | Child 1 | 280 | 280 | 280 | | | | | 4 × 280 − 560 = **reste dû 560.000** |
| 002 | Child 2 | 280 | 280 | 280 | 280 | 280 | | | **up to date** |
| 003 | Child 3 | 280 | 280 | 280 | 280 | 280 | | 840 | **payé d'avance 840.000** |

**On 4 January:**
- "Impayés" shows one family: X, late 560.000.
- For child 3, January, February and March are paid. April to June are left: 840.000.
- The year 2026-2027 on the home page: charged 5 040.000 = paid 840.000 + to come 4 200.000. The 560.000 is on the line of the debts from before.
- "Caisse du jour" is empty. No receipt number was used.

**The same day, family X gives 840.000 in cash.** MySchool proposes the oldest first: 560.000 for the opening balance, then 280.000 for January of child 1. One normal receipt is printed. Family X is not late any more and has 3 080.000 left to pay.

## Acceptance criteria

### Enter the balances
- **AC-1** Given an establishment whose prices are active, when OWNER or DIRECTOR opens "Soldes d'ouverture" and chooses a class (or "Sans classe"), then they see its students, with two empty fields for each: "Reste dû" and "Payé d'avance". The page says which months are concerned: "Avant janvier 2027".
- **AC-2** Given the user fills some rows and saves, then these rows are saved, all or none. Empty rows change nothing: an empty row means "up to date".
- **AC-3** A row has one amount at most, "Reste dû" or "Payé d'avance", above 0.000 with 3 decimals at most. When both exist, the school types the difference.
- **AC-4** Given a double click, or two users on the same student, then one balance exists and the second user is told (`409 resource.conflict`).
- **AC-5** Given the prices are not active, then the page says why it is closed, with a link to "Tarifs". Without prices, MySchool cannot know which months are paid ahead.

### Excel file
- **AC-23** Given the prices are active, when OWNER or DIRECTOR downloads the file for the school or for one class, then it has one line per student with matricule, name, class and "À payer par mois" already filled in, one empty column per month before the first month billed, and the columns "Autre reste dû" and "Payé d'avance". The titles are in the language of the screen.
- **AC-24** "À payer par mois" is what this student pays for the first month billed: monthly fees, services and discounts included. The school can change it in the file, for example when the old price was different.
- **AC-25** The school types in each month the money **really received**: cash, transfers and cheques already cleared. A cheque still in the drawer is not typed: the month stays unpaid, then the cheque is recorded with "Nouveau paiement" and covers it. The file and the page say so, because typing both would count the cheque twice. An empty month means nothing was received. A dash (`-`) means the month does not count for this student, for example before they arrived. "Autre reste dû" is for the rest: registration fee, term fees, last year.
- **AC-26** Given the file is sent back, then MySchool calculates for each student: "À payer par mois" × the months that count, plus "Autre reste dû", less everything paid. Above zero it is "Reste dû", below zero it is "Payé d'avance", and zero is up to date.
- **AC-27** Nothing is saved before the user sees the result: one line per student with the calculation, the balance, and the lines to check. A balance can be changed there, and a line can be left out. "Enregistrer" saves all the chosen lines or none.
- **AC-28** Students are found by their matricule. A line is "À vérifier" and not saved until it is corrected or left out when: the matricule is unknown in this school or written twice, the name is not the one of this matricule, or an amount cannot be read.
- **AC-29** A line where no month and no other amount is filled in is never left out silently, because it can be a family that paid nothing. These students are shown apart, and the user chooses for each one, or for all: "À jour" or "Rien payé". Nothing is saved while one of them has no answer.
- **AC-30** Given a student already has a balance, then the line shows the old and the new one, and it is left out unless the user ticks it. It then **replaces** the old one. So the same file sent twice never counts twice.
- **AC-31** The file is an `.xlsx` of 5 MB and 3 000 lines at most. A file without the columns of the model, or made for another first month billed, is refused with a clear message. The file is not stored on the server (ADR-0016). Its download writes an audit event, because it holds names of minors.
- **AC-32** 1 500 students are calculated in less than 10 seconds and saved in less than 30.

### Still owed
- **AC-6** Given a "Reste dû" is saved, then the family owes it like any other amount. It is on the student page and the family page, in "Impayés", in the column "Avant" of the payment table, and in the totals of the OWNER. Everywhere it is named "Solde d'ouverture".
- **AC-7** It is late at once: its due date is the day before the first month billed.
- **AC-8** Given a payment, then the opening balance is proposed first, because it is the oldest. It can be paid in parts, by cash, cheque, traite or transfer. The receipt is a normal F-105 receipt with the line "Solde d'ouverture".
- **AC-9** On the home page it is with the late amounts of earlier years, not in the four parts of the current year.

### Paid ahead
- **AC-10** Given a "Payé d'avance" is saved, then it pays the months of this student at once, oldest first. The user sees which months before saving. What is left over becomes credit of the family (F-105 AC-24).
- **AC-11** It creates **no receipt** and is **not** in "Caisse du jour". On the student page, the family page and in the details of the month it says "Payé avant MySchool", with who typed it and when.
- **AC-12** After that it follows the rules of money already received: it counts as paid, and when a student leaves, the choice "keep or release" and the refund work as in F-105 (AC-27, AC-30).

### Correct a mistake
- **AC-13** OWNER or DIRECTOR can change or remove a balance on the same page. The first amount stays in the history, with who and when. For a "Reste dû" already paid in part, the rules of F-105 AC-33 apply. A "Payé d'avance" cannot go below what was refunded (`409 payment.refunded`).

### Two questions that make the choice clear
- **AC-14** Given the prices are a draft and at least one month of the school year has passed, when the user opens the page before activation, then it asks "Depuis quand MySchool doit-il facturer ?": from a chosen month, or from the first month of the year. Each answer says what happens to the past months. No answer is chosen in advance, and activation asks for one. The page says that this cannot change after activation. The figures follow the answer. When no month has passed, the question is not shown.
- **AC-33** Given the prices were just activated with a first month billed later than the first month of the year, then the page "La grille est active" asks "Et avant janvier ?" with three choices: "Ne rien saisir", "Saisir à la main", "Fichier Excel". It says that without this MySchool does not know the old debts and the months paid ahead. "Ne rien saisir" saves nothing and goes to "Tarifs". The button "Soldes d'ouverture" stays on "Tarifs", so the user can do it later.

### The student changes
- **AC-15** A change of price, discount, level or class never changes an opening balance. An archive or a move to another establishment leaves the debt due where it was entered.
- **AC-16** Given a student moves to another family, then the debt goes with the student, and the money paid ahead stays with the family that paid, as in F-104 AC-36 and F-105 AC-35.
- **AC-17** Given a student has an opening balance, then cancelling the enrollment or undoing the import is refused (`409 enrollment.inUse`) until the balance is removed.

### Access, isolation, audit
- **AC-18** Only OWNER and DIRECTOR can write, in their own establishments. SECRETARY and ACCOUNTANT get `403` on the page and see the amounts on the existing pages. Another establishment answers as in ADR-0014.
- **AC-19** Tenant isolation: another organization can read or change nothing. One foreign student in a request refuses the whole request.
- **AC-20** Each balance created, changed or removed writes one audit event in the same transaction, without name or amount. No name or amount in logs.
- **AC-21** Everything works in French and Arabic (RTL) and on a phone. A suspended organization can read and change nothing.
- **AC-22** Any total in TND on the page is shown and sent to the OWNER only (F-106 AC-31).

## Business rules
1. **Money:** `BigDecimal`, TND, scale 3.
2. **No month twice.** "Reste dû" is for the time **before** the first month billed. "Payé d'avance" is for the months **after**. The page says so with the name of the month.
3. **The amount is per student,** because schools keep their list per student. The family still owes the total (ADR-0005). A debt known only for the whole family is typed on one child.
4. **Order of work.** Classes, prices, then canteen and transport students, then the file: without the services, "À payer par mois" is too low. The page says so. The cheques still in the drawer are recorded after the balances.
5. **One balance per student and establishment.** The page stays open after the first day, because a mistake is often found later. The history shows who changed what.
6. **Why SECRETARY and ACCOUNTANT cannot write:** they receive money. "Payé d'avance" makes a month paid without a receipt and without cash, so it could hide money taken today. F-104 has the same rule for lowering an amount.
7. **A school that starts in September** can use the page too, for debts of last year.
8. **The months of the file are not kept.** They are used to calculate the balance. MySchool keeps the balance only, and the school keeps its file.

### To check with a professional before the first sale
- **[VERIFY with an accountant]** Does money received before MySchool need anything more than the old receipt? May a cheque that already has an old receipt get a new one (decision 3)?
- **[VERIFY with counsel]** Is there a time limit to ask for an old debt? MySchool gives no advice about it.

## Data
Tenant-owned, RLS, composite tenant keys, audit columns, module `finance`, `NUMERIC(12,3)`. The architect designs the tables.

| Need | Fields | PII |
|---|---|---|
| Debt from before | student, establishment, amount, due date, history of changes | link between a minor and an amount |
| Money paid ahead | same money as a payment, marked "before MySchool": family, student, amount, who, when | same |

**For the architect:**
- **Debt.** Every read of F-105 and F-106 goes through `installment` (`DueStore`, `FamilyAccounts`, `SharingPlanner`), and `payment_allocation` can only point to it. Compare a special row in `installment` with the second target that F-105 planned. Today `fee_id`, `offered_level_id` and `period_key` are required there. The first way looks smaller.
- **Column "Avant".** `DueStore` and `PaymentGridRows` find old debts by their school year. An opening balance must be there even when no earlier school year exists in MySchool.
- **Money paid ahead.** A payment always creates a receipt, checked by a trigger. "Caisse du jour" and the cancellations of the day read all payments. Both need an exception for this source.
- **`PaymentDates.earliest`** does not apply to this source.
- **Same page, both amounts:** keep the lock order of F-105, for a class typed by hand and for a whole school with the file.
- **Excel file.** The reader exists (`shared.excel`). The model of F-109 is written by the frontend; here it holds the students of the school, so choose where to write it. The library that writes files (`fastexcel`) is in `backend/pom.xml` for tests only: using it in the application changes its scope, to approve at Gate 2.

## API (needs; the architect designs paths and schemas in `openapi.yaml`)
| Need | Roles |
|---|---|
| Students of a class with their opening balance | OWNER, DIRECTOR |
| Effect before saving: months paid by each "Payé d'avance", and the credit | OWNER, DIRECTOR |
| Save the rows that changed: create, change, remove | OWNER, DIRECTOR |
| Download the Excel file; send it and get the calculated rows | OWNER, DIRECTOR |
| Existing answers (student and family fees, payments, table, "Impayés"): say that an amount is an opening balance | as today |

## UI (needs; drawings on a Claude Design canvas after approval)
| Screen | Must show | States |
|---|---|---|
| **Soldes d'ouverture** (new, opened from "Tarifs") | Class, months concerned, one row per student, months paid by the amount, "Enregistrer" | prices not active, empty class, nothing typed, refused, saved |
| **Excel file** (new, opened from "Soldes d'ouverture") | Download, send, check, save | wrong file, lines to check, balance already there, saved |
| **Activation of the prices** (changes) | The question of AC-14, then the one of AC-33 | no past month, no answer yet |
| **Existing pages** (small change) | The name "Solde d'ouverture" and the mark "Payé avant MySchool" | — |

Rules added by the design review (user, 2026-12-31):
- The save bar stays visible on the class page and on the Excel check. "Enregistrer" is never disabled because something is missing: a click shows what to fix, with links to the rows.
- Leaving the page or changing class with unsaved amounts asks first.
- An error is written on the row of the student. The typed values stay.
- After an Excel save, the students left out are listed by name, each with an action.
- Entering the past is a choice, never an obligation: the two questions of AC-14 and AC-33 replace a warning and a message on "Tarifs".
- The list of classes shows the number of balances of each class.

## Out of scope
- Showing the old months in MySchool. The school's own Excel file, with its own columns (decision 5).
- Old payments one by one, old receipts, a statement of the old year.
- Changing the first month billed for the whole school after activation.
- A payment plan for an old debt (several dates).
- Debts of students who left before MySchool and are not in it.

## Impact on other specs
- **F-105, "What F-106 and F-110 will use":** it planned the money paid before as credit. Here it pays the months at once and only the rest is credit. With credit only, the months would look unpaid until someone uses it, and the one-click payment of F-106 would be stopped for these families (F-106 AC-54).
- **F-106:** "debts from before MySchool are not in these lists" ends. The column "Avant" and the home line of earlier years also hold the opening balances.

## Decisions (user, 2026-12-31)
1. **What is entered:** one amount per student, still owed or paid ahead. *Not chosen:* each old month kept in MySchool.
2. **Who:** OWNER and DIRECTOR only. *Not chosen:* SECRETARY and ACCOUNTANT too.
3. **Cheques from before, still in the drawer:** "Nouveau paiement", as today, with a new receipt number. *Not chosen:* entered here, without a receipt.
4. **By hand and with Excel,** in this feature. The file has the previous months and the amount paid by each student.
5. **The Excel file is downloaded from MySchool,** with the students and their price already filled in (AC-23 to AC-32). *Not chosen:* the school's own file, sent as it is.
6. **Review before the screens:** in the file, "paid" means money really received, and a cheque in the drawer is recorded after (AC-25). *Not chosen:* a column for these cheques. An empty line asks for an answer (AC-29).
7. **Built in two parts, one pull request:** by hand first, then the Excel file.
8. **The choice is asked in two simple questions** (AC-14, AC-33): since when to charge, then what to do with the months before. *Not chosen:* a warning before activation and a message on "Tarifs".
