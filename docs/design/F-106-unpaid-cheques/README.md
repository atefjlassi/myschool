# F-106 — Payment table, unpaid list, cheques (UX design)

- **Status:** waiting for the user's approval (Gate 1b), 2026-12-29 · version 2, after a UX review the same day. Spec: [`docs/features/F-106-unpaid-cheques.md`](../../features/F-106-unpaid-cheques.md) (approved 2026-12-29).
- **Screens:** [Claude Design canvas](https://claude.ai/artifact/5e9oSFasJ9nVyb41j5DCuW) (private to the owner), 21 drawings on 5 pages. Those marked "cliquez" really work: play them, then click the circles, the amounts and the cheques. A reload starts again.
- Look of `main` (ADR-0022 to ADR-0025). Names, amounts, banks and numbers are invented. "Today" is 29/12/2026. The family Ben Salah is the example of the spec.

## Flow
```mermaid
flowchart LR
  H["Accueil"] --> T["Paiements: Suivi par classe"]
  H --> U["Impayés"]
  H --> C["Chèques et traites"]
  T -- "circle" --> P["Paid in cash, receipt made"]
  P -- "Annuler" --> N["Not paid, receipt cancelled"]
  T -- "amount" --> W["Window: cheque, part, other months"]
  W -- "cash, transfer" --> P
  W -- "cheque, traite" --> V["Covered"]
  T -- "covered month" --> S["Window: status of the cheque"]
  S --> B["At the bank"] --> E["Cleared: paid / Rejected: due again"]
  U --> F["Call, or Nouveau paiement"]
  C -- "tick several" --> B
```

## Screens
| Drawing | Who | Acceptance criteria |
|---|---|---|
| `Main`, `Tableau-arabe` | all four; totals for OWNER only | AC-45 to 48, 52, 54 to 59, 29 |
| `Classe-entiere` | the table with 26 students, scrolled down | AC-60 |
| `Fenetre-paiement` | all four | AC-49, 50, 54 |
| `Fenetre-cheque`, `Fenetre-cheque-arabe` | all four; status by OWNER, DIRECTOR, ACCOUNTANT | AC-51, 21 to 27 |
| `Fenetre-annuler` | OWNER, DIRECTOR | AC-53 |
| `Tableau-secretaire` | SECRETARY: no totals, status read-only | AC-31, 52, 59 |
| `Impayes`, `Impayes-arabe` | all four; totals for OWNER only | AC-1 to 16 |
| `Cheques`, `Cheques-arabe` | all four; ticks for OWNER, DIRECTOR, ACCOUNTANT | AC-17 to 26 |
| `Accueil`, `Accueil-secretaire` | OWNER; the others | AC-32 to 34 |
| `Etats-vides` | by role | AC-35, 36 |
| `Telephone*`, `Tablette` | all four | AC-41, 60 |

## Choices made while drawing
1. **No new line in the menu.** "Paiements" gets three tabs first: Suivi par classe, Impayés, Chèques et traites. The three tabs of today follow. "Paiements" opens on the table.
2. **Two places to click in each box.** The circle marks the month paid. The amount opens the window. So the click that records money is always on purpose, and it is still one click. On a paid month, both places open the details: **a click never cancels**. A second click on the same circle in less than 0.7 second is ignored.
3. **A month covered by a cheque** has an hourglass instead of the circle: both places open the cheque.
4. **The boxes show whole dinars** when there are no millimes, as the year boxes do today. The windows, totals and messages show 3 decimals.
5. **The state is never shown by the colour alone:** tick, hourglass, warning sign, and a legend.
6. **The green line** at the bottom of a box shows the part already received (ADR-0023).
7. **"Réglés"** in "2 / 5 réglés en décembre" counts paid and covered months.
8. **Status "Reçu, à l'école"** instead of "Reçu, à encaisser": with the new status "Remis à la banque", the old text would fit both.
9. **"Situation"** in Impayés holds two filters of the spec: rejected cheque, former student.
10. **Phone:** one month at a time, chosen in a row of buttons. The window opens from the bottom.
11. **Tablet, and any screen under 1280 px:** three months at a time, with places of 48 px to touch. The full table needs a wide screen and a mouse.
12. **Months and names stay visible** while scrolling. The table has its own scroll area. The row under the mouse, or with the keyboard focus, is highlighted.
13. **Totals on one line**, and the help behind "?". The help is open at the first visit, until "J'ai compris".
14. **Late is strong, the future is quiet.** A late box has a full red border (contrast 6.4 to 1, against 2.1 for a paid box). The months to come are grey.
15. **The main buttons are always visible:** the bar of the ticked cheques stays at the bottom of the screen, and the save button at the bottom of the window.
16. **Blue for information, orange for a real warning:** in the cheque window, only "Rejeté" and "Rendu" are orange.

## Not drawn
- Dark mode: it follows from the colours of the theme; to check while building.
- The choice of a school for a user with several: same field as in "Paiements" today.
- "Chèques et traites" for a SECRETARY: the same list without ticks and without the action bar. No total for the roles other than OWNER.
- "Chèques et traites" on a phone: same cards as Impayés.

All Arabic is **[VERIFY]** with a native speaker.
