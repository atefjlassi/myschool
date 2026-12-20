# F-102 — Families, students & guardians (UX design)

- **Status:** design draft, 2026-12-19, for user approval (Gate 1b). Built from the approved spec `docs/features/F-102-families-students-guardians.md` and its "Decisions (Gate 1, 2026-12-19)".
- **Prototype:** `docs/design/F-102-families-students/prototype.html`. One self-contained file with no network access. Toolbar: page, state, role (OWNER / DIRECTOR / SECRETARY / ACCOUNTANT), "organisation suspendue", FR/AR, desktop / mobile 375 px. Every state listed in §3 can be selected there, and the main flows are clickable (search, register, phone → "add to this family", duplicate confirm, archive, restore, move, delete, guardians, matricule settings).
- **Builds on:** F-002 (roles), F-004 (suspended banner, soft plan limit), F-101 (establishments, Settings tabs, `EstablishmentForm` bilingual fields, `WarningCallout`, `InUseDialog`), ADR-0004 (FR/AR, RTL, Latin digits), ADR-0012 (TailAdmin tokens, Base UI), ADR-0014 (establishment scope).
- **Prototype sample data:** organization "Groupe scolaire Les Oliviers" with two establishments: E1 "École primaire Les Oliviers – Ariana" and E2 "Collège Les Oliviers – Ennasr". The DIRECTOR, SECRETARY and ACCOUNTANT roles are scoped to E1. Matricules run 00001…00012, and the next one is 00013. All names and phones are invented.

## 0. Constraints this design respects

- **Only what the spec collects.** Student: names FR/AR, birth date, gender, notes, establishment, matricule, status and archive data. Guardian: names FR/AR, relationship, phone, email, primary flag. Family: one address text. There is no photo, CIN, birth place, nationality, medical field, document upload or export button anywhere.
- **Out of scope stays out.** There are no class or level columns or filters (F-103), no balance or fees (F-104/F-105), no family merge, no per-child relationship, no pick-up authorizations and no printable list. The Excel import button is shown disabled with "Bientôt" (F-109).
- **Existing patterns reused:**
  - app shell: sidebar items, header, suspended banner (`TenantBanners`)
  - `SubNav` tabs (detail pages: "Fiche | Historique"; Settings: new "Matricules" tab)
  - TailAdmin `Table` (scrolls horizontally, `rounded-xl` border)
  - `Badge` light colours
  - `WarningCallout` (amber, non-blocking) for "incomplete for documents"
  - `FormFeedback` (error alert, "Corrigez les champs signalés…", "Enregistré.")
  - `FieldText` (label + "(facultatif)" + hint + translated field error)
  - FR/AR inputs side by side with `dir`/`lang` as in `EstablishmentForm`
  - add/edit forms in a `Dialog` (`sm:max-w-2xl`, as `EstablishmentsManager`)
  - confirmation dialogs with a destructive button
  - `InUseDialog` ("cannot delete → offer the alternative")
  - existing error copy: `resource.conflict`, `server.error`, `auth.forbidden`, `organization.suspended`
- **New patterns, said explicitly:**
  1. **Full-page form** for the new registration (not a wizard, not a dialog): one page, sections, sticky action bar. A wizard would slow the secretary down, and a dialog is too small for 1–4 guardians plus a student.
  2. **"More actions" dropdown** on the student detail. It uses the existing `dropdown-menu.tsx` component, not used on a page before.
  3. **Live lookup callout** under the phone field (AC-8).
  4. **Active sidebar item.** `NavList` has no current-page style today. The prototype marks the current item with `aria-current="page"` (`brand-50` background). This is a small shell improvement. Frontend-dev may skip it.
  5. **"Name only in the other script" tag**, a small outlined tag in list cells (AC-19 "visibly marked").

## 1. Flow

The same pages serve every staff role. The role decides the scope and which actions show:

- **SECRETARY:** her establishment(s); writes.
- **DIRECTOR:** his establishment(s); writes plus restore, move, delete, matricule change and Historique.
- **OWNER:** all establishments; everything, plus change of establishment and Settings → Matricules.
- **ACCOUNTANT:** read-only, no Historique.

In a suspended organization, every role reads only.

```mermaid
flowchart TD
  NAV["Sidebar: Élèves / Familles<br/>(OWNER, DIRECTOR, SECRETARY, ACCOUNTANT)"] --> LIST
  NAV --> FLIST

  subgraph Students["Élèves"]
    LIST["Student list<br/>search · status · establishment*"]
    LIST -- "no student at all" --> EMPTY["Empty: Nouvelle inscription /<br/>Importer depuis Excel (Bientôt)"]
    LIST -- "search, no match" --> NORES["No result: clear / search archived"]
    LIST -- "load fails" --> LERR["Error + Réessayer"] --> LIST
    LIST -- "OWNER and active > planMaxStudents" --> PLAN["Soft plan-limit notice (non-blocking)"]
    LIST -- "row / name" --> SD
    LIST -- "Nouvelle inscription<br/>(writers, not suspended)" --> REG
    EMPTY --> REG
  end

  subgraph Registration["Nouvelle inscription (SECRETARY, DIRECTOR, OWNER)"]
    REG["Form: Tuteur 1 (phone first) … Tuteur 4,<br/>Adresse, Élève"]
    REG -- "phone typed (valid)" --> LOOK{"Phone known<br/>in organization?"}
    LOOK -- "no" --> REG
    LOOK -- "yes" --> KNOWN["Callout: 'Ce numéro appartient à la Famille X'<br/>children (out-of-scope = name + establishment)"]
    KNOWN -- "Ajouter l'élève à cette famille" --> SIB["Sibling mode: family read-only,<br/>student section only"]
    KNOWN -- "Ce n'est pas cette famille" --> HINT["Hint: one phone = one guardian<br/>(save would fail 409 guardian.phoneInUse)"] --> REG
    SIB -- "Saisir plutôt une nouvelle famille" --> REG
    REG -- "Enregistrer" --> VAL{"Field errors?<br/>AC-3…AC-7, matricule"}
    SIB -- "Enregistrer l'élève" --> VAL
    VAL -- "yes" --> ERRS["Error summary + field errors<br/>(typed values kept)"] --> REG
    VAL -- "no" --> DUP{"409 student.possibleDuplicate?"}
    DUP -- "yes" --> DUPD["Dialog 'Doublon possible'<br/>matches (matricule, names, establishment)"]
    DUPD -- "Revenir au formulaire" --> REG
    DUPD -- "Ouvrir sa fiche" --> SD
    DUPD -- "Ce n'est pas le même enfant : enregistrer<br/>(confirmDuplicate=true)" --> SAVE
    DUP -- "no" --> SAVE["Saving…"]
    SAVE -- "500 / network" --> SERR["Error alert, values kept"] --> REG
    SAVE -- "409 guardian.phoneInUse / student.matriculeInUse" --> ERRS
    SAVE -- "201" --> SD
  end

  subgraph Student["Fiche élève"]
    SD["Student detail: identity, family block,<br/>siblings, status, incomplete warning"]
    SD -- "id of another establishment / tenant" --> NF["404 'Élève introuvable'"]
    SD -- "Modifier (writers)" --> ED["Edit dialog"] -- "409 resource.conflict" --> EDC["Conflict alert → Recharger"] --> ED
    ED -- "saved" --> SD
    SD -- "Archiver (writers, active)" --> AR["Archive dialog: date, motif"] -- "ok" --> SDA["Archived banner"]
    SDA -- "Restaurer (OWNER, DIRECTOR)" --> RS["Confirm"] --> SD
    SD -- "Changer de famille (OWNER, DIRECTOR)" --> MV["Move dialog: search family"] -- "no match" --> MV
    MV -- "Déplacer" --> SD
    SD -- "Changer d'établissement (OWNER)" --> ES["Dialog"] -- "409 student.inUse" --> ES
    ES -- "ok" --> SD
    SD -- "Supprimer (OWNER, DIRECTOR)" --> DEL["Confirm delete"]
    DEL -- "409 student.inUse" --> INUSE["'Suppression impossible' → Archiver"] --> AR
    DEL -- "204" --> LIST
    SD -- "Historique tab (OWNER, DIRECTOR)" --> HIST["Events newest first, paginated"]
    SD -- "Ajouter un frère / une sœur (writers)" --> SIB
    SD -- "Ouvrir la fiche famille" --> FD
  end

  subgraph Families["Familles"]
    FLIST["Family list: search guardian name / phone"] -- "row" --> FD
    FLIST -- "no family / no result" --> FEMPTY["Empty / no result"]
    FD["Family detail: guardians (n/4), children,<br/>address, Historique (OWNER, DIRECTOR)"]
    FD -- "Ajouter un tuteur (< 4)" --> GD["Guardian dialog"] -- "409 guardian.phoneInUse" --> GD
    FD -- "Rendre principal (has phone)" --> PR["Confirm"] --> FD
    FD -- "Retirer (not primary)" --> RM["Confirm"] --> FD
    FD -- "primary removed by race → 409 guardian.cannotRemovePrimary" --> FD
    FD -- "Modifier l'adresse" --> AD["Address dialog"] --> FD
    FD -- "Supprimer la famille (OWNER/DIRECTOR, 0 student)" --> FDEL["Confirm"] -- "409 family.inUse" --> FD
    FDEL -- "204" --> FLIST
    FD -- "child in scope" --> SD
  end

  SET["Paramètres → Matricules (OWNER only)<br/>prefix, width, preview"] -- "invalid prefix" --> SET
  SET -- "saved" --> SET
```

`*` The establishment filter and column show only for users with two or more establishments (the OWNER in the sample data).

## 2. Navigation, routes and layout

| Route (proposal) | Screen | Roles |
|---|---|---|
| `/students` | Student list | OWNER, DIRECTOR, SECRETARY, ACCOUNTANT |
| `/students/new` (`?familyId=` for a sibling) | New registration / new student in a family | OWNER, DIRECTOR, SECRETARY |
| `/students/{id}` (`?tab=history`) | Student detail, Historique tab | all four (Historique: OWNER, DIRECTOR) |
| `/families` | Family list | all four |
| `/families/{id}` (`?tab=history`) | Family detail | all four (Historique: OWNER, DIRECTOR) |
| `/settings/matricules` | Settings → Matricules | OWNER |

- **Sidebar:** the `students` placeholder becomes a real link ("Élèves" / "التلاميذ"). A new item "Familles" / "العائلات" sits right below it (Q1). Nav roles: OWNER, DIRECTOR, SECRETARY, ACCOUNTANT.
- **Settings:** a third tab "Matricules" / "المعرفات" after "Organisation" and "Établissements", for the OWNER only.
- **Desktop first, usable at 375 px.**
  - Below 768 px the sidebar becomes the existing `MobileNav` sheet.
  - The two-column detail layouts stack.
  - Form grids become one column, and each FR or AR name pair goes to one column under 420 px.
  - The list hides the establishment and phone columns, and the phone moves under the name.
  - Dialogs become bottom sheets with full-width buttons.
  - Touch targets are 44 px.

## 3. Screen inventory

Conventions for every screen:

