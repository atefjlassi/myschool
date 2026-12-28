# F-105 — Payments and family receipts (UX design)

- **Status:** approved by the user, 2026-12-23 (Gate 1b). Spec: [`docs/features/F-105-payments-receipts.md`](../../features/F-105-payments-receipts.md) (approved 2026-12-23).
- **Screens:** open [`prototype.html`](prototype.html) in a browser. The dark bar on top is not part of MySchool: it changes the screen, state, day, role, language and size. Amounts are calculated with the rules of the spec, so the buttons really work. A reload, a new "Day" or a new "State" starts again.
- Same shell, colours and components as F-104, version 2. Names, amounts, bank numbers and the tax ID are invented. Fonts come from Google Fonts, as in the other mockups.

## The example of the spec, and "today"
The family Ben Salah is the example of the spec: Meriem is Child 1, Yassine is Child 2. No total is typed: the page plays the story with the same functions as the buttons. The bar has a choice **Day**:

| Day | What happened | Family page |
|---|---|---|
| 20/09, before | nothing paid yet | left 6 430,000 |
| 20/09, after | 900 cash + cheque A 622 + cheque B 700 | paid 900,000 · covered 1 322,000 · left 4 208,000 |
| 08/10 | cheque A rejected | paid 900,000 · covered 700,000 · left 4 830,000 |
| 12/10 | 622 in cash, new receipt | paid 1 522,000 · covered 700,000 · left 4 208,000 |
| **23/12, today** (default) | cheque A **not** replaced, cheque B still not cashed | paid 900,000 · covered 700,000 · left 4 830,000 |

So the numbers of the spec stay true today. To type the example yourself: screen 2, state "Example of the spec".

## Flow

```mermaid
flowchart LR
  L["Paiements"] --> N["Nouveau paiement: find the family"]
  M["Famille / Élève: Frais"] --> F
  N --> F["Means + proposed sharing"]
  F -- "wrong field, date, too high" --> F
  F --> Q{"Possible duplicate?"}
  Q -- "yes: go back" --> F
  Q -- "no, or confirmed" --> C{"Changed by someone else?"}
  C -- "yes: new proposal" --> F
  C -- no --> S["Enregistré: Imprimer le reçu"]
  S --> R["Receipt FR or AR"]
  S --> P["Payment page"]
  L --> P
  P -- "OWNER, DIRECTOR, ACCOUNTANT" --> K["Encaissé / Rejeté"] --> P
  P -- "OWNER, DIRECTOR" --> X["Rendre, Remettre, Annuler, Rembourser"] --> P
  P --> R
  L --> D["Caisse du jour"] --> P
  A["Archiver / Classe / Établissement"] -- "months already paid" --> G{"Role?"}
  G -- "OWNER, DIRECTOR" --> H["Garder / Libérer / Plus tard"]
  G -- SECRETARY --> V["À vérifier"]
  H -- "Plus tard" --> V
```

## Screens

| Screen | Who | States | Acceptance criteria |
|---|---|---|---|
| 1 `paiements` | all four | list, cancelled and refunds, no result, no payment yet | AC-40 |
| 2 `nouveau` | all four | find; usual case; several cheques; sharing by hand; too high; credit; plan not active; nothing to pay; former student; duplicate; changed by someone else; date refused; tax ID missing | AC-1 to 15, 24, 25, 51 |
| 3 `apres` | all four | normal, tax ID missing, Arabic name missing | AC-41, 47, 51, 52 |
| 4 `paiement` | all four; actions by role | live, one cheque rejected, cancelled, refund made | AC-18 to 23, 37 to 39 |
| 5 dialogs (from 2, 4 and family) | roles of the spec | cleared, rejected, returned, put back, cancel, use credit, undo, refund, cancel refund; refused with the reason | AC-19 to 27, 38, 39 |
| 6 `recu` | all four | original, Duplicata, Annulé, cheque rejected, simple, long, no tax ID, Arabic refused | AC-42 to 52 |
| 7 `caisse` | all four; SECRETARY own payments | today, past day, empty day | AC-53 to 56 |
| 8a `frais` (student tab) | all four; actions of F-103 | cheque rejected, all paid, nothing paid; dialogs archive, level, move | AC-16, 17, 30, 31 |
| 8b `famille` | all four | another establishment, credit, refund | AC-17, 24 to 27 |
| 8c `verifier` | OWNER, DIRECTOR | list, nothing | AC-31 |
| 8d `autres` | roles of today | price change with paid months kept; tax ID or Arabic name missing | AC-29, 51, 52 |

