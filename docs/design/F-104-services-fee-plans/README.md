# F-104 — Services & fee plans, discounts (UX design)

- **Status:** approved by the product owner, 2026-12-23 (Gate 1b), version 2. Spec: [`docs/features/F-104-services-fee-plans.md`](../../features/F-104-services-fee-plans.md) (approved 2026-12-23).
- **Screens:** open [`prototype.html`](prototype.html) in a browser. The dark bar on top is not part of MySchool: it changes the screen, language, size, role and state. Amounts are calculated with the rules of the spec, so the buttons really work. A reload starts again.
- **Editable canvas (private to the owner):** Claude Design, https://claude.ai/artifact/9VhNJ7tCKZ5hoo3vEGR2XH — 32 frames on four pages: Écrans, Fenêtres, Arabe, Téléphone. Its amounts are fixed; the prototype calculates. If the two differ, ask which one is right.
- **Version 2 (2026-12-23):** 17 improvements after a review, listed below.
- Same shell, colours and components as the approved redesign. Names and amounts are invented. "Today" is 23/12/2026.
- Fonts come from Google Fonts, as in the other mockups.

## Flow

```mermaid
flowchart LR
  T["Tarifs (brouillon)"] --> P["Vérifier et activer"]
  P --> Q{"Price missing?"}
  Q -- yes --> T
  Q -- no --> A["Plan active: installments created"]
  A --> F["Élève: Frais"]
  A -- "change a price" --> C["From which month? Effect in DT"] --> A
  I["Inscription / classe"] -- "level" --> F
  F --> S["Abonnement"]
  F --> R["Remise individuelle, Corriger"]
  F --> L["Changer de classe / Archiver / Changer d'établissement"] --> E["Effect on the fees, confirm"] --> F
  V["Services: Cantine, Transport"] -- "add several" --> F
  L -- "discount reason gone, or past amounts" --> K["À vérifier"] --> F
  M["Famille"] --> F
```

## Screens

| Screen | Who | States | Acceptance criteria |
|---|---|---|---|
| 1 `tarifs` | all four; OWNER, DIRECTOR change | draft, active, none, closed year | AC-1 to 5, 8 to 11, 24, 27 |
| 2 `activer` | OWNER, DIRECTOR | price missing, ready, done | AC-6, 7, 13 |
| 3 `frais` (student tab) | all four; actions by role | normal, plan not active, price missing, archived | AC-14 to 21, 28, 29, 40 |
| 3 dialogs: class, archive, establishment, cancel | roles of F-103 | effect, no effect, refused | AC-31 to 39 |
| 4 `famille` | all four | OWNER sees both children, the others one | AC-16, 27, 42 |
| 5 `service` | all four; ACCOUNTANT reads | list, nobody | AC-21, 22 |
| 6 `verifier` | OWNER, DIRECTOR | list, nothing | AC-30, rule 4 |
| 7 `accueil` | OWNER, DIRECTOR see the two cards | plan to activate, to verify | AC-30 |
| 8 `inscription` | roles of F-102 | price, plan not active, price missing | AC-12, 15 |

## Choices made while drawing

1. **"Tarifs" is in the sidebar for the four roles**, not a tab in Paramètres as the spec says. SECRETARY and ACCOUNTANT must read the prices and cannot open Paramètres.
2. **Amounts are written `252,000 DT`** (Arabic `252,000 د.ت`), with a comma for the millimes.
3. **The student's installments are one line per month.** Opening a month shows each fee, the list price, the discount and "Corriger".
4. **Every dialog that changes money shows the effect in DT before the button.**
5. **Canteen and transport are added after the registration**, in the tab "Frais". The registration form only shows the price.
6. "Annuler l'inscription en classe" is refused in the dialog itself, with the reason and what to do.
7. No word about unpaid or late amounts before F-105 (AC-17).

## Version 2: what changed after the review

1. "Tarifs" and "Services" have a choice of establishment (OWNER) and school year.
2. Changing the automatic discounts of an active plan asks for a start month and shows the difference in DT (AC-10).
3. Removing "Enfant du personnel" keeps the discount and adds the student to "À vérifier" (AC-30).
4. "Arrêter la remise" asks for the month; "Annuler ces échéances" lists them and asks for a confirmation. "Garder" can be undone.
5. Every wrong field has its own message, next to it, and gets the focus.
6. Past months are grouped; the current month is open.
7. The discount is shown once on the student's page.
8. "Remise individuelle" and "Corriger" show the total of the year, before and after.
9. Services: search, class filter, number of students this month.
10. "Même prix pour tous les niveaux" fills every level.
11. Names in "À vérifier" open the student (in the mockup, always Yassine).
12. Closing a dialog with changes asks "Quitter sans enregistrer ?".
13. Phone: the menu opens from the start side, as in the app today.
14. Phone: every button is at least 44 px high.
15. Phone: the fee name stays visible when the price table scrolls.
16. Buttons with the same word have their own name for screen readers; row and column headers are marked.
17. Actions that end or remove something are red: Archiver, Annuler l'inscription, Annuler ces échéances, Arrêter la remise.