- **Name display.**
  - Lists sort by last name in the UI language (AC-17) and show "Nom Prénom" (`Ben Salah Yassine` / `بن صالح ياسين`).
  - Titles show the natural order (`Yassine Ben Salah` / `ياسين بن صالح`), with the other script on a second line.
  - Each name span carries its own `lang` and `dir`.
- **Fallback.** When the UI-language script is missing, the other script shows with an outlined tag "en arabe" / "بالفرنسية" (AC-19).
- **Phones** show left-to-right as `+216 98 123 456`. Foreign numbers show as stored in E.164 (`+33612345678`, Q9). On detail pages they are `tel:` links.
- **Matricules** are `dir="ltr"`, `tabular-nums`.
- **Dates:**
  - plain dates use the app convention (`formatPlainDate`, long style): "14 mars 2016" / "14 مارس 2016"
  - history time stamps use `formatDateTime` (Tunis time): "18/12/2026 16:05"
  - digits are Latin in both languages
- **Read-only** (ACCOUNTANT, or any role when the organization is suspended): every write button is **absent**, not disabled. A gray "Consultation seule" badge with a lock icon sits next to the page title. The suspended banner of the shell explains why (Q19).

### 3.1 Student list (`/students`)

- **Purpose:** find a child in seconds (phone call at the desk) and start a registration.
- **Who:**
  - SECRETARY and DIRECTOR: students of their establishment(s), with no establishment column or filter when they have only one.
  - OWNER: every establishment, plus the establishment column and filter.
  - ACCOUNTANT: same scope rule, read-only, no "Nouvelle inscription".
- **Entry:** sidebar "Élèves"; back links from detail pages; after a delete.
- **Layout:**
  - title "Élèves" with "Nouvelle inscription" at the end
  - filters row: search (with label), "Statut" (Actifs by default / Archivés / Tous), "Établissement" (when the user has 2+ establishments)
  - table
  - pager "1–25 sur 132" with Précédent / Suivant
- **Columns (AC-19):**
  - Matricule
  - Élève: name in the UI language, a fallback tag when needed, an "Archivé" badge (when the filter is Tous), an "Incomplet" warning badge with icon (screen-reader text "Fiche incomplète pour les documents officiels"), and the other-script name on a second line
  - Établissement (OWNER, or 2+ establishments)
  - Téléphone du tuteur principal
  - The whole row opens the detail. The name is the real link, for keyboard and screen readers.
- **Search (AC-18):**
  - starts at 2 characters, with a hint under the box when only 1 is typed
  - debounced about 300 ms
  - the URL keeps `q`, `status`, `establishmentId` and `page`, so Back returns to the same result
  - the phone search accepts spaces ("98 12") and the UI strips non-digits before sending (gap G9)
- **States:**

| State | What shows |
|---|---|
| loading | Six skeleton rows (`aria-busy`). Filters stay usable. |
| filled | Table and pager. |
| first use (no student at all, any filter) | Dashed empty card: icon, "Aucun élève pour le moment". Writers see "Inscrivez votre premier élève avec ses parents, ou importez votre liste depuis Excel.", the primary button "Nouvelle inscription" and the outline button "Importer depuis Excel" (disabled, with a "Bientôt" badge, F-109). The OWNER also sees the link "Paramètres → Matricules". ACCOUNTANT and suspended users see "Les élèves apparaîtront ici dès qu'ils seront inscrits par le secrétariat." with no buttons. Filters are hidden. |
| no result | "Aucun élève trouvé" + "Aucun résultat pour « q ». Essayez le nom dans l'autre langue, le matricule ou 4 chiffres du téléphone." + "Effacer la recherche" + (when status = Actifs) "Chercher aussi parmi les archivés" (sets status Tous). |
| archived filter on | Gray note above the table: "Élèves archivés : ils gardent leur matricule et ne sont plus comptés comme actifs." Rows carry the "Archivé" badge. |
| plan limit exceeded (OWNER only, AC-36) | Amber callout above the filters, `role="status"`, never blocking. |
| error | Red callout "Impossible de charger la liste des élèves." + "Réessayer". |
| read-only | No "Nouvelle inscription"; "Consultation seule" badge. |

### 3.2 Family list (`/families`)

- **Purpose:** find a billing account by a parent's name or phone (accountant follow-up, AC-20).
- **Who:** all four roles. The scope rule applies: a family is visible when one of its students is in scope. A family with **no student at all** is visible to the OWNER only (gap G6).
- **Columns:**
  - Famille: "Famille {last name of the primary guardian}" (link)
  - Tuteur principal: name in both scripts and the relationship
  - Téléphone
  - Enfants actifs (count)
- **Actions:** search (guardian name FR/AR or ≥ 4 phone digits); "Nouvelle inscription" (writers). There is no "new family" button, because a family is always created with its first student.
- **States:** loading, filled, empty ("Aucune famille pour le moment" + "Une famille est créée avec la première inscription de ses enfants." + "Nouvelle inscription" for writers), no result, error (same pattern as 3.1), read-only.

### 3.3 New registration (`/students/new`)

- **Purpose:** create family + 1–4 guardians + first student atomically, in under two minutes (AC-1, AC-2).
- **Who:**
  - SECRETARY, DIRECTOR and OWNER.
  - ACCOUNTANT: 403 page "Accès refusé".
  - Suspended organization: the page shows only "Votre organisation est suspendue : consultation seule, les inscriptions sont bloquées." with a link back to the list.
- **Entry:** "Nouvelle inscription" (list, family list, empty state).
- **Layout** (max 1040 px wide, sections as cards, sticky bottom bar "Annuler" / "Enregistrer l'inscription"):
  1. **Tuteurs.** The intro says "Commencez par le téléphone : si la famille est déjà connue, MySchool vous la propose." Each guardian card holds, in this order (Q2):
     - `Téléphone`: `type=tel`, `dir=ltr`, `inputmode=tel`; the hint gives the Tunisian and foreign formats; "(facultatif)" for a non-primary guardian
     - `Lien de parenté` (select)
     - names: an "En français" pair (Nom, Prénom), then an "En arabe" pair (Nom, Prénom), side by side, with AR inputs `dir="rtl" lang="ar"` whatever the UI language
     - `E-mail` (facultatif)
     - the radio "Tuteur principal" with the help "Payeur sur les reçus. Son téléphone est obligatoire."

     Guardian 1 is primary by default. "Ajouter un tuteur" adds a card, up to 4; at 4 the button is replaced by the note "4 tuteurs au maximum par famille.". Cards 2–4 have "Retirer ce tuteur".
  2. **Adresse du foyer** (facultatif, textarea, counter 0/300, `dir="auto"`) (Q3).
  3. **Élève:**
     - the names help "Nom et prénom en français, en arabe, ou les deux. Les deux sont nécessaires pour les documents officiels."
     - the FR pair, then the AR pair
     - `Date de naissance` (facultatif, native date input, `dir=ltr`)
     - `Sexe` (facultatif select: Garçon / Fille)
     - `Établissement`: a select when the user has 2+ establishments; otherwise read-only text with the only establishment
     - `Matricule`:
       - OWNER/DIRECTOR: two radio cards, "Automatique (prochain : 00013)" (default) and "Saisir un matricule", which reveals an input with the hint "1 à 20 caractères : lettres, chiffres, « / » ou « - »."
       - SECRETARY: read-only text "Attribué automatiquement à l'enregistrement."
     - `Remarques`: facultatif textarea, counter 0/500, with the permanent help "Pas d'informations médicales (santé, allergies, traitements). 500 caractères au plus."
     - the live warning callout (AC-6)
- **Keyboard (fast entry):**
  - The DOM order is the tab order: phone → relationship → Nom FR → Prénom FR → Nom AR → Prénom AR → e-mail → primary radio → next guardian.
  - FR before AR means the secretary switches keyboard layout only once per person.
  - `Enter` in any input submits, and the default button is "Enregistrer".
  - The form keeps a draft (`use-form-draft`, sessionStorage per user and tenant), so leaving to check a duplicate does not lose input.
- **States:**

| State | What shows |
|---|---|
| default | Empty form, focus on the h1 (route announcer), then Tab reaches Tuteur 1 → Téléphone. |
| phone checking | Under the phone, "Vérification du numéro…" (polite live region). Starts when the typed value normalizes to a valid phone, debounced 400–500 ms. |
| phone already known (AC-8) | Info callout under the phone: "Ce numéro appartient à la Famille Ben Salah", "Enfants :" list (in-scope child: name + matricule (+ "Archivé"); out-of-scope child: name + establishment + "Autre établissement", nothing else), "Ajouter l'élève à cette famille" (primary) and "Ce n'est pas cette famille" (outline). If other guardian data was typed: "Les autres tuteurs saisis ne seront pas enregistrés : vous pourrez les ajouter depuis la fiche famille." No focus move (polite announcement). |
| "Ce n'est pas cette famille" | The callout turns amber: "Un numéro ne peut appartenir qu'à un seul tuteur. Vérifiez le numéro, ou laissez le téléphone vide pour un tuteur qui n'est pas principal." Focus goes back to the phone. Saving with that number returns `409 guardian.phoneInUse` on the field (AC-9). |
| sibling mode (AC-8 choice, or AC-11 "Ajouter un frère / une sœur") | Title "Nouvel élève dans la Famille Ben Salah", subtitle "L'élève rejoint une famille existante…". The guardians section is replaced by a read-only "Famille" card: the info line "L'élève sera ajouté à la Famille X. Les tuteurs se modifient depuis la fiche famille.", the guardians (name, relationship, phone, primary badge), the children, and "Saisir plutôt une nouvelle famille". The student fields typed so far are kept. The establishment defaults to the sibling's establishment when it is in scope (AC-11). The save button reads "Enregistrer l'élève". |
| incomplete warnings (AC-6) | Amber callout at the end of the student card, updated live once any name of that person is typed: "Fiche incomplète pour les documents officiels" with items such as "Élève : Nom arabe manquant.", "Élève : Date de naissance manquante.", "Élève : Sexe non renseigné.", "Tuteur 1 : Nom arabe manquant.", then "Vous pouvez enregistrer maintenant et compléter plus tard." It never blocks. |
| field errors (AC-3…AC-7, client + server) | Red summary at the top ("Corrigez les champs signalés puis recommencez." + one link per error, e.g. "Tuteur 1 · Téléphone : Numéro invalide…"). The summary takes focus. Each field gets `aria-invalid` and its message. Values are kept. |
| possible duplicate (AC-10) | After "Enregistrer", the dialog "Doublon possible" lists each match. In scope: names in both scripts, matricule, birth date, establishment, "Ouvrir sa fiche". Out of scope: name + establishment only (Q5). Buttons: "Revenir au formulaire" (default focus, safe) and "Ce n'est pas le même enfant : enregistrer" (resends with `confirmDuplicate=true`). |
| saving | The button is disabled with a spinner and "Enregistrement…". Inputs stay readable. |
| server error / network | Red alert "L'enregistrement a échoué. Vos saisies sont conservées : réessayez dans un instant." |
| conflict codes on save | `guardian.phoneInUse` on that phone field; `student.matriculeInUse` on the matricule field; `student.birthDateOutOfRange` on the birth date; `phone.invalid` on the phone; `auth.forbidden` (role lost) → general alert. |
| success | Redirect to the new student's detail with the green status "Inscription enregistrée. Matricule attribué : 00013." The draft is cleared. |
| read-only | Not reachable: 403 for ACCOUNTANT, the suspended message otherwise. |