## Data on the screens (for the architect)

| Screen | Entered | Shown |
|---|---|---|
| Nouveau paiement | payer *, date *; per means: amount *, bank * and number * (cheque), date * (cheque, traite, transfer), reference * (transfer), holder or signer, bank and number of a traite; sharing per installment | family, children, matricule, left, due today, credit; per installment: due date, fee, what is left. Former student: only name, matricule, amounts, guardians' names |
| Paiements | search (name, matricule, receipt number), from, to, method, status, person | date, number, family, methods, status, person, amount |
| Payment page | — | means with status, date and reason; sharing per means; use of credit; refunds; history |
| Dialogs | date *, reason *; refund: amount *, method * | paid, covered, left and credit, before and after; installments due again |
| Caisse du jour | day | per person and method; net cash; refunds; cancellations |

\* required. Amounts: 1 to 3 decimals, comma or point.

## Choices made while drawing

1. **"Caisse du jour" is a tab of "Paiements"**, beside "Annulés et remboursements". No new line in the sidebar.
2. **The usual case takes four actions:** find the family, click it, type the amount, press Enter. The button repeats the amount.
3. **"Tout le dû à ce jour"** fills the cash field with what is due up to today. It is a shortcut, not a rule.
4. **"Ajouter un autre chèque"** copies the bank and takes the next month. The amount and the number stay empty, because they must be read on the paper.
5. Under each cheque: "Couvre : octobre (Meriem 212,000, Yassine 342,000)…". It changes while you type.
6. **"Modifier" the sharing** opens one field per installment. "Revenir à la proposition" goes back.
7. **Every dialog that moves money shows paid, covered, left and credit, before and after.** Rejected, returned and cancelled also list what is due again, with its label.
8. **Archive, level, move:** three choices: Garder, Libérer, Décider plus tard. "Plus tard" is selected first, so nobody releases money by mistake.
9. **The student's tab has one box per month** (ADR-0023; before: one line per month, with the past months folded). The state of the month uses the rule of AC-16 on the sum of the month. The oldest late month is open first.
   The same boxes are on the family page, one row per child, and on screen 2, where they fill in while the amount is typed.
10. **Status of a payment in the list** is the most urgent one: Annulé, rejeté, rendu, à encaisser, encaissé.
11. **Family in two schools:** the OWNER chooses the school first. The four totals on top are for one school; a small table shows both.
12. In the dialogs, the way out is "Fermer", not "Annuler", because "Annuler" here means cancelling money.
13. Leaving "Nouveau paiement" with typed amounts asks first, like the dialogs.

## The receipt
- Black on white and readable without colour. A4, two copies, dashed line to cut. More than 7 lines of means or 11 lines of fees: one page per copy.
- The empty place before the school's name is for the logo.
- The number, the payer, the total in figures (in a box) and in words come first. Then the means on one side and the fees on the other.
- A small line says "Exemplaire de la famille" or "Exemplaire de l'école". The rest of the two copies is the same.
- "DUPLICATA" and "ANNULÉ" are words in a frame, beside the title. "ANNULÉ" is also written across the page.
- A rejected cheque has "REJETÉ le 08/10/2026" under its own line. The total does not change: it is what was received that day.
- Amount in words, French: "deux cents dinars" but "deux cent dix", "quatre-vingts" but "quatre-vingt-un", "mille" without "un". Arabic: دينار واحد، ديناران، ثلاثة دنانير، أحد عشر دينارا، مائة دينار، مائتا دينار.
- "Imprimer" prints only the paper.

## Main texts