## Main texts

| Key | FR | AR **[VERIFY]** |
|---|---|---|
| feePlan.title | Tarifs | التعريفات |
| feePlan.draft / active / closed | Brouillon / Active / Année terminée | مسودة / مفعّلة / سنة منتهية |
| feePlan.review | Vérifier et activer | المراجعة والتفعيل |
| feePlan.missing | Il manque un prix. | هناك سعر ناقص. |
| feePlan.from | Nouveau prix à partir de | السعر الجديد ابتداءً من |
| rhythm | Une fois / Par trimestre / Par mois | مرة واحدة / كل ثلاثي / كل شهر |
| fees.tab | Frais | المعاليم |
| fees.installments | Échéances | الأقساط |
| fees.dueBefore | À payer avant le | الدفع قبل |
| fees.noPrice | Tarif manquant | تعريفة ناقصة |
| fees.effect | Effet sur les frais | الأثر على المعاليم |
| fees.correct | Corriger | تصحيح |
| subscription.add / end | Ajouter un abonnement / Arrêter | إضافة اشتراك / إيقاف |
| subscription.last | Dernier mois facturé | آخر شهر محتسب |
| discount.sibling | Remise fratrie | تخفيض الإخوة |
| discount.staff | Enfant du personnel | ابن أحد الإطارات |
| discount.individual | Remise individuelle | تخفيض فردي |
| reason.hint | Pas d'informations médicales ni privées. | دون معلومات صحية أو خاصة. |
| review.title / empty | À vérifier / Rien à vérifier | للمراجعة / لا شيء للمراجعة |
| family.scopeTotal | Total pour votre établissement | المجموع في مؤسستكم |

The other texts are in the prototype, in both languages.

## Differences in the app (part D)
- "Ajouter un frais" asks the type first, so that a service added later can get its price.
- The two automatic discounts each have their own list of fees, and a choice between % and DT.
- "Modifier" is under the fee name, not in a last column: with nine levels the last column is out of view.
- A fee can be stopped or deleted from its dialog; the mockup did not draw it.
- In an active plan, the effect is calculated by the server for every student, discounts included. The button waits for it.
- Activation says that the plan cannot become a draft again.

## Differences in the app (part E)
- **"À vérifier": "Donner la remise"**, for a family marked by another school. It was added in part C. It asks for the first month; "Ne pas donner" closes the item.
- **Staff mark: no amount in DT before the button.** The server has no preview for it. The window shows the staff discount of the plan, and the new totals appear after saving. This is the only exception to choice 4 (with "Donner la remise", which starts the same discount).
- **"Ajouter des élèves"** has a choice of level or class and "Tout cocher", beside the search by name. There, no effect in DT: the page shows the price of the service.
- **"Arrêter la remise"** is also on the student's page, for every discount. The mockup had it only in "À vérifier".
- **"Saisi par erreur : tout supprimer"** is shown to the SECRETARY too (table "Roles" of the spec). The server refuses when an amount is already due.
- **"Annuler l'inscription en classe"** stays where it was, in "Changer de classe". It is not repeated under the installments.
- **"Archiver"** and "Changer d'établissement" show "Reste dû jusqu'au {date}", because a school can bill per term.
- **A past amount after a change of level** has "Garder l'ancien prix / Appliquer le nouveau prix" instead of "Laisser dû / Annuler".
- With a plan not active, or a price missing, the subscriptions and the amounts that exist stay visible under the message.
- A student enrolled in several school years or schools has one button per year above the fees.
- Family page: the class of each child is beside the name, in the money card. The card "Enfants" is shown only when the fees do not load (ADR-0023).
- Red buttons of the whole app are a little darker (`red-600`): white on `red-500` was hard to read (WCAG AA).

## Added after the review (2026-12-23)
- **Fees of a student who moved:** staff of the old school open a read-only page (`/student-fees/…`) from Services and "À vérifier": name, matricule and what is still due there. The family page has a line "Encore dû à {école}", counted in the total.
- **"Changer de classe":** "Nouveau prix à partir de" starts with "La prochaine période (règle normale)"; every month can be chosen. Fees paid once that are ticked are in the total.
- **Tarifs:** a price or a discount planned for later is written under the current one. Changing the discounts says which planned ones are replaced.
- **Restoring a student** reminds of the subscriptions.
- After "quelqu'un a modifié", the effect is calculated again before the button works.

## Notes for the build
- **Not drawn, same patterns as today:** loading, server error with retry, changed by someone else (`409 resource.conflict`), suspended organization.
- **Drawn as fixed examples:** dates of terms, amount instead of %, the choice student by student at activation, the copy of a plan, the move to another establishment.
- **Accessibility:** a label on every field, focus goes into the dialog and back, Escape closes it, buttons are 44 px high on a phone, the price table scrolls sideways on a phone with its first column fixed, amounts stay left to right in Arabic.