### 3.4 Student detail (`/students/{id}`)

- **Purpose:** everything about one child, the family at a glance, and the life-cycle actions. Opening it writes `student.viewed` (AC-32).
- **Who:** all four roles within scope. An out-of-scope or unknown id gives the 404 page (AC-28).
- **Layout:**
  - back link "← Élèves" (arrow flips in RTL)
  - title: natural-order name in the UI language, other script below
  - badges: status ("Actif" green with check / "Archivé" gray with archive icon), "Matricule 00001", establishment (2+ establishments), "Incomplet" (if any), "Consultation seule" (read-only)
  - actions at the end: "Modifier" (outline) and "Autres actions" (dropdown)
  - tabs "Fiche | Historique" (the Historique tab is OWNER, DIRECTOR only)
  - two columns:
    - **Identité** card: Nom (français), Prénom (français), Nom (arabe), Prénom (arabe), Date de naissance, Sexe, Matricule, Établissement, Remarques. A missing document field shows the amber "Non renseigné" with an icon; missing notes show "—".
    - **Famille {X}** card: "Ouvrir la fiche famille"; Tuteurs (name in both scripts, relationship, phone link, "Tuteur principal" badge); Frères et sœurs (in scope: link + matricule (+ establishment) + "Archivé" badge if so; out of scope: name + establishment + "Autre établissement", no link); "Ajouter un frère / une sœur" (writers).
- **"Autres actions" by role:**

| Action | OWNER | DIRECTOR | SECRETARY | ACCOUNTANT / suspended |
|---|---|---|---|---|
| Modifier (button) | yes | yes | yes | — |
| Archiver (active only) | yes | yes | yes | — |
| Restaurer (archived only; also in the banner) | yes | yes | — | — |
| Changer de famille | yes | yes | — | — |
| Changer d'établissement | yes | — | — | — |
| Supprimer (after a separator, red) | yes | yes | — | — |
| Ajouter un frère / une sœur (family card) | yes | yes | yes | — |
| Historique tab | yes | yes (own establishments) | — | — |

- **States:**

| State | What shows |
|---|---|
| loading | Route `loading.tsx` skeleton (existing). |
| active | As above. |
| incomplete (AC-6) | Amber callout under the header: "Fiche incomplète pour les documents officiels" + list + "Compléter" (opens Modifier) for writers. |
| archived (AC-22) | Gray banner "Élève archivé le 15 novembre 2026. Motif : Départ." + "Sa fiche reste consultable et garde son matricule. Il n'est plus compté parmi les élèves actifs." + "Restaurer" (OWNER, DIRECTOR). "Modifier" stays available (Q7). |
| after an action | Green status at the top: "Modifications enregistrées." / "Élève archivé." / "Élève restauré : il est de nouveau actif." / "Élève déplacé vers la Famille X." / "Établissement modifié." |
| read-only | No action buttons, "Consultation seule" badge, no "Compléter". |
| not found (404) | "Élève introuvable" + "Cette fiche n'existe pas ou vous n'y avez pas accès." + "Retour à la liste des élèves". The same text shows for another establishment and another tenant. |
| server error | Existing `(app)/error.tsx` boundary with "Réessayer". |

### 3.5 Dialogs on the student detail

| Dialog | Content | Validation / errors | After |
|---|---|---|---|
| **Modifier l'élève** (wide) | Names help, FR pair, AR pair, Date de naissance, Sexe, Matricule (editable input for OWNER/DIRECTOR with the format hint; read-only text + "Seuls le promoteur et le directeur peuvent modifier le matricule." for SECRETARY), Remarques with the medical hint, live incomplete callout. Establishment is **not** here (separate owner action). | Same as registration (AC-5…AC-7, AC-26). `409 resource.conflict`: red alert "Ces données ont été modifiées entre-temps…" and the primary button becomes "Recharger" (reloads the latest version into the form). `student.matriculeInUse` on the field. | Close, focus back on "Modifier", green status. |
| **Archiver {name} ?** | Body "L'élève garde son matricule et reste consultable avec le filtre « Archivés ». Sa famille et ses tuteurs ne changent pas." Fields: "Date de départ" (date, default today), "Motif" radios: Départ / Transfert vers une autre école / Autre. | Date missing → "Indiquez la date."; future date → "La date ne peut pas être dans le futur." (Q6); no reason → "Choisissez un motif." | Archived banner, focus on the h1, status "Élève archivé." |
| **Restaurer {name} ?** | "L'élève redevient actif et compte de nouveau dans votre abonnement." | — | Active, status. |
| **Changer {name} de famille** (wide) | Body "Pour corriger un mauvais regroupement. La famille actuelle garde ses autres enfants."; "Famille actuelle : Famille X"; search box "Nom ou téléphone d'un tuteur" (≥ 2 characters); results as radio cards (Famille, primary guardian, phone, "Enfants actifs : n"); the current family is listed but disabled. If the student is the last one of the current family: amber "La Famille X n'aura plus d'élève. Elle est conservée et peut être supprimée depuis sa fiche." (AC-12). | No match: "Aucune famille trouvée. Vérifiez le nom ou le numéro."; confirm without a choice: "Choisissez une famille." | Status "Élève déplacé vers la Famille Y." |
| **Changer d'établissement** (OWNER) | "{name} ne sera plus visible que par le personnel du nouvel établissement."; select "Nouvel établissement" (the others). | `409 student.inUse`: red alert "Cet élève est lié à son établissement actuel (inscription en classe, paiements…) : le changement n'est pas possible." The confirm is disabled. | Status "Établissement modifié." |
| **Supprimer définitivement {name} ?** | "À utiliser seulement pour une fiche créée par erreur. Le matricule 00001 ne sera jamais réattribué." + (last child of the family) amber "La famille n'a pas d'autre enfant : elle sera supprimée avec ses tuteurs." Red button "Supprimer définitivement". | `409 student.inUse` → replaced by **Suppression impossible**: "Cet élève est déjà lié à d'autres données (inscription en classe, paiements…). Archivez-le à la place." + "Archiver" (opens the archive dialog) + "Annuler". | Redirect to the list with "Fiche supprimée." |

### 3.6 Historique tab (student and family)

- **Purpose:** who opened or changed this file (AC-33).
- **Who:** OWNER (all), DIRECTOR (students of their establishments; families: Q14). The tab is absent for SECRETARY and ACCOUNTANT, and `?tab=history` falls back to the Fiche tab for them.
- **Content:**
  - intro "Qui a consulté ou modifié cette fiche, et quand. Les listes et les recherches ne sont pas enregistrées."
  - table, newest first:
    - Date et heure (`18/12/2026 16:05`)
    - Par: staff display name + role label below
    - Action: label from the copy table, plus a red "Refusé" badge for `denied` outcomes (Q12)
  - pager
- **States:** loading (skeleton lines), filled, empty "Aucun événement pour le moment.", error (red callout + Réessayer). The history itself is read-only and never writes a `viewed` event.

### 3.7 Family detail (`/families/{id}`)

- **Purpose:** the parents and the children of one billing account; manage guardians and the address (AC-13…AC-16). Opening it writes `family.viewed`.
- **Who:**
  - all four roles when one child of the family is in scope; otherwise "Famille introuvable" (404)
  - writers (SECRETARY, DIRECTOR, OWNER) edit guardians and the address even when the family also has children elsewhere (rule 11)
- **Layout:**
  - back link "← Familles"
  - title "Famille Ben Salah"
  - badge "Enfants actifs 1"
  - header actions: "Ajouter un frère / une sœur" (writers, one child in scope); "Supprimer la famille" (OWNER/DIRECTOR, only when the family has **no** student)
  - tabs "Fiche | Historique"
  - columns:
    - **Tuteurs (n/4)** card with "Ajouter un tuteur". Each guardian shows name both scripts, primary badge, relationship · phone · e-mail, an incomplete badge ("Nom arabe manquant") when one script is missing, and the actions "Modifier", "Rendre principal", "Retirer".
    - **Adresse du foyer** card with "Modifier"
    - **Enfants** card: in scope = link, other script, matricule, establishment (2+), status badge; out of scope = name + establishment + "Autre établissement"
- **Guardian rules in the UI:**
  - The primary guardian has no "Rendre principal" or "Retirer". When there are other guardians, a hint under it says "Le tuteur principal ne peut pas être retiré. Choisissez d'abord un autre tuteur principal."
  - "Rendre principal" is disabled for a guardian without a phone, with the visible reason "Ajoutez d'abord un téléphone à ce tuteur pour le rendre principal." (AC-14).
  - At 4 guardians "Ajouter un tuteur" is disabled, with "Cette famille a déjà 4 tuteurs, le maximum. Retirez-en un pour en ajouter un autre." (AC-13).
- **Dialogs:**

| Dialog | Content | Errors |
|---|---|---|
| Ajouter un tuteur / Modifier le tuteur (wide) | Téléphone, Lien de parenté, names FR pair + AR pair, E-mail. The primary flag is not edited here (own action). | `guardian.phoneInUse` → "Ce numéro est déjà utilisé par un autre tuteur." on the phone field (no family name revealed); `phone.invalid`; the primary without a phone → "Le tuteur principal doit avoir un téléphone."; `family.guardianLimit` → general alert with the limit text; `resource.conflict`. |
| Rendre {name} tuteur principal ? | "Ce tuteur figurera comme payeur sur les reçus et sera le contact principal. {previous} reste tuteur de la famille." | — |
| Retirer {name} de la famille ? | "Ses coordonnées seront supprimées. L'action est enregistrée dans l'historique." Red "Retirer". | `guardian.cannotRemovePrimary` (race) → red alert on the page with the same text as the hint. |
| Adresse du foyer | Textarea `dir="auto"`, 0/300. | > 300 → "300 caractères au plus." |
| Supprimer la Famille X ? | "La famille et ses tuteurs seront supprimés définitivement." | `family.inUse` → "Suppression impossible" with "Cette famille est liée à d'autres données (paiements…) : elle ne peut pas être supprimée." (copy key `family.inUse`). |

- **States:**

| State | What shows |
|---|---|
| filled | As above, including a sibling in another establishment shown as name + establishment (scoped roles). |
| no active child | Gray note "Cette famille n'a plus d'élève actif. Elle est conservée avec ses tuteurs." Guardians stay editable (the family may owe money). |
| no student at all | Gray note "Cette famille n'a plus aucun élève. Elle peut être supprimée si elle n'est liée à aucune autre donnée." + "Supprimer la famille" (OWNER; DIRECTOR per G6). |
| guardian limit reached | Disabled button + reason (above). |
| cannot remove primary (409) | Red alert at the top. |
| after an action | Green status "Famille mise à jour." |
| read-only | No buttons; "Consultation seule". |
| not found | "Famille introuvable" + "Retour à la liste des familles". |

