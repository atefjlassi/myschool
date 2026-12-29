# Future improvements

Ideas from the manual tests: the application works as specified, but could do more. What does not work as specified goes in [bugs.md](../testing/bugs.md). An idea becomes work only after its rules are written in a feature spec and approved.

**Status:** `idea` → `approved` → `built` → `done` (with the pull request).

| ID | Title | Feature | Added | Size | Status |
|---|---|---|---|---|---|
| [IMP-001](#imp-001--reactivate-an-archived-organization) | Reactivate an archived organization | F-004 | 2026-12-25 | small | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-002](#imp-002--delete-an-organization) | Delete an organization | F-004, F-005 | 2026-12-25 | large | idea |
| [IMP-003](#imp-003--settings-save-a-change-from-its-own-row) | Settings: save a change from its own row | F-101 | 2026-12-28 | medium | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-004](#imp-004--block-the-sign-in-after-5-wrong-passwords) | Block the sign-in after 5 wrong passwords | F-007 | 2026-12-28 | small | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-005](#imp-005--choose-the-language-with-flags) | Choose the language with flags | F-002, F-007 | 2026-12-28 | small | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-006](#imp-006--show-the-result-of-every-action-in-a-toast) | Show the result of every action in a toast | all screens | 2026-12-28 | medium | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-007](#imp-007--families-inside-élèves-without-their-own-menu) | Families inside "Élèves", without their own menu | F-102 | 2026-12-29 | medium | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-008](#imp-008--excel-import-a-column-for-the-birth-date) | Excel import: a column for the birth date | F-109 | 2026-12-29 | medium | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-009](#imp-009--prices-a-different-window-for-each-discount) | Prices: a different window for each discount | F-104 | 2026-12-29 | small | built ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [IMP-010](#imp-010--dark-green-menu-joined-to-the-page) | Dark green menu, joined to the page | all screens | 2026-12-29 | small | built ([#39](https://github.com/atefjlassi/myschool/pull/39)) |

> Drawings approved on 2026-12-29: [six improvements](https://claude.ai/artifact/PzSAjHTWfrSrSXw2hPL7y6). Choices: IMP-001 comes back "Suspendue"; IMP-005 flag with a short text; IMP-006 with `sonner` (ADR-0024).

---

## IMP-001 — Reactivate an archived organization

**As:** platform administrator

**Today:** archiving is final. An organization can go from suspended to archived, and never back (F-004 AC-7). Its data is kept (AC-9).

**Wanted:** reactivate an archived organization, and find its data and its users again.

**To decide**
- The new status: `SUSPENDED` first (safer: check the subscription dates, then activate) or directly `ACTIVE`. Suggestion: `SUSPENDED`, which already leads to `ACTIVE`.

**Notes**
- Change AC-7 and the allowed changes in `OrganizationStatus`, plus the button and its confirmation in the console. The change of status is already in the audit log.
- Check what happens to invitations that were waiting when the organization was archived.

## IMP-002 — Delete an organization

**As:** platform administrator

**Today:** no deletion exists.

**Wanted:** delete an organization from the console.

**To decide**
- **What may be deleted, and when.** Payments and receipts may have to be kept for some years: [VERIFY] with an accountant. Data of children, right to erasure and maximum time of storage: [VERIFY] with counsel (law 2004-63, INPDP).
- Empty organization (created by mistake) or organization with students and payments: two different cases. Suggestion: start with the empty one, which is simple and has little legal risk.
- Before a full deletion: an export for the school, a waiting time during which it can be cancelled, and a strong confirmation (type the name).

**Notes**
- Suggestion: only an `ARCHIVED` organization can be deleted.
- Must cover all the tables of the tenant, the Keycloak accounts that belong to no other organization, and the backups.
- Payments are never deleted today (ADR-0019) and the audit log cannot be changed (ADR-0010, retention planned in F-005): a full deletion needs a new ADR.

## IMP-003 — Settings: save a change from its own row

**As:** owner · **Found in:** MT-F101-06, "Settings after setup"

**Today**

| Table | How a change is saved |
|---|---|
| "Niveaux" (levels to open) | Only with "Enregistrer" at the bottom of the page: the user must scroll |
| "Niveaux" → table of the labels (closed section) | "Enregistrer" already appears in the row that was changed |
| "Classes", "Services" | "Modifier" in the row opens a window with its own save button |

The column of the buttons has no visible title in these tables.

**Wanted:** every table of the settings has a visible column "Action". A change can be saved in its own row, without scrolling. The button that saves everything stays.

**Suggestion**
- "Niveaux": as soon as a row is changed, show "Enregistrer" and "Annuler" in this row, and mark the row as not saved.
- Keep the button at the bottom always visible while something is not saved, with the number of changes. Useful to change many levels at once.
- "Classes" and "Services": only the title of the column is missing. Keep "Modifier".
- Leaving the page with unsaved changes asks for a confirmation.

**To decide**
- When one row is saved, the changes of the other rows stay on the screen, not saved. Suggestion: yes.
- The first setup (wizard) keeps its single "Suivant" button. Suggestion: yes, settings only.

**Notes**
- `LevelsPicker.tsx` sends the whole selection (`saveOfferedLevels`). Saving one row must not send the unsaved ticks of the other rows, and must keep the confirmation when a level has classes.
- `OfferedLevelsTable.tsx` already saves one row: same behaviour to reuse.
- Screens in French and Arabic, computer and phone, to approve before the code. Then update MT-F101-06.

## IMP-004 — Block the sign-in after 5 wrong passwords

**As:** everyone who signs in · **Found in:** MT-F007-02 · **Number of tries chosen by the user on 2026-12-28**

**Today:** the protection is on, with the default values of Keycloak 26.8.2: an account is blocked for 1 minute after 30 wrong passwords, or after 2 in less than 1 second.

**Wanted:** blocked for 1 minute after **5** wrong passwords, then longer if the wrong tries continue (15 minutes at most, as today).

**Notes**
- `docker/keycloak/myschool-realm.json`: `"failureFactor": 5`. Write the other values too (`waitIncrementSeconds` 60, `maxFailureWaitSeconds` 900), so that a new version of Keycloak cannot change them.
- The realm file is read only when the realm is created: an existing Keycloak needs the change by hand, or a new start from zero.
- The message does not change: never "account blocked", never a number of minutes (F-007 AC-10). F-007 says "Keycloak's default thresholds": update that line.
- Anyone who knows an e-mail can block that account for a few minutes. Accepted: the block is short and never permanent.
- Rewrite step 3 of MT-F007-02: five wrong passwords, then the right one is refused; after one minute it works. Today this step needs two tries in less than 1 second, which is not possible by hand.
- Check that the automatic tests do not send more than 4 wrong passwords for the same user.

## IMP-005 — Choose the language with flags

**As:** everyone · **Found in:** MT-F007-05

**Today:** the language is chosen with words. The login pages show "Français | العربية"; inside the platform, one button shows the name of the other language.

**Wanted:** the flag of France for French and the flag of Tunisia for Arabic, instead of the words: on the login pages and inside the platform.

**To decide with the screens**
- Flags alone (as asked), or flag + short text ("FR", "ع"). Suggestion: flag + short text. A flag shows a country, not a language, and the two flags are small on a phone.
- Inside the platform: one button with the flag of the **other** language (as the word today), or the two flags with the current one marked. Suggestion: the two flags, as on the login pages: one flag alone does not say if it is the current language or the next one.

**Notes**
- Places: `LanguageSwitcher.tsx` (header, and the invitation pages through `InvitationFrame.tsx`) and `docker/keycloak/themes/myschool/login/template.ftl` (all the login pages). The same pictures in both.
- Use SVG pictures kept in the project, not emoji: Windows shows "FR" and "TN" instead of the emoji flags.
- Keep the name of the language for screen readers and as a tooltip, `lang` on each one, and `aria-current` on the current one. Touch size of 44 px.
- Changes F-007 AC-4 (text of the switch) and MT-F007-05. The automatic tests that look for "Français" or "العربية" must still find the accessible name.
- Screens in French and Arabic, computer and phone, to approve before the code.

## IMP-006 — Show the result of every action in a toast

**As:** every user, on every screen · **Found in:** MT-F007-05, step 5 (asked for the language change first, then for every action)

**Today:** an error after an action is written in the page. If the user has scrolled, the message can be out of the screen. Example: Keycloak is down and the user changes the language; the header shows "Le service d'identité est indisponible. Réessayez dans quelques instants."

**Wanted:** every error after an action (save, delete, send, change the language…) shows a toast: a small message above the page, always visible, with the same text as today. **A success and a warning show a toast too** (decided by the user on 2026-12-28).

**Suggestion: what goes where**

| Result | Toast | In the page |
|---|---|---|
| Success (saved, sent, deleted…) | the message, for 4 seconds | nothing more, except when there is something to do next (see below) |
| Warning after an action: it is done, but something needs attention (for example a payment saved while the tax ID is missing) | the message, until it is closed | the link to correct it, when there is one |
| Warning about a state (subscription that expires, "À compléter", archived student…) or before an action (confirmation) | none | the banner or the window, as today: it must stay visible |
| General error (service down, no right, changed by another person…) | the message | nothing more |
| A field is wrong | "Corrigez les champs…" | the message stays next to each field, and the page goes to the first one |
| Error in an open window (dialog) | the message, above the window | nothing more; the window stays open and keeps what was typed |
| The user must decide (for example "ce niveau a des classes") | none | the window with the choices, as today |
| The page itself cannot be shown | none | the error page, as today |

- An error or warning toast stays until it is closed. At most 3 at the same time, and the same message is not repeated.
- One colour and one icon for each kind: success green, warning orange, error red. Never the colour alone.
- A success that gives something to do next stays in the page too: after a payment (print the receipt), after an import (the report), after an invitation (the link to copy).
- A success toast stays longer while the mouse or the keyboard is on it.

**Notes**
- The project has no toast yet: add the shadcn/ui one (`sonner`). It is a new dependency, to approve (`package-lock.json` changes).
- Most errors go through two shared components, `FormFeedback.tsx` (12 files) and `ActionErrorMessage.tsx` (23 files). Other places write their own `role="alert"`: about 39 files to read one by one.
- Accessibility: read by screen readers, reachable and closable with the keyboard, no time limit on errors, on the correct side in Arabic, does not cover the main button on a phone.
- No name, amount or phone number in a toast that is not already in the message of today.
- The login pages belong to Keycloak: their messages stay in the page.
- Many automatic tests look for the message in the page: update them, and MT-F007-05 step 5.
- Suggested order: the shared component with the language change (with IMP-005), then the other screens one group at a time.

## IMP-007 — Families inside "Élèves", without their own menu

**As:** owner, director, secretary, accountant · **Direction chosen by the user on 2026-12-29**, from the [mockups](https://claude.ai/artifact/MdqSbG7zmyPtkKZaMe6SWQ) ("Variante : un bouton près du titre")

**Today:** the menu has "Élèves" and "Familles", and the two lists look almost the same. The student search finds the phone of a parent, but not the name.

**Wanted**
- "Familles" leaves the menu.
- On "Élèves", a small button next to the title opens the families: "Familles", with the number of families "À compléter".
- The list of families stays as it is today (search, three tabs, children of each family), with "Élèves › Familles" at the top to go back. "Élèves" stays marked in the menu.
- The page of one family does not change.
- The student search also finds a parent by name, in French or Arabic.
- Each student row has a link to the family.

**Not chosen:** a large card above the list (it pushes the list down by 86 px on a computer and 140 px on a phone, on every visit), and a switch "Élèves | Familles".

**To decide**
- The button when no family is "À compléter". Suggestion: "Familles" alone, without a number.
- Families without an active student may still owe money. They are in the tab "Sans élève actif", one click after the button. Suggestion: enough for now; the list of late families belongs to F-106.

**Notes**
- The mockups show the button in French only (computer and phone). Draw it in Arabic too, and approve the screens before the code.
- F-102: add the rules (AC-19, AC-20 and the search), and update the line "Nav: Families" of the glossary.
- Contract first: a row of the student list (`StudentListItem`) has no family today. Add its id, for the link.
- `StudentSearchService.java`: the search by the name of a parent keeps the scope of the user (AC-28).
- The number on the button needs one more request on "Élèves". If it fails, show the button without the number.
- Keep the address `/families`: links from the home page, the payments and the fees go there. Change `nav-items.ts`, and keep the colour of the section for the title.
- On a phone, the link to the family makes some rows taller (44 px to touch).
- New Arabic text for the search hint: "اسم التلميذ أو الولي أو المعرف أو الهاتف" [VERIFY].
- Update the automatic tests that open "Familles" from the menu, and MT-F102-01 and MT-F102-01b.

## IMP-008 — Excel import: a column for the birth date

**As:** owner, director, secretary

**Today:** the model to download has four columns: name, address, sex, phone. The import reads only these four; a column with the birth date is ignored. After the import, every student is "À compléter" because the birth date is missing, and it must be typed one by one.

**Wanted:** the model has a column "تاريخ الولادة" (birth date), and the import reads it.

**Suggestion**
- The column is optional: a file without it, or a student without a date, is imported as today.
- Accepted: a real Excel date, or text day/month/year (`05/09/2018`, `5-9-2018`). Never month/day.
- The date is shown on the check page and can be corrected there. An unreadable date, a date in the future or more than 30 years ago is shown to correct (same limits as F-102 AC-7).

**To decide**
- An unreadable date blocks the saving until it is corrected or emptied (as for a phone). Suggestion: yes.

**Notes**
- The model alone is not enough: also `StudentSheet.java` (header and its spellings: تاريخ الولادة, تاريخ الميلاد), `docs/api/openapi.yaml` (preview and saved student), the check page, and `template.ts` (column formatted as a date, right to left).
- Excel stores a date as a number: `SheetReader.java` returns numbers as text today, so it must recognise the date format. Test also the files of the 1904 calendar (old Mac).
- With the date, a possible duplicate can be recognised better (same name and same birth date, F-102 AC-10).
- F-109 lists the birth date as "out of scope": change it, with new criteria. The birth date of a child is personal data: never in the logs.
- Arabic header [VERIFY] with a school. Update MT-F109-01.

## IMP-009 — Prices: a different window for each discount

**As:** owner, director · **Page:** "Tarifs" (`/fee-plan`)

**Today:** "Modifier" on "Remise fratrie" and "Modifier" on "Remise personnel" open the same window, with the fields of both discounts. The user does not know which one is being changed.

**Wanted:** two different windows, each with its own title, explanation and fields.

| Window | Fields |
|---|---|
| "Remise fratrie" | 2nd child, 3rd child, 4th child and more (% or DT); the fees concerned |
| "Remise personnel" | one value for the children of the staff (% or DT); the fees concerned; a reminder that the family must be marked "Enfant du personnel" |

Both keep the start month and the effect before confirming, when the prices are already active.

**Notes**
- `RulesDialog.tsx` is opened for both (`FeePlanView.tsx`): give it the type of discount, and show only its part.
- **Trap:** the two discounts are saved together, in one set per start month. The window must send the other discount unchanged, for the chosen month. If a later change is already planned, it is replaced, for **both** discounts: say it clearly in the warning, or save each discount separately (then the API changes).
- The rule stays: only the better discount applies to a fee (F-104 AC-29). Say it in both windows.
- Screens in French and Arabic, computer and phone, to approve before the code. Update MT-F104-01, MT-F104-02 and MT-F104-09.

## IMP-010 — Dark green menu, joined to the page

**As:** every user, on every screen · **Screens approved by the user on 2026-12-29:** example B of the [mockups](https://claude.ai/artifact/BVSrPN4cgcFkMTiUNUz5xE)

**Today:** the menu is light. The current page has a pale green ground, and each icon sits on a small square in the colour of its section.

**Wanted**
- The menu has the dark green of the chalkboard. The top bar stays light.
- The current page is a light tab joined to the page, with round corners.
- Each icon is a line in the light colour of its section, like coloured chalk, without the square. On the current page it takes the dark colour of its section.
- Small menu (icons only): same look, with the name in a tooltip.
- Phone: same colours in the panel. The current page is a light block with round corners, not joined to the page.
- Arabic: the same, mirrored.
- The order of the items, their names and the pages do not change.

**Not chosen:** A, the menu and the top bar in one dark frame (too much dark, above all next to the chalkboard of the home page), and C, a separate panel with a yellow line.

**Also approved**
- Dark mode: the menu keeps the green of the chalkboard in dark mode (`--board`), a little lighter than the page. The tab takes the dark colour of the page, and its icon the light colour of its section.
- "Paramètres" open on a computer: the tab is on the page of the submenu, not on "Paramètres".
- The menu of the first setup (wizard) becomes dark too, so that the user sees the same app after the setup. It is not drawn: show a picture of it before the pull request.

**Notes**
- Drawn already: "Élèves" in French, Arabic and dark mode, the small menu, the phone menu, "Tableau de bord" in light and dark, and "Paramètres" open. The top bar of the mockups shows the language in words; keep the flags of IMP-005.
- Changes ADR-0022 (values of the theme, and the look of the section icon in the menu): write a new ADR. The squares stay in the pages, for example in "L'école" on the home page.
- `globals.css`: the `--sidebar-*` colours, light and dark. The setup wizard (`WizardSidebar.tsx`) uses the same colours.
- `NavHighlight.tsx` slides one ground behind the items: it must become the tab with its two curves, and still work with "reduce motion", in Arabic, and when the submenu opens.
- `SectionIcon.tsx` is used in the pages too: add a version for the menu, do not change the one of today.
- Add the new pairs of colours to `theme-contrast.test.ts` (4.5:1 for texts, 3:1 for icons). The mark of the keyboard focus must be visible on the dark green.
- The current page is never shown by the colour alone: keep the tab, the bold text and `aria-current`.
- Update MT-F002-03 ("current item, gray ground") and MT-F102-01d.
