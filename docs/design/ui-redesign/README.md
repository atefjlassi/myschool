# UI redesign of the existing screens

> **2026-12-28:** the colours, fonts and component styles on this page are replaced by stock shadcn/ui components (ADR-0021) in the school look (ADR-0022). The home page follows ADR-0022 §4. The family page, the student's "Frais" tab, the new payment, the classes page and the search in the top bar follow ADR-0023. The other layouts, the states and the FR/AR copy still apply.

> **2026-12-27:** newer designs were approved on a [Claude Design canvas](https://claude.ai/artifact/LQf3e6TLTYS9QQRk83uCyW) (private to the owner): home page with charts and 12 other screens. Where they differ from this page, the canvas wins. Built so far: colours, title banner, table style and yellow payment buttons (ADR-0020).

- **Status:** design approved screen by screen by the product owner, 2026-12-22. Built: step 1 (shell), step 2 (student page, family page, registration form) step 3 (student list, family list, home) step 4 (settings, setup wizard) and step 5 (classes, F-103; branch `feature/f-103-enrollment`). The rest is not built.
- **Screens:** open [`index.html`](index.html) in a browser (62 screens: desktop, Arabic, phone, other states). They load Outfit and Noto Sans Arabic from Google Fonts; everything else is self-contained.
- **Editable canvas (private to the owner):** https://claude.ai/artifact/GesGowdW8BeZ5rQ4XRo8Nw. If the two differ, export again; the canvas also holds "today" versions and the rejected sidebars A and B.
- **Related:** F-109 (Excel import) has its own design in [`../F-109-excel-import/`](../F-109-excel-import/README.md) and uses the same shell.
- **Builds on:** ADR-0004 (FR/AR, RTL), ADR-0012 (TailAdmin tokens, Base UI). Tokens are unchanged.
- Names, phones and figures are invented sample data.

## 1. Decisions

| Area | Decided |
|---|---|
| Sidebar | Version C: logo on top, icon on every item, collapsible submenus, solid active item, round collapse handle, icon-only collapsed state. Transport and Cantine share the submenu "Services". No Cours, Pré-inscription, Demandes des parents or Messagerie. |
| Menu content | No Comptabilité until a feature needs it. Items of features that are not built are hidden. Élèves and Familles are at the top level, not under "Utilisateurs" (the mockups still show the full menu). |
| Top bar | School name, language switch, user name with role. No notification bell (no notifications exist). The logo moves to the sidebar. |
| Home | Nouvelle inscription, student search, four figures (active students, families, classes, incomplete files), latest registrations, "À compléter". |
| Home during setup | **The owner may leave the wizard and finish later.** Home shows a "Reprendre la configuration" card with the progress and the next step. This replaces the forced redirect of F-101 AC-1 (`shouldRedirectToSetup`). |
| Student list | Tabs with counts (Actifs, À compléter, Archivés, Tous); filters Établissement, Niveau, Classe, Âge, Sexe with removable chips; Classe and Âge columns; the label says what is missing instead of "Incomplet"; Excel import next to Nouvelle inscription. |
| Student page | Class, age, matricule, establishment under the name; family first with call buttons; FR/AR names side by side; tabs Fiche and Historique. |
| Registration | Three numbered steps on one page: main guardian (phone first), student, address. Message when the number is free. Summary beside the form with what is missing and the save button. Optional class. The first guardian is always the main one (changed later on the family page). |
| Families | List names each child with their class, call button, tabs (Avec élèves actifs, À compléter, Sans élève actif), search by guardian or child. Family page: one "…" menu per guardian, a card per child. |
| Settings | Organisation, Établissements and Matricules are sidebar sub-items; one row of tabs inside an establishment; classes grouped by level. |
| Setup wizard | Steps replace the menu and are grouped by establishment, with a progress bar. All levels' classes in one table. Services as tick boxes. |
| School-year dates | **Filled in with the usual Tunisian dates, always editable.** The next establishment starts from the dates of the first one. |

## 2. What each part needs

| Need | For |
|---|---|
| **F-103 (enrollment)**: done, step 5 | Every class shown for a student: list columns and filters (Niveau, Classe), student page, siblings, family children, registration field, students per class in settings |
| API: counts by status, filters by age and gender, filter on missing information | Student list, home |
| API: home figures, latest registrations, incomplete files | Home |
| API: children in the family list, search by child, counts by tab, filter on missing names | Family list |
| API: classes created for several levels in one call: already possible | Wizard, step Classes |
| Default school-year dates kept as **configurable reference data**, not in code. Done: `catalog_school_year`, one entry per school year. 2027-2028 must be added when the ministry publishes it | Wizard, Settings |
| F-109 (import), F-107 (staff invitations) | Import button, wizard's last step |

API changes start in `docs/api/openapi.yaml`.

## 3. Open questions

| # | Question | Recommendation |
|---|---|---|
| 7 | Can an archived student be deleted directly? | No, restore first |
| 10 | "Administration → Classes" and "Paramètres → Classes": who does what? | Administration for daily work, Paramètres to create classes |
| 11 | Payments, marks, absences and the family balance: where? | Tabs on the student page; balance at the top of the family page |

Arabic to confirm by a native speaker **[VERIFY]**: the sidebar labels (لوحة القيادة، المتخلدات، الإطارات…) and all new texts. The glossary still lists two terms for a new registration (ترسيم جديد / تسجيل جديد); the screens use the app's current one, تسجيل جديد.

## 4. Build order (proposal)

Each step is one branch and one PR.

1. **Shell:** sidebar C and top bar. Everything else sits inside them. Frontend only. **Built.** The Settings tabs moved into the sidebar submenu with it; a director has one Settings page, so a plain link.
2. **Student page, family page, registration** without the class. Mostly frontend. **Student page built**, with two differences from the mockup: the class is left out until F-103, and an archived student keeps "Autres actions" (edit, move, delete) next to "Restaurer", pending question 7. **Family page built**, with two differences: a child's card shows the matricule and the establishment instead of the class (F-103) and the age (the API does not return a sibling's birth date); a refused action stays in the guardian's menu, greyed out with its reason. **Registration built**, without the class; "Numéro libre" shows only when the check succeeded, never when it failed; the birth date keeps the browser's date field; the student's last name is not filled in from the guardian's (decided 2026-12-22: it stays empty).
3. **Student and family lists, home.** **Built** (F-102 AC-19a…AC-20b, AC-37), with these differences:
   - class and level (column, filters) wait for F-103; the "Importer depuis Excel" button waits for F-109;
   - the student list shows the guardian's name above the phone (approved 2026-12-22, with the age groups and the same home for every role in its own establishment);
   - a family's children in another establishment are counted ("+ 1 dans un autre établissement"), not named (AC-28);
   - home greets with the full name (the account has no separate first name) and an owner with an unfinished setup still goes to the wizard until step 4.
4. **Settings and wizard**, with leaving the wizard and default dates. **Built** (F-101 AC-1a, AC-3a, AC-3b, AC-7a, AC-8a, AC-13), with these differences:
   - term dates follow the published 2026-2027 calendar, confirmed by the product owner, not the examples of the mockup; they are stored per school year, and a year without a calendar gets empty terms;
   - the number of students per class waits for F-103; Excel import (F-109) and staff invitations (F-107) are shown as "Bientôt";
   - the school year label stays an editable field;
   - in Settings, the labels of a level are still editable, folded under the table; the matricule width stays 4 to 8 digits;
   - an establishment is edited and deleted from its overview page, not from its card.
5. **F-103** (spec first), then add the class everywhere listed in §2. **Built** ([screens](../F-103-enrollment/README.md)), with these differences:
   - the class page searches with a button, as on the home page, so that it works on a slow computer;
   - with next year already prepared, the student page has one "Changer de classe" per year;
   - "Changer d'établissement" also asks for the level and class of the new establishment (AC-12).
6. **F-109** Excel import. **Built** ([screens](../F-109-excel-import/index-v2.html)), with these differences:
   - both phones can be corrected on the line; a phone already known shows "Déjà dans MySchool";
   - the file and check steps are one page, the report another.