### 3.8 Settings → Matricules (`/settings/matricules`)

- **Purpose:** choose how new matricules look (AC-25, AC-27).
- **Who:** OWNER. The tab is hidden for the DIRECTOR, and a direct URL gives 403 (Q8).
- **Content:**
  - card "Numérotation des matricules" with the intro "Chaque nouvel élève reçoit le matricule suivant de l'organisation, dans tous vos établissements."
  - "Préfixe" (facultatif, `dir=ltr`, typed in upper case, max 6, hint "0 à 6 caractères : lettres majuscules, chiffres ou tiret. Exemples : OL- ou 26.")
  - "Nombre de chiffres" (select 4–8, hint "Le numéro est complété par des zéros à gauche.")
  - live preview (info callout, `aria-live`): "Prochain matricule" in large type (`OL-000013`), then "Puis : OL-000014, OL-000015…"
  - note "Les matricules existants ne changent pas. Un numéro déjà utilisé n'est jamais réattribué."
  - "Enregistrer"
- **States:**
  - default (no prefix, 5 → `00013`)
  - filled
  - invalid prefix: field error "Lettres majuscules, chiffres ou tiret uniquement, 6 au plus." and the preview shows "—"
  - saving
  - saved: green "Enregistré." (`FormFeedback`)
  - `resource.conflict`
  - suspended: fields read-only, no save button

## 4. Copy table

Keys are proposals for `messages/fr.json` / `ar.json`. Prefix: `students.*`, except the reused shell keys. The prototype uses the same texts, with the same keys except for field errors, which it names `err.*` internally (the table gives the proposed `errors.fields.*` code). **[VERIFY]** marks Arabic to be checked by a native speaker (school vocabulary in Tunisia).

### 4.1 Shell, common and status

| Key | FR | AR |
|---|---|---|
| nav.students (existing) | Élèves | التلاميذ |
| nav.families (new) | Familles | العائلات |
| common.readOnly | Consultation seule | الاطلاع فقط |
| common.cancel / save / saving | Annuler / Enregistrer / Enregistrement… | إلغاء / حفظ / جارٍ الحفظ… |
| common.close / edit / optional | Fermer / Modifier / facultatif | إغلاق / تعديل / اختياري |
| common.choose | Choisir… | اختر… |
| common.notProvided | Non renseigné | غير مُدخَل |
| common.saved | Enregistré. | تم الحفظ. |
| common.retry | Réessayer | إعادة المحاولة |
| common.loading | Chargement… | جارٍ التحميل… |
| common.prev / next | Précédent / Suivant | السابق / التالي |
| common.pagination | Pagination | ترقيم الصفحات |
| common.range | {from}–{to} sur {total} | {from}–{to} من {total} |
| common.fixErrors | Corrigez les champs signalés puis recommencez. | صحّح الحقول المشار إليها ثم أعد المحاولة. |
| common.pair | {a} : {b} | {a}: {b} |
| common.sumItem | {who} · {field} : {msg} | {who} · {field}: {msg} |
| name.onlyFr | en français | بالفرنسية |
| name.onlyAr | en arabe | بالعربية |
| family.name | Famille {name} | عائلة {name} |
| status.ACTIVE | Actif | نشط [VERIFY] |
| status.ARCHIVED | Archivé | مؤرشف |
| badge.incomplete | Incomplet | غير مكتمل [VERIFY] |
| badge.incomplete.sr | Fiche incomplète pour les documents officiels | ملف غير مكتمل للوثائق الرسمية |
| badge.primary | Tuteur principal | الولي الرئيسي [VERIFY, glossary] |
| badge.otherEst | Autre établissement | مؤسسة تربوية أخرى |

### 4.2 Student list and family list

| Key | FR | AR |
|---|---|---|
| students.title | Élèves | التلاميذ |
| students.new | Nouvelle inscription | تسجيل جديد [VERIFY, Q4] |
| students.search.label | Rechercher un élève | البحث عن تلميذ |
| students.search.placeholder | Nom (français ou arabe), matricule ou téléphone | الاسم (بالفرنسية أو بالعربية) أو المعرف أو الهاتف |
| students.search.min | Saisissez au moins 2 caractères. | أدخل حرفين على الأقل. |
| students.filter.status | Statut | الحالة |
| students.filter.active / archived / all | Actifs / Archivés / Tous | النشطون / المؤرشفون / الكل |
| students.filter.establishment | Établissement | المؤسسة التربوية |
| students.filter.allEstablishments | Tous les établissements | كل المؤسسات التربوية |
| students.col.matricule | Matricule | المعرف |
| students.col.name | Élève | التلميذ |
| students.col.establishment | Établissement | المؤسسة التربوية |
| students.col.guardianPhone | Téléphone du tuteur principal | هاتف الولي الرئيسي |
| students.archivedInfo | Élèves archivés : ils gardent leur matricule et ne sont plus comptés comme actifs. | التلاميذ المؤرشفون: يحتفظون بمعرفاتهم ولم يعودوا يُحتسبون ضمن النشطين. |
| students.empty.title | Aucun élève pour le moment | لا يوجد أي تلميذ حاليا |
| students.empty.body | Inscrivez votre premier élève avec ses parents, ou importez votre liste depuis Excel. | سجّل أول تلميذ مع وليّيه، أو استورد قائمتك من ملف Excel. |
| students.empty.import | Importer depuis Excel | الاستيراد من Excel |
| students.empty.matricules | Avant de commencer, vous pouvez choisir le format des matricules. | قبل البدء، يمكنك اختيار صيغة المعرفات. |
| students.empty.matriculesLink | Paramètres → Matricules | الإعدادات ← المعرفات |
| students.empty.readOnly | Les élèves apparaîtront ici dès qu'ils seront inscrits par le secrétariat. | سيظهر التلاميذ هنا بمجرد تسجيلهم من قبل الكتابة. [VERIFY] |
| students.noResult.title | Aucun élève trouvé | لم يُعثر على أي تلميذ |
| students.noResult.body | Aucun résultat pour « {q} ». Essayez le nom dans l'autre langue, le matricule ou 4 chiffres du téléphone. | لا توجد نتائج لـ«{q}». جرّب الاسم باللغة الأخرى أو المعرف أو 4 أرقام من الهاتف. |
| students.noResult.clear | Effacer la recherche | مسح البحث |
| students.noResult.searchAll | Chercher aussi parmi les archivés | البحث أيضا في المؤرشفين |
| students.loadError | Impossible de charger la liste des élèves. | تعذّر تحميل قائمة التلاميذ. |
| students.planLimit | Votre organisation compte {count} élèves actifs, au-delà des {max} prévus par votre abonnement. Vous pouvez continuer à inscrire des élèves ; contactez MySchool pour adapter votre abonnement. | تضمّ مؤسستك {count} تلميذا نشطا، أي أكثر من {max} المنصوص عليها في اشتراكك. يمكنك مواصلة تسجيل التلاميذ؛ اتصل بـ MySchool لتعديل اشتراكك. [VERIFY, plural agreement via ICU] |
| students.deleted | Fiche supprimée. | تم حذف الملف. |
| families.title | Familles | العائلات |
| families.subtitle | Une famille regroupe les frères et sœurs et leurs tuteurs. C'est elle qui est facturée. | تجمع العائلة الإخوة والأخوات وأولياءهم. وهي التي تتم فوترتها. |
| families.search.label | Rechercher une famille | البحث عن عائلة |
| families.search.placeholder | Nom ou téléphone d'un tuteur | اسم أحد الأولياء أو هاتفه |
| families.col.family / primary / phone / children | Famille / Tuteur principal / Téléphone / Enfants actifs | العائلة / الولي الرئيسي / الهاتف / الأبناء النشطون |
| families.empty.title | Aucune famille pour le moment | لا توجد أي عائلة حاليا |
| families.empty.body | Une famille est créée avec la première inscription de ses enfants. | تُنشأ العائلة مع أول تسجيل لأحد أبنائها. |
| families.noResult | Aucune famille ne correspond à « {q} ». | لا توجد عائلة تطابق «{q}». |
| families.deleted | Famille supprimée. | تم حذف العائلة. |

### 4.3 Registration and fields