| Key | FR | AR **[VERIFY]** |
|---|---|---|
| nav.payments | Paiements | الدفوعات |
| payment.new | Nouveau paiement | دفع جديد |
| payment.tabs | Annulés et remboursements / Caisse du jour | الملغاة والاسترجاعات / صندوق اليوم |
| payment.search | Chercher une famille ou un élève | البحث عن عائلة أو تلميذ |
| payment.former | Ancien élève | تلميذ سابق |
| payment.gives | Ce que la famille donne | ما تدفعه العائلة |
| payment.dueToday | Tout le dû à ce jour | كل المطلوب إلى اليوم |
| means | Espèces / Chèque / Traite / Virement | نقدا / صك / كمبيالة / تحويل بنكي |
| means.addCheque | Ajouter un autre chèque | إضافة صك آخر |
| means.covers | Couvre | يغطي |
| sharing.proposed / changed | Répartition proposée / modifiée | التوزيع المقترح / المعدّل |
| sharing.creditMade | Avoir créé pour la famille | رصيد دائن جديد للعائلة |
| sharing.over | Plus que le reste de cette échéance. | أكثر من الباقي في هذا القسط. |
| sharing.sum | La répartition dépasse le montant reçu. Baissez une ligne. | التوزيع أكبر من المبلغ المقبوض. خفّضوا أحد السطور. |
| payment.duplicate | Ce paiement existe peut-être déjà | قد يكون هذا الدفع مسجّلا من قبل |
| payment.conflict | Quelqu'un vient d'enregistrer un paiement pour cette famille. | سجّل شخص آخر دفعا لهذه العائلة منذ قليل. |
| payment.dateOld | Date trop ancienne pour votre rôle. | التاريخ قديم جدا حسب صلاحياتكم. |
| receipt.print | Imprimer le reçu en français / en arabe | طباعة الوصل بالفرنسية / بالعربية |
| label | Payé / Couvert par chèque / Couvert par traite / En retard / Partiel / À venir | مدفوع / مغطى بصك / مغطى بكمبيالة / متأخر / جزئي / قادم |
| cheque.status | Reçu, à encaisser / Encaissé / Rejeté / Rendu à la famille | في انتظار الاستخلاص / مستخلص / مرفوض / مُرجع إلى العائلة |
| cheque.back | Remettre en « reçu » | إرجاع إلى «في الانتظار» |
| balance | Payé / Couvert, pas encore encaissé / Reste à payer / Avoir | المدفوع / مغطى، لم يُستخلص بعد / الباقي للدفع / الرصيد الدائن |
| credit.use / refund | Utiliser l'avoir / Rembourser l'avoir | استعمال الرصيد / استرجاع الرصيد |
| payment.cancel | Annuler le paiement | إلغاء الدفع |
| payment.samePerson | Enregistré et annulé par la même personne | سجّله وألغاه نفس الشخص |
| desk.net | Espèces nettes du jour | صافي النقد لليوم |
| paid.keep / release / later | Garder / Libérer / Décider plus tard | إبقاء / تحرير / اتخاذ القرار لاحقا |
| receipt.title | REÇU DE PAIEMENT | وصل خلاص |
| receipt.reserve | Chèques et traites : sous réserve d'encaissement. | الصكوك والكمبيالات: بشرط الاستخلاص الفعلي. |
| receipt.duplicate / cancelled | DUPLICATA / ANNULÉ | نسخة ثانية / ملغى |

The other texts are in the prototype, in both languages. All Arabic needs a native speaker.

## Questions, answered at Gate 1b (2026-12-23)
The user accepted the four recommendations. They are now in the spec (AC-16, 46, 55, 56).

1. **Label with a cheque and a traite on the same installment.** The spec has one label for each. *Drawn and recommended:* "Couvert par chèque et traite".
2. **A refund cancelled on another day.** AC-54 and AC-55 do not say how it counts in the cash desk. *Drawn and recommended:* on the day it is cancelled, its cash comes back into the net amount.
3. **SECRETARY and the net cash.** If the director cancels her payment, is it taken off her net amount? *Drawn and recommended:* yes. Refunds are not shown to her, because she cannot make one.
4. **"Exemplaire de la famille / de l'école".** The spec says the copies are identical. *Recommended:* accept this one small line.

## Notes for the build
- **Not drawn, same patterns as today:** loading, server error with retry, suspended organization (read only), pages of a long list, and "Corriger" with the amount already paid (AC-33). For "Utiliser l'avoir", the amount can be changed; changing each installment uses the same fields as "Nouveau paiement".
- **Simplified in the mockup:** the move shows only the effect in the old school; "Paramètres" shows only the two fields that change; the bank is a free field with suggestions.
- **Accessibility:** a label on every field, the message next to it, focus on the first wrong field. Focus goes into a dialog and back, Escape closes it. A dialog with changes asks first. Buttons with the same word have their own name ("Rejeté : Chèque 1204582"). Status is always a word, never only a colour. Buttons are 44 px high on a phone. After saving, the focus is on "Imprimer".
- On a phone, the receipt first shows the whole page; "Agrandir" shows it in real size.