| Key | FR | AR |
|---|---|---|
| reg.title | Nouvelle inscription | تسجيل جديد [VERIFY] |
| reg.subtitle | Créez la famille, ses tuteurs et le premier élève en une seule fois. | أنشئ العائلة وأولياءها وأول تلميذ دفعة واحدة. |
| reg.titleSibling | Nouvel élève dans la {family} | تلميذ جديد في {family} |
| reg.subtitleSibling | L'élève rejoint une famille existante : frères, sœurs et tuteurs sont déjà enregistrés. | ينضمّ التلميذ إلى عائلة مسجّلة: الإخوة والأخوات والأولياء مسجّلون من قبل. |
| reg.section.guardians | Tuteurs | الأولياء |
| reg.section.guardiansHelp | Commencez par le téléphone : si la famille est déjà connue, MySchool vous la propose. | ابدأ بالهاتف: إذا كانت العائلة مسجّلة، يقترحها عليك MySchool. |
| reg.section.family | Famille | العائلة |
| reg.section.student | Élève | التلميذ |
| reg.guardian.n | Tuteur {n} | الولي {n} |
| reg.guardian.primary | Tuteur principal | الولي الرئيسي |
| reg.guardian.primaryHelp | Payeur sur les reçus. Son téléphone est obligatoire. | يظهر كدافع في الوصولات. هاتفه إجباري. [VERIFY] |
| reg.guardian.add | Ajouter un tuteur | إضافة ولي |
| reg.guardian.remove | Retirer ce tuteur | حذف هذا الولي |
| reg.guardian.limit | 4 tuteurs au maximum par famille. | 4 أولياء على الأكثر لكل عائلة. |
| reg.save | Enregistrer l'inscription | حفظ التسجيل |
| reg.saveSibling | Enregistrer l'élève | حفظ التلميذ |
| reg.serverError | L'enregistrement a échoué. Vos saisies sont conservées : réessayez dans un instant. | تعذّر الحفظ. ما أدخلته محفوظ: أعد المحاولة بعد قليل. |
| reg.success | Inscription enregistrée. Matricule attribué : {mat}. | تم حفظ التسجيل. المعرف المسند: {mat}. |
| reg.suspended | Votre organisation est suspendue : consultation seule, les inscriptions sont bloquées. | مؤسستك معلّقة: الاطلاع فقط، التسجيلات ممنوعة. |
| reg.backToList | Retour à la liste des élèves | العودة إلى قائمة التلاميذ |
| f.phone | Téléphone | الهاتف |
| f.phoneHint | 8 chiffres pour un numéro tunisien (98 123 456). À l'étranger : avec l'indicatif du pays (+33 6 12 34 56 78). | 8 أرقام لرقم تونسي (98 123 456). خارج تونس: مع رمز البلد (+33 6 12 34 56 78). (numbers wrapped in LRI…PDI / `<bdi dir="ltr">`) |
| f.phoneChecking | Vérification du numéro… | جارٍ التحقق من الرقم… |
| f.relationship | Lien de parenté | صلة القرابة |
| rel.FATHER / MOTHER | Père / Mère | الأب / الأم |
| rel.LEGAL_GUARDIAN | Tuteur légal | الوصي [VERIFY, glossary] |
| rel.GRANDPARENT / OTHER | Grand-parent / Autre | الجد أو الجدة / آخر |
| f.namesFr / f.namesAr (pair headings) | En français / En arabe | بالفرنسية / بالعربية |
| f.lastNameFr / f.firstNameFr | Nom (français) / Prénom (français) | اللقب (بالفرنسية) / الاسم (بالفرنسية) |
| f.lastNameAr / f.firstNameAr | Nom (arabe) / Prénom (arabe) | اللقب (بالعربية) / الاسم (بالعربية) |
| f.namesHelp | Nom et prénom en français, en arabe, ou les deux. Les deux sont nécessaires pour les documents officiels. | اللقب والاسم بالفرنسية أو بالعربية أو بهما معا. كلاهما ضروري للوثائق الرسمية. |
| f.email | E-mail | البريد الإلكتروني |
| f.birthDate | Date de naissance | تاريخ الولادة |
| f.gender | Sexe | الجنس |
| gender.MALE / FEMALE | Garçon / Fille | ذكر / أنثى |
| f.establishment | Établissement | المؤسسة التربوية |
| f.matricule | Matricule | المعرف |
| f.matriculeAuto | Automatique (prochain : {next}) | تلقائي (التالي: {next}) |
| f.matriculeAutoSecretary | Attribué automatiquement à l'enregistrement. | يُسند تلقائيا عند الحفظ. |
| f.matriculeManual | Saisir un matricule | إدخال معرف يدويا |
| f.matriculeValue | Matricule à attribuer | المعرف المطلوب |
| f.matriculeHelp | 1 à 20 caractères : lettres, chiffres, « / » ou « - ». | من 1 إلى 20 رمزا: حروف أو أرقام أو «/» أو «-». |
| f.matriculeLocked | Seuls le promoteur et le directeur peuvent modifier le matricule. | لا يمكن تعديل المعرف إلا من قبل الباعث أو المدير. |
| f.notes | Remarques | ملاحظات |
| f.notesHelp | Pas d'informations médicales (santé, allergies, traitements). 500 caractères au plus. | لا تُدرج أي معلومات طبية (الصحة، الحساسية، العلاج). 500 حرف على الأكثر. |
| f.address | Adresse du foyer | عنوان السكن [VERIFY] |
| f.addressHelp | Une seule adresse pour la famille. 300 caractères au plus. | عنوان واحد للعائلة. 300 حرف على الأكثر. |
| known.title | Ce numéro appartient à la {family} | هذا الرقم يخصّ {family} |
| known.children | Enfants : | الأبناء: |
| known.noChild | Aucun enfant enregistré. | لا يوجد أبناء مسجّلون. |
| known.add | Ajouter l'élève à cette famille | إضافة التلميذ إلى هذه العائلة |
| known.notThis | Ce n'est pas cette famille | ليست هذه العائلة |
| known.discard | Les autres tuteurs saisis ne seront pas enregistrés : vous pourrez les ajouter depuis la fiche famille. | لن يُحفَظ الأولياء الآخرون الذين أدخلتهم: يمكنك إضافتهم من ملف العائلة. |
| known.notThisHelp | Un numéro ne peut appartenir qu'à un seul tuteur. Vérifiez le numéro, ou laissez le téléphone vide pour un tuteur qui n'est pas principal. | لا يمكن أن يُسند الرقم إلا إلى ولي واحد. تحقّق من الرقم، أو اترك الهاتف فارغا لولي غير رئيسي. |
| sib.banner | L'élève sera ajouté à la {family}. Les tuteurs se modifient depuis la fiche famille. | سيُضاف التلميذ إلى {family}. يُعدَّل الأولياء من ملف العائلة. |
| sib.leave | Saisir plutôt une nouvelle famille | إدخال عائلة جديدة بدلا من ذلك |
| warn.title | Fiche incomplète pour les documents officiels | ملف غير مكتمل للوثائق الرسمية |
| warn.nameAr | Nom arabe manquant. | لم يُدخَل الاسم بالعربية. |
| warn.nameFr | Nom français manquant. | لم يُدخَل الاسم بالفرنسية. |
| warn.birthDate | Date de naissance manquante. | لم يُدخَل تاريخ الولادة. |
| warn.gender | Sexe non renseigné. | لم يُحدَّد الجنس. |
| warn.canSave | Vous pouvez enregistrer maintenant et compléter plus tard. | يمكنك الحفظ الآن والإكمال لاحقا. |
| warn.complete | Compléter | إكمال |

### 4.4 Field errors and problem codes

Field errors map to `errors.fields.*`. Problem codes map to `errors.codes.*`, and the existing `resource.conflict`, `server.error`, `auth.forbidden` and `organization.suspended` are reused unchanged.

| Key (code) | FR | AR |
|---|---|---|
| validation.required (existing) | Ce champ est obligatoire. | هذا الحقل إجباري. |
| person.nameMissing | Saisissez le nom et le prénom, en français ou en arabe. | أدخل اللقب والاسم، بالفرنسية أو بالعربية. |
| person.firstNameMissing | Saisissez aussi le prénom. | أدخل الاسم أيضا. |
| person.lastNameMissing | Saisissez aussi le nom. | أدخل اللقب أيضا. |
| person.latinOnly | Lettres latines uniquement (accents, apostrophe, tiret et espace acceptés). | حروف لاتينية فقط (تُقبل الحروف المشكولة والفاصلة العليا والشرطة والمسافة). [VERIFY] |
| person.arabicOnly | Lettres arabes uniquement (tiret et espace acceptés). | حروف عربية فقط (تُقبل الشرطة والمسافة). |
| phone.invalid | Numéro invalide : 8 chiffres, ou l'indicatif du pays pour un numéro étranger. | رقم غير صالح: 8 أرقام، أو رمز البلد لرقم أجنبي. |
| guardian.phoneRequiredForPrimary | Le tuteur principal doit avoir un téléphone. | يجب أن يكون للولي الرئيسي رقم هاتف. |
| guardian.phoneInUse | Ce numéro est déjà utilisé par un autre tuteur. | هذا الرقم مستعمل من قبل ولي آخر. |
| email.invalid | Adresse e-mail invalide. | بريد إلكتروني غير صالح. |
| guardian.relationshipRequired | Choisissez le lien de parenté. | اختر صلة القرابة. |
| student.birthDateOutOfRange | La date doit être passée et dater de moins de 30 ans. | يجب أن يكون التاريخ في الماضي ومنذ أقل من 30 سنة. |
| student.matriculeFormat | 1 à 20 caractères : lettres, chiffres, « / » ou « - ». | من 1 إلى 20 رمزا: حروف أو أرقام أو «/» أو «-». |
| student.matriculeInUse | Ce matricule est déjà utilisé. | هذا المعرف مستعمل. |
| student.notesTooLong | 500 caractères au plus. | 500 حرف على الأكثر. |
| family.addressTooLong | 300 caractères au plus. | 300 حرف على الأكثر. |
| student.archiveDateRequired | Indiquez la date. | أدخل التاريخ. |
| student.archiveDateInFuture | La date ne peut pas être dans le futur. | لا يمكن أن يكون التاريخ في المستقبل. (Q6) |
| student.archiveReasonRequired | Choisissez un motif. | اختر سببا. |
| studentNumbering.prefixFormat | Lettres majuscules, chiffres ou tiret uniquement, 6 au plus. | حروف لاتينية كبيرة أو أرقام أو شرطة فقط، 6 على الأكثر. |
| codes.student.notFound | Élève introuvable. | التلميذ غير موجود. |
| codes.family.notFound | Famille introuvable. | العائلة غير موجودة. |
| codes.guardian.notFound | Tuteur introuvable. | الولي غير موجود. |
| codes.guardian.phoneInUse | Ce numéro est déjà utilisé par un autre tuteur. | هذا الرقم مستعمل من قبل ولي آخر. |
| codes.guardian.cannotRemovePrimary | Le tuteur principal ne peut pas être retiré. Choisissez d'abord un autre tuteur principal. | لا يمكن حذف الولي الرئيسي. اختر أولا وليا رئيسيا آخر. |
| codes.family.guardianLimit | Cette famille a déjà 4 tuteurs, le maximum. Retirez-en un pour en ajouter un autre. | لهذه العائلة 4 أولياء، وهو الحد الأقصى. احذف وليا لإضافة آخر. |
| codes.student.possibleDuplicate | (dialog, see 4.5) | |
| codes.student.matriculeInUse | Ce matricule est déjà utilisé. | هذا المعرف مستعمل. |
| codes.student.inUse | Cet élève est déjà lié à d'autres données (inscription en classe, paiements…). Archivez-le à la place. | هذا التلميذ مرتبط ببيانات أخرى (ترسيم في قسم، دفوعات…). قم بأرشفته بدلا من ذلك. |
| codes.student.inUse (establishment change) | Cet élève est lié à son établissement actuel (inscription en classe, paiements…) : le changement n'est pas possible. | هذا التلميذ مرتبط بمؤسسته الحالية (ترسيم في قسم، دفوعات…): لا يمكن تغييرها. |
| codes.family.inUse | Cette famille est liée à d'autres données (paiements…) : elle ne peut pas être supprimée. | هذه العائلة مرتبطة ببيانات أخرى (دفوعات…): لا يمكن حذفها. |
| codes.student.birthDateOutOfRange | = field message | |
| codes.phone.invalid | = field message | |
| codes.resource.conflict (existing) | Ces données ont été modifiées entre-temps. La page a été rechargée : vérifiez puis recommencez. | تم تعديل هذه البيانات في الأثناء. أُعيد تحميل الصفحة: تحقق ثم أعد المحاولة. |
| codes.server.error (existing) | Erreur du serveur. Réessayez plus tard. | خطأ في الخادم. حاول مرة أخرى لاحقا. |

### 4.5 Detail pages, dialogs, history, settings

| Key | FR | AR |
|---|---|---|
| detail.back | Élèves | التلاميذ |
| detail.tab.file / history | Fiche / Historique | الملف / السجل |
| detail.identity | Identité | الهوية |
| detail.more | Autres actions | إجراءات أخرى |
| detail.openFamily | Ouvrir la fiche famille | فتح ملف العائلة |
| detail.guardians | Tuteurs | الأولياء |
| detail.siblings | Frères et sœurs | الإخوة والأخوات |
| detail.noSiblings | Aucun frère ou sœur enregistré. | لا يوجد إخوة أو أخوات مسجّلون. |
| detail.archivedBanner | Élève archivé le {date}. Motif : {reason}. | تمت أرشفة التلميذ في {date}. السبب: {reason}. |
| detail.archivedHelp | Sa fiche reste consultable et garde son matricule. Il n'est plus compté parmi les élèves actifs. | يبقى ملفه متاحا للاطلاع ويحتفظ بمعرفه. لم يعد يُحتسب ضمن التلاميذ النشطين. |
| detail.saved | Modifications enregistrées. | تم حفظ التعديلات. |
| detail.archived | Élève archivé. | تمت أرشفة التلميذ. |
| detail.restored | Élève restauré : il est de nouveau actif. | تمت استعادة التلميذ: أصبح نشطا من جديد. |
| detail.moved | Élève déplacé vers la {family}. | تم نقل التلميذ إلى {family}. |
| detail.estChanged | Établissement modifié. | تم تغيير المؤسسة التربوية. |
| action.archive | Archiver | أرشفة |
| action.restore | Restaurer | استعادة [VERIFY] |
| action.addSibling | Ajouter un frère / une sœur | إضافة أخ / أخت |
| action.moveFamily | Changer de famille | نقل إلى عائلة أخرى |
| action.changeEstablishment | Changer d'établissement | تغيير المؤسسة التربوية |
| action.delete | Supprimer | حذف |
| notFound.title | Élève introuvable | التلميذ غير موجود |
| notFound.body | Cette fiche n'existe pas ou vous n'y avez pas accès. | هذا الملف غير موجود أو ليس لديك حق الوصول إليه. |
| notFound.familyTitle | Famille introuvable | العائلة غير موجودة |
| notFound.familyBack | Retour à la liste des familles | العودة إلى قائمة العائلات |
| dup.title | Doublon possible | تكرار محتمل |
| dup.body | Un élève avec le même nom et la même date de naissance existe déjà. Vérifiez qu'il ne s'agit pas du même enfant. | يوجد تلميذ بنفس الاسم وتاريخ الولادة. تأكّد من أنه ليس الطفل نفسه. |
| dup.open | Ouvrir sa fiche | فتح ملفه |
| dup.back | Revenir au formulaire | العودة إلى الاستمارة |
| dup.confirm | Ce n'est pas le même enfant : enregistrer | ليس الطفل نفسه: حفظ |
| archive.title | Archiver {name} ? | أرشفة {name}؟ |
| archive.body | L'élève garde son matricule et reste consultable avec le filtre « Archivés ». Sa famille et ses tuteurs ne changent pas. | يحتفظ التلميذ بمعرفه ويبقى متاحا عبر فرز «المؤرشفون». لا تتغيّر عائلته ولا أولياؤه. |
| archive.date | Date de départ | تاريخ المغادرة |
| archive.reason | Motif | السبب |
| reason.LEFT | Départ | مغادرة |
| reason.TRANSFERRED | Transfert vers une autre école | نقلة إلى مدرسة أخرى [VERIFY, glossary] |
| reason.OTHER | Autre | آخر |
| restore.title | Restaurer {name} ? | استعادة {name}؟ |
| restore.body | L'élève redevient actif et compte de nouveau dans votre abonnement. | يعود التلميذ نشطا ويُحتسب من جديد في اشتراكك. |
| delete.title | Supprimer définitivement {name} ? | حذف {name} نهائيا؟ |
| delete.body | À utiliser seulement pour une fiche créée par erreur. Le matricule {mat} ne sera jamais réattribué. | يُستعمل فقط لملف أُنشئ عن طريق الخطأ. لن يُسند المعرف {mat} من جديد أبدا. |
| delete.bodyFamily | La famille n'a pas d'autre enfant : elle sera supprimée avec ses tuteurs. | ليس للعائلة أبناء آخرون: ستُحذف مع أوليائها. |
| delete.confirm | Supprimer définitivement | حذف نهائي |
| inUse.title | Suppression impossible | الحذف غير ممكن |
| inUse.archive | Archiver | أرشفة |
| move.title | Changer {name} de famille | نقل {name} إلى عائلة أخرى |
| move.body | Pour corriger un mauvais regroupement. La famille actuelle garde ses autres enfants. | لتصحيح تجميع خاطئ. تحتفظ العائلة الحالية بأبنائها الآخرين. |
| move.search | Rechercher la famille de destination | البحث عن العائلة المقصودة |
| move.searchPh | Nom ou téléphone d'un tuteur | اسم أحد الأولياء أو هاتفه |
| move.current | Famille actuelle | العائلة الحالية |
| move.noMatch | Aucune famille trouvée. Vérifiez le nom ou le numéro. | لم يُعثر على أي عائلة. تحقّق من الاسم أو الرقم. |
| move.children | Enfants actifs : {n} | الأبناء النشطون: {n} |
| move.confirm | Déplacer l'élève | نقل التلميذ |
| move.emptyLeft | La {family} n'aura plus d'élève. Elle est conservée et peut être supprimée depuis sa fiche. | لن يبقى في {family} أي تلميذ. تُحفَظ ويمكن حذفها من ملفها. |
| move.pick | Choisissez une famille. | اختر عائلة. |
| est.title | Changer d'établissement | تغيير المؤسسة التربوية |
| est.body | {name} ne sera plus visible que par le personnel du nouvel établissement. | لن يكون {name} مرئيا إلا لإطار المؤسسة التربوية الجديدة. |
| est.new | Nouvel établissement | المؤسسة التربوية الجديدة |
| edit.title | Modifier l'élève | تعديل بيانات التلميذ |
| edit.reload | Recharger | إعادة التحميل |
| family.guardians | Tuteurs ({n}/4) | الأولياء ({n}/4) |
| family.addGuardian | Ajouter un tuteur | إضافة ولي |
| family.limitReached | Cette famille a déjà 4 tuteurs, le maximum. Retirez-en un pour en ajouter un autre. | لهذه العائلة 4 أولياء، وهو الحد الأقصى. احذف وليا لإضافة آخر. |
| family.makePrimary | Rendre principal | جعله الولي الرئيسي |
| family.makePrimaryNoPhone | Ajoutez d'abord un téléphone à ce tuteur pour le rendre principal. | أضف أولا رقم هاتف لهذا الولي لجعله الولي الرئيسي. |
| family.remove | Retirer | حذف |
| family.primaryCannotRemove | Le tuteur principal ne peut pas être retiré. Choisissez d'abord un autre tuteur principal. | لا يمكن حذف الولي الرئيسي. اختر أولا وليا رئيسيا آخر. |
| family.children | Enfants | الأبناء |
| family.noChildren | Cette famille n'a aucun élève. | لا يوجد أي تلميذ في هذه العائلة. |
| family.address | Adresse du foyer | عنوان السكن [VERIFY] |
| family.noAddress | Aucune adresse enregistrée. | لا يوجد عنوان مسجّل. |
| family.noActiveChild | Cette famille n'a plus d'élève actif. Elle est conservée avec ses tuteurs. | لم يعد لهذه العائلة أي تلميذ نشط. تُحفَظ مع أوليائها. |
| family.noStudentInfo | Cette famille n'a plus aucun élève. Elle peut être supprimée si elle n'est liée à aucune autre donnée. | لم يعد لهذه العائلة أي تلميذ. يمكن حذفها إن لم تكن مرتبطة بأي بيانات أخرى. |
| family.delete | Supprimer la famille | حذف العائلة |
| family.deleteTitle | Supprimer la {family} ? | حذف {family}؟ |
| family.deleteBody | La famille et ses tuteurs seront supprimés définitivement. | ستُحذف العائلة وأولياؤها نهائيا. |
| family.saved | Famille mise à jour. | تم تحديث العائلة. |
| guardian.addTitle | Ajouter un tuteur | إضافة ولي |
| guardian.editTitle | Modifier le tuteur | تعديل بيانات الولي |
| primary.title | Rendre {name} tuteur principal ? | جعل {name} الولي الرئيسي؟ |
| primary.body | Ce tuteur figurera comme payeur sur les reçus et sera le contact principal. {previous} reste tuteur de la famille. | سيظهر هذا الولي كدافع في الوصولات وسيكون جهة الاتصال الرئيسية. يبقى {previous} وليا في العائلة. [VERIFY] |
| primary.confirm | Rendre principal | جعله الولي الرئيسي |
| remove.title | Retirer {name} de la famille ? | حذف {name} من العائلة؟ |
| remove.body | Ses coordonnées seront supprimées. L'action est enregistrée dans l'historique. | ستُحذف بياناته. يُسجَّل هذا الإجراء في السجل. |
| remove.confirm | Retirer | حذف |
| address.title | Adresse du foyer | عنوان السكن |
| history.intro | Qui a consulté ou modifié cette fiche, et quand. Les listes et les recherches ne sont pas enregistrées. | من اطّلع على هذا الملف أو عدّله ومتى. لا تُسجَّل القوائم وعمليات البحث. |
| history.col.when / who / what | Date et heure / Par / Action | التاريخ والساعة / بواسطة / الإجراء |
| history.empty | Aucun événement pour le moment. | لا توجد أحداث حاليا. |
| history.denied | Refusé | مرفوض |
| audit.student.viewed | A consulté la fiche | الاطلاع على الملف |
| audit.student.created | A créé la fiche | إنشاء الملف |
| audit.student.updated | A modifié la fiche | تعديل الملف |
| audit.student.archived | A archivé l'élève | أرشفة التلميذ |
| audit.student.restored | A restauré l'élève | استعادة التلميذ |
| audit.student.deleted | A supprimé l'élève | حذف التلميذ |
| audit.student.movedFamily | A changé l'élève de famille | نقل التلميذ إلى عائلة أخرى |
| audit.student.establishmentChanged | A changé l'établissement | تغيير المؤسسة التربوية |
| audit.family.viewed | A consulté la fiche famille | الاطلاع على ملف العائلة |
| audit.family.created / updated / deleted | A créé / modifié / supprimé la famille | إنشاء / تعديل بيانات / حذف العائلة |
| audit.guardian.created / updated / deleted | A ajouté / modifié / retiré un tuteur | إضافة / تعديل بيانات / حذف ولي |
| settings.tab.matricules | Matricules | المعرفات |
| mat.title | Numérotation des matricules | ترقيم المعرفات |
| mat.intro | Chaque nouvel élève reçoit le matricule suivant de l'organisation, dans tous vos établissements. | يتلقّى كل تلميذ جديد المعرف الموالي في المؤسسة، في كل مؤسساتك التربوية. |
| mat.prefix | Préfixe | البادئة |
| mat.prefixHelp | 0 à 6 caractères : lettres majuscules, chiffres ou tiret. Exemples : OL- ou 26. | من 0 إلى 6 رموز: حروف لاتينية كبيرة أو أرقام أو شرطة. مثال: OL- أو 26. |
| mat.width | Nombre de chiffres | عدد الأرقام |
| mat.widthHelp | Le numéro est complété par des zéros à gauche. | يُكمَّل الرقم بأصفار على اليسار. |
| mat.preview | Prochain matricule | المعرف التالي |
| mat.then | Puis : {a}, {b}… | ثم: {a}، {b}… |
| mat.existing | Les matricules existants ne changent pas. Un numéro déjà utilisé n'est jamais réattribué. | لا تتغيّر المعرفات الحالية. لا يُسند رقم مستعمل من جديد أبدا. |

Arabic notes:
- **Name labels** follow Tunisian usage, as in F-007: الاسم = first name, اللقب = family name.
- **History labels** in Arabic use verbal nouns (الاطلاع على الملف, تعديل الملف). The actor's gender is unknown, so a conjugated verb (اطّلع / اطّلعت) would be wrong half the time. French "A consulté…" is gender-neutral.
- **"نشط"** (Actif) for a student, instead of the existing "مفعّل" used for levels: a child is not "activated" **[VERIFY]**.
- **Numbers in Arabic sentences** (phones, matricules, `+216`) are wrapped in `<bdi dir="ltr">` or LRI/PDI marks, so `+` and spaces stay in place.

## 5. Data shown and entered per screen (input for the architect)

All lists are paginated server-side (default 25) and sorted by last name in the request language (`Accept-Language` or a `sort` parameter, to be decided). Names come back in both scripts, and the UI chooses which one to show.

### 5.1 Student list: `GET` students

| Query | Notes |
|---|---|
| `q` | ≥ 2 characters; the UI strips spaces/dots for digit-only queries (G9) |
| `status` | `ACTIVE` (default) / `ARCHIVED` / `ALL` |
| `establishmentId` | optional; only offered to users with ≥ 2 establishments |
| `page`, `size` | |

| Item field | Shown | Notes |
|---|---|---|
| `id` | link | |
| `matricule` | yes | |
| `lastNameFr`, `firstNameFr`, `lastNameAr`, `firstNameAr` (each nullable) | yes | |
| `establishmentId` + display name FR/AR | when 2+ establishments | could be resolved from `/me` establishments instead |
| `status` | badge when `ALL` | |
| `incomplete` flags: `missingNameFr`, `missingNameAr`, `missingBirthDate`, `missingGender` (or a computed list) | badge | the computation is server-side, so F-109 and lists agree |
| `primaryGuardianPhone` (E.164) | yes | |
| page meta `totalElements` | pager | |
| `activeStudentCount`, `planMaxStudents` | OWNER plan-limit notice | or from `/me` `activeTenantPlan` + a count endpoint; the notice shows only for the OWNER |

### 5.2 Family list: `GET` families

- **Query:** `q` (guardian name FR/AR, phone digits), `page`, `size`.
- **Item:** `id`, `primaryGuardian {lastNameFr, firstNameFr, lastNameAr, firstNameAr, relationship, phone}`, `activeChildrenCount`. The family display name is derived in the UI from the primary guardian's last name.

### 5.3 Registration: `POST` registration (atomic)

| Field | Required | Format |
|---|---|---|
| `guardians[]` (1–4) | yes | |
| `guardians[i].lastNameFr`, `firstNameFr` | at least one complete script | Latin letters, accents, `'`, `-`, space; ≤ 100 (proposal) |
| `guardians[i].lastNameAr`, `firstNameAr` | " | Arabic letters, `-`, space; ≤ 100 |
| `guardians[i].relationship` | yes | `FATHER` … `OTHER` |
| `guardians[i].phone` | required for the primary | raw input; the server normalizes to E.164 |
| `guardians[i].email` | no | lowercased, ≤ 254 |
| `guardians[i].primary` | exactly one `true` | |
| `addressText` | no | ≤ 300 |
| `student.lastNameFr/firstNameFr/lastNameAr/firstNameAr` | at least one complete script | as above |
| `student.birthDate` | no | ISO date; past, ≤ 30 years |
| `student.gender` | no | `MALE` / `FEMALE` |
| `student.establishmentId` | yes | in the caller's scope; the UI sends it even for single-establishment users |
| `student.matricule` | no | OWNER/DIRECTOR only; `^[A-Za-z0-9/-]{1,20}$` |
| `student.notes` | no | ≤ 500 |
| `confirmDuplicate` | no | boolean |

- **Response 201:** `studentId`, `matricule` (the success message shows it), `familyId`.
- **Errors:**
  - `400`: field errors with indexed paths (`guardians[0].phone`, `student.lastNameFr`), mapped onto inputs by the existing pattern
  - `409 guardian.phoneInUse`: needs the **index of the guardian** (field path) to mark the right input
  - `409 student.possibleDuplicate`: `matches[]` with `{id, matricule, names FR/AR, birthDate, establishmentId, inScope}`; for `inScope=false`, only names + establishment (Q5)
  - `409 student.matriculeInUse`
- **Sibling variant** (`POST` student in family `{familyId}`): the same student fields + `confirmDuplicate`.
- **Next matricule preview** for OWNER/DIRECTOR (read of `StudentNumbering`): `prefix`, `width`, `nextNumber` (or a formatted `nextMatricule`). The SECRETARY does not need it (Q8).

### 5.4 Phone lookup (AC-8): `GET` by phone

- **Input:** the raw phone. The server normalizes it and returns `200` (found) or `404`/empty (unknown), or `400 phone.invalid`.
- **Output:** `familyId`, `primaryGuardian {lastNameFr, lastNameAr}` (for "Famille X"), `guardians[]` (names, relationship, phone, primary; used by sibling mode), and `children[]`:
  - in scope: `{id, matricule, names FR/AR, status, establishmentId}`
  - out of scope: `{names FR/AR, establishmentId}` only, with no id
- **Rules:** same tenant only (AC-29); no audit (AC-32). The UI calls it on every valid number (debounced), so the endpoint needs a rate limit against enumeration (architect).

### 5.5 Student detail: `GET` student (writes `student.viewed`)

- **Student fields:** `id`, `version`, `matricule`, names FR/AR, `birthDate`, `gender`, `notes`, `establishmentId`, `status`, `archivedOn`, `archiveReason`, incomplete flags.
- **`family`:** `{id, guardians[] {names FR/AR, relationship, phone, email?, primary}, siblings[]}`. In-scope siblings: `{id, matricule, names, establishmentId, status}`. Out-of-scope siblings: `{names, establishmentId}` only.
- **`allowedActions`:** `edit`, `archive`, `restore`, `moveFamily`, `changeEstablishment`, `delete`, `history` (recommended; the UI hides buttons from it, and the server is still the gate).
- **Writes:**

| Request | Body | Errors |
|---|---|---|
| `PUT`/`PATCH` student | names, `birthDate`, `gender`, `notes`, `matricule` (OWNER/DIRECTOR), `version` | `409 resource.conflict` |
| archive | `archivedOn`, `reason` | |
| restore | — | |
| move to family | `targetFamilyId`, `version` | |
| change establishment | `establishmentId`, `version` | `409 student.inUse` |
| `DELETE` | — | `409 student.inUse`; the response tells whether the family was removed too |

- **Family search for the move dialog:** the same as the family list (`q`), restricted to families visible to the caller.

### 5.6 Family detail: `GET` family (writes `family.viewed`)

- **Fields:** `id`, `version`, `addressText`, `guardians[]` `{id, version, names FR/AR, relationship, phone, email, primary}`, `children[]` (in scope / out of scope as above), `activeChildrenCount`, `allowedActions`.
- **Writes:**

| Request | Body | Errors |
|---|---|---|
| update address | `addressText`, `version` | |
| add guardian | names, `relationship`, `phone`, `email` | `409 family.guardianLimit`, `409 guardian.phoneInUse`, `400 phone.invalid` |
| update guardian | the same + `version` | |
| set primary | — | 400 when the guardian has no phone (`guardian.phoneRequiredForPrimary`) |
| remove guardian | — | `409 guardian.cannotRemovePrimary` |
| delete family | — | `409 family.inUse` |

### 5.7 History: `GET` history for a student / a family

- **Query:** `page`, `size`.
- **Item:**
  - `occurredAt` (instant)
  - `actorDisplayName`, resolved at read time; when the user is gone, show "Ancien membre du personnel" (G11)
  - `actorRole`, the role at the time of the event if stored, else the current role
  - `action` code: the UI translates `audit.<code>`
  - `outcome` (`success` / `denied` / `error`)
- **Rules:** no names, phones or values of the record in the response, only codes (AC-31).

### 5.8 Settings → Matricules

- **`GET`:** `prefix`, `width`, `nextNumber`, `version`.
- **`PUT`:** `prefix` (`^[A-Z0-9-]{0,6}$`, the UI upper-cases it), `width` (4–8), `version`. Errors `400 studentNumbering.prefixFormat`, `409 resource.conflict`.

## 6. Accessibility notes

- **Contrast (light tokens):**
  - Body text `gray-800` on white is 14.7:1. Help text `gray-500` #6b7280 on white is 4.8:1, and 4.6:1 on `gray-50` (the name-pair background).
  - Primary button: white on `brand-500` is 4.8:1. Text links use `brand-600` (6.5:1).
  - Field errors use `red-600` #dc2626 (4.8:1 on white), as `FieldErrorText` does. Error callouts use `red-700` on `red-50`. Warnings use `amber-800` on `amber-50`.
  - **Badges:** the real `Badge` light variants use `-600` text (`text-green-600` on `green-50` is about 3.2:1, `text-amber-600` on `amber-50` about 2.9:1), below AA for 12 px text. The prototype uses `-700` text for "Actif", "Incomplet" and "Refusé". Recommendation: switch the light badge variants to `-700` text app-wide as a design-system item (same family as F-007 Q13). Frontend-dev should not fork the component in F-102.
  - Every status badge carries an icon **and** a word (ADR-0012 §3). The incomplete badge also has screen-reader text: "Fiche incomplète pour les documents officiels".
- **Keyboard order:**
  - **List:** skip link → header → sidebar → "Nouvelle inscription" → search → Statut → Établissement → table rows (name links) → pager. Row click is a mouse convenience; the name link is the keyboard target.
  - **Registration:** see §3.3 (phone → relationship → FR names → AR names → e-mail → primary radio), then "Ajouter un tuteur", the address, the student section in the same FR → AR order, the matricule radios, notes, then the sticky "Annuler" / "Enregistrer".
  - **Lookup callout:** its buttons sit right after the phone field in DOM order, so the secretary reaches "Ajouter l'élève à cette famille" with one Tab.
  - **Detail:** back link → "Modifier" → "Autres actions" → tabs → content.
  - **Menu:** "Autres actions" is a `menu` button (`aria-haspopup`, `aria-expanded`, arrows move, Esc closes and returns focus), as Base UI's `Menu` does.
- **Focus management:**
  - **Page navigation:** focus goes to the `<h1>` (`tabindex="-1"`), which announces the new page.
  - **Form dialogs** (Modifier, Archiver, Changer de famille, Changer d'établissement, Tuteur, Adresse): focus goes to the first field.
  - **Confirmation dialogs** (Restaurer, Supprimer, Rendre principal, Retirer, Supprimer la famille): focus goes to the title, so the screen reader reads the title and the consequence before the buttons. The destructive button is never the default focus.
  - **Duplicate dialog:** focus goes to "Revenir au formulaire" (the safe choice).
  - Focus is trapped inside dialogs; Esc and the × button close them (accessible name "Fermer").
  - **After closing a dialog:** focus returns to the trigger ("Modifier", "Autres actions", the guardian's "Modifier", "Ajouter un tuteur"). After archive, restore, move or establishment change, focus goes to the `<h1>`, and the green status is announced (`role="status"`). After a delete, focus goes to the list `<h1>` with the "Fiche supprimée." status.
  - **Errors:** the summary (`role="alert"`, `tabindex="-1"`) takes focus. Its links focus the fields. Each field error is referenced by `aria-describedby` together with its hint.
  - **Live regions:** the phone lookup result is polite (`role="status"`) and never moves focus. The search results container is polite (it announces the "no result" title). The incomplete warning is `role="note"` and is not re-announced on each keystroke.
- **Labels:**
  - Every input has a visible `<label for>`. Name labels say the script, "Nom (arabe)", because placeholder-only or column headings are not enough.
  - The FR/AR pair headings are visual only (`aria-hidden`), since the labels already carry the script.
  - Radio groups use `fieldset` + `legend` ("Motif", "Matricule").
  - The read-only establishment and matricule show as text with a label-like heading, not as disabled inputs.
- **Language and direction:**
  - Each name input has `lang` + `dir` for its script (Arabic `dir="rtl"` even in the French UI, French `dir="ltr"` in the Arabic UI). Screen readers then use the right voice, and the caret behaves.
  - Phone, e-mail, matricule and date inputs are `dir="ltr"`, right-aligned in the Arabic UI (`text-align: end`).
  - Free text (notes, address) uses `dir="auto"`.
  - Direction-dependent icons (back arrow, pager chevrons) get `rtl:rotate-180` / `data-flip-rtl`.
- **Touch targets (375 px):**
  - buttons, inputs, selects, menu items, radio rows and the language switch are ≥ 44 px tall
  - the icon buttons (menu, close) are 44 × 44
  - row actions in the family card stack and keep 44 px
  - dialogs become bottom sheets with full-width buttons
- **Zoom and reflow:** the layout reflows at 320 px width and 200 % zoom. Tables scroll horizontally inside their own container (existing `Table`), never the page.
- **Reduced motion:** the spinners and skeleton shimmer stop under `prefers-reduced-motion`.
- **No information by colour only:**
  - the archived row has a badge with a word
  - the incomplete marker has an icon, a word and screen-reader text
  - invalid fields have a red border, `aria-invalid` and a message

## 7. Questions for the user

| # | Question | Recommendation |
|---|---|---|
| Q1 | **Familles:** separate sidebar item, or a tab inside Élèves? | **Separate sidebar item** right under "Élèves". Each page then has its own title. The accountant goes straight to Familles for payment follow-up. Only one item is added. |
| Q2 | **Registration order:** guardian phone as the very first field of the form? | **Yes.** The phone is what detects an existing family (AC-8), so it comes before any name is typed. The secretary avoids typing names that would be discarded. |
| Q3 | **Household address in the registration form** (optional), or only later on the family detail? | **In the form, optional, one textarea.** It is part of the family the form creates (rule 3) and costs one field. |
| Q4 | **"Nouvelle inscription" wording.** AR: "تسجيل جديد" or "ترسيم جديد"? FR: keep "Nouvelle inscription" although F-103 class enrollment is also "Inscription"? | **AR "تسجيل جديد"**, keeping "الترسيم" for class enrollment (glossary). **FR "Nouvelle inscription"** (what secretaries say), with F-103 using "Inscription en classe" / "الترسيم في قسم" to tell them apart. Update the glossary. |
| Q5 | **Duplicate matches in another establishment:** what does the "Doublon possible" dialog show to a scoped secretary? AC-10 lists matricule, names and establishment for every match, while AC-28 limits out-of-scope students to name + establishment. | **Name + establishment only, no matricule, no link** (consistent with Q5 of the spec). That is enough to decide "same child or not" and to call the other school. |
| Q6 | **Archive date rules:** may it be in the future, or long ago? | **Not after today, no lower limit** (late paperwork happens). The "Date de départ" defaults to today. |
| Q7 | **Edit an archived student?** | **Yes** for writers (SECRETARY, DIRECTOR, OWNER): names may need fixing for a certificate after the child left. Archiving stays reversible only by OWNER/DIRECTOR. |
| Q8 | **Settings → Matricules for the DIRECTOR:** hidden or read-only? | **Hidden.** The DIRECTOR sees the next matricule in the registration form ("Automatique (prochain : 00013)"); only the OWNER configures it (rule 10). |
| Q9 | **Phone display:** Tunisian numbers grouped `+216 98 123 456`; foreign numbers as stored (`+33612345678`) without per-country grouping? | **Yes.** Per-country grouping needs a phone library (a new dependency); foreign numbers are rare. |
| Q10 | **Name order:** lists "Nom Prénom" (sorted by last name), titles "Prénom Nom"? | **Yes**, as in Tunisian school registers (lists) and letters (titles). The same rule applies in both scripts. |
| Q11 | **Mobile list:** hide columns (establishment, phone) and put the phone under the name, or turn rows into cards? | **Hide columns** and keep the existing `Table`, with no new component. The office screen only needs to stay usable at 375 px. |
| Q12 | **Historique:** show denied attempts (e.g. a refused delete) with a "Refusé" badge? `error` outcomes too? | **Show `success` and `denied`; hide `error`** (technical failures mean nothing to an owner). |
| Q13 | **Family Historique:** include the events of its guardians (`guardian.*`) next to `family.*`? | **Yes.** Guardians live inside the family page, and that is where an owner looks. |
| Q14 | **DIRECTOR and the family Historique:** allowed when the family has a child in their establishment? | **Yes**, the same rule as the family's visibility. |
| Q15 | **Edit student:** a dialog (like establishments) rather than a separate page? | **Dialog** (existing pattern, keeps the family block visible behind it). |
| Q16 | **After saving a registration:** land on the student (AC-1) or offer "Enregistrer et inscrire un autre" for sibling batches? | **Land on the student (AC-1)**, where "Ajouter un frère / une sœur" is one click away. Nothing new is added. |
| Q17 | **Fast duplicate warning:** check while typing (after the birth date) as well as the `409` on save? | **Only on save** (the dialog). Fewer calls and no noise. The spec's separate "duplicate check" endpoint is then not used by this UI (F-109 may use it). |
| Q18 | **Lookup on guardian 2..4 phones:** also offer "Ajouter l'élève à cette famille" when a non-primary phone matches? | **Yes**, the same callout under any phone. If two phones match two different families, only the first match is offered, and the other phone gets `guardian.phoneInUse` on save. |
| Q19 | **Read-only views:** hide write buttons, or show them disabled with a reason? | **Hide them**, with a "Consultation seule" badge (and the existing suspended banner). Disabled buttons on every row look broken to a non-technical accountant. |

### Decisions (Gate 1b, 2026-12-20)
The user approved the screens and every recommendation Q1–Q19 above. Spec gaps (§8) resolved as recommended: only the OWNER deletes a family with no student; ACCOUNTANT is scoped by establishment like other roles; names at most 100 characters; phone search ignores spaces; matricule width is a minimum (numbers grow, never truncated); the API returns `allowedActions` per record so the UI hides buttons without duplicating role/scope rules. The badge-contrast fix is a separate design-system item, not F-102.

## 8. Spec gaps the screens revealed (for the product owner)

- **G1 Duplicate disclosure (AC-10 vs AC-28).** What a scoped user may see of a matching student in another establishment. See Q5.
- **G2 Archive date validation.** It is undefined (AC-22 says "a date"). See Q6.
- **G3 Family history.** Which events it contains (Q13) and whether the DIRECTOR may open it (Q14). AC-33 names the family history but only defines DIRECTOR access for students.
- **G4 Phone match in guardians 2–4 and a double match.** AC-8 speaks of "a guardian phone" without saying what happens when two typed phones point to two different families (Q18).
- **G5 Other guardian data typed before "Ajouter l'élève à cette famille".** It is discarded, with a warning in the callout. Adding new guardians in the same sibling registration is not in the spec. The design says "add them from the family page".
- **G6 Families with no student.** By the scope rule ("visible when one of its students is in scope") a family left empty by a move or a deletion is visible to **nobody but the OWNER**, while AC-23 allows the DIRECTOR to delete it. Proposal: such families are visible to the OWNER only, so only the OWNER deletes them. Alternatively, keep visibility for the DIRECTOR who moved the last child, which is complex. Recommendation: OWNER only. Rule 10 would need an amendment.
- **G7 Move target scope.** AC-12 does not say which families a DIRECTOR may pick as the target. The design shows families visible to the caller. A DIRECTOR therefore cannot move a child into a family whose children are all in another establishment, and must ask the OWNER. Confirm.
- **G8 Width vs large numbers (AC-27).** The width is a minimum (zero-padding). When `nextNumber` has more digits than the width, the matricule simply grows (`width 4`, number 12345 → `12345`). Confirm, and say so in the spec, so nobody expects truncation.
- **G9 Search normalization of the query.** AC-18 defines "4 consecutive digits anywhere in the stored number", but not whether the query "98 12" (with a space) counts. Proposal: digits-only queries ignore spaces, dots and dashes.
- **G10 Accountant scope.** "ACCOUNTANT read-only in scope": accountants may hold organization-wide or establishment memberships. The UI follows the membership like the other roles. Confirm there is no special case.
- **G11 History actor display.** "Staff display name, resolved at display time": the spec does not say what shows for a removed staff account. Proposal: "Ancien membre du personnel" / "عضو سابق في الإطار".
- **G12 Plan-limit numbers.** AC-36 needs `planMaxStudents` and the active count on the list page for the OWNER. `/me` sends `activeTenantPlan` only to owners today; the architect should confirm whether `planMaxStudents` is in it.
- **G13 Name field length.** The spec gives no maximum for names. Proposal: 100 characters per field (the prototype uses 100).
- **G14 `allowedActions`.** Not in the spec. Recommended so the UI hides buttons without duplicating the role and scope logic (the backend stays the gate).
- **G15 Glossary additions.** "Adresse du foyer / عنوان السكن", "Date de départ / تاريخ المغادرة", "Consultation seule / الاطلاع فقط" (already in existing errors), "Fiche incomplète / ملف غير مكتمل", "Doublon possible" (already present), "Changer de famille / نقل إلى عائلة أخرى", "Autre établissement / مؤسسة تربوية أخرى".

## 9. Notes for frontend-dev

- Build to the prototype's layout, states and copy keys. Report deliberate deviations.
- Reuse the existing components:
  - `FieldText`, plus a new `FieldTextarea` / `FieldSelect` in the same shape
  - `WarningCallout`, `FormFeedback`, `InUseDialog` (generalize its texts), `SubNav`, `Table`, `Badge`, `Dialog`, `dropdown-menu`
  - `TenantBanners`, `use-form-draft`
- Keep phone normalization **for display and lookup triggering only** on the client. The server is the judge (AC-4).
- The registration draft is personal data of a minor, kept in sessionStorage. It is keyed per user and tenant and cleared on logout (existing `use-form-draft` rules). Clear it on success too.
- Do not log or send search terms, names or phones to any analytics (AC-34).
- The e2e stub needs: the phone lookup (known / unknown / out-of-scope child), the duplicate `409` with matches, `student.inUse` on delete, `guardian.phoneInUse`, `family.guardianLimit` and `resource.conflict`. Critical flows also run in `ar`.
