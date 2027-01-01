# Changelog

All notable changes to MySchool. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), grouped by release (see `docs/product/roadmap.md`).

## [Unreleased] — R2 "Pédagogie" (in progress)

### Added
- **F-201 Subjects, coefficients and the subjects of each teacher** ([#55](https://github.com/atefjlassi/myschool/pull/55); ADR-0031)
  - "Paramètres → Établissements → Matières": each level gets the usual Tunisian subjects in one action, after a preview, then the school corrects them, sets the order of the report card and adds its own subjects. Coefficients are filled in only where two sources agree; the others are marked "À compléter".
  - The owner or a director says what each teacher gives, in one or several classes at once. The page of a class has a tab "Matières et enseignants"; a teacher sees their own subjects in "Mes classes".
  - Coefficients belong to one school year. A subject that a teacher has leaves a level only after a question that names them, and is never deleted.
  - **FR :** Matières et coefficients par niveau à partir de la liste habituelle, matières de chaque enseignant dans ses classes, qui enseigne quoi dans chaque classe.

## [Unreleased] — R1 "Inscriptions & Paiements" (in progress)

### Added
- **F-101 Establishments & academic structure: setup wizard** ([#14](https://github.com/atefjlassi/myschool/pull/14); ADR-0014)
  - Setup wizard with resume: organization profile, establishments, academic year and terms (copy from another establishment), offered levels and sections from the Tunisian reference catalog (FR/AR), bulk class creation, services; Settings pages to edit everything afterwards.
  - Establishment scope: a director only reaches their own establishment(s); composite tenant foreign keys on every tenant table.
  - **FR :** Assistant de démarrage : établissements, année scolaire, niveaux et sections du programme tunisien, classes et services.
- **F-102 Families, students & guardians** ([#19](https://github.com/atefjlassi/myschool/pull/19); ADR-0014 §1b, ADR-0010 amendment)
  - Families (billing account), 1–4 guardians with one primary, students with FR/AR names and a matricule never reissued; phone lookup to link siblings, duplicate warning, archive / restore / move / delete-if-unreferenced.
  - Students scoped by establishment, families visible through their children; every change and detail view of minors' data audited (ids only), per-record history for owners and directors.
  - **FR :** Élèves, familles et tuteurs, avec historique des consultations et des modifications.
- **UI redesign of the existing screens** ([#21](https://github.com/atefjlassi/myschool/pull/21), [#22](https://github.com/atefjlassi/myschool/pull/22), [#23](https://github.com/atefjlassi/myschool/pull/23), [#24](https://github.com/atefjlassi/myschool/pull/24))
  - New sidebar and top bar, student page, family page and registration form; student and family lists with tabs, totals and filters; staff home page with figures, search and files to complete; setup wizard and settings with pre-filled school dates.
  - **FR :** Nouvelle présentation : menu, tableau de bord, listes avec onglets et filtres, fiches élève et famille, assistant de démarrage.
- **F-103 Enrollment into classes** ([#25](https://github.com/atefjlassi/myschool/pull/25))
  - Level and class at registration or later; "Classes" page with pupils and places left per class, bulk placement of up to 100 students, warning (never a refusal) when a class is full.
  - Change of class with a date and the earlier classes kept, cancellation, end on archive and return on restore; every change is audited.
  - **FR :** Inscription des élèves en classe, places libres, changement de classe avec historique.
- **F-109 Excel import: students and families** ([#26](https://github.com/atefjlassi/myschool/pull/26); ADR-0016)
  - Reads a school's own Arabic `.xlsx` (5 MB, 3000 rows at most): splits full names, groups children by phone, recognizes known families and possible duplicates; everything is checked and corrected on the page before saving, all or nothing.
  - Report after saving, list of earlier imports, undo while nothing was changed or used since; second phone number for a guardian.
  - **FR :** Import des élèves et des familles depuis Excel, avec vérification avant l'enregistrement et annulation possible.
- **F-104 Services, fee plans and discounts** ([#29](https://github.com/atefjlassi/myschool/pull/29); ADR-0017)
  - One fee plan per establishment and school year: prices per level, monthly, per term or once; sibling and staff discounts; draft, check, activation. A new price or discount starts from a chosen month, with its effect shown first.
  - Fees of each student by month, created and changed in the same transaction as the enrollment (change of level, archive, restore, change of establishment); canteen and transport subscriptions, up to 100 students at once; individual discounts, corrected amounts with a reason.
  - Totals per child and per family, "À vérifier" list for owners and directors, effect on the fees in the existing windows; every change is audited, without amounts or reasons. Payments come with F-105.
  - **FR :** Tarifs par niveau, remises fratrie et personnel, abonnements, frais de chaque élève et de chaque famille, liste « À vérifier ».
- **F-105 Payments, cheques and family receipts** ([#31](https://github.com/atefjlassi/myschool/pull/31); ADR-0018, ADR-0019, ADR-0014 §1b (h))
  - One payment for all the children of a family, in cash, cheques, traites and transfers, shared between the oldest months first or by hand; credit, refunds and cancellation with a reason. Nothing is edited or deleted, and only owners and directors cancel or refund.
  - Cheques and traites followed from reception to clearing, rejection or return: a month is "covered" until the money arrives.
  - Receipt PDF in French and Arabic, two copies on one A4 page, numbers without gap per school and school year, "Duplicata" and "Annulé"; daily cash page per person and per method.
  - What is paid, covered and left on the student and family pages. When a student who paid ahead leaves or changes level or school, the paid months are kept, released as credit, or decided later in "À vérifier".
  - **FR :** Paiements en espèces, chèques, traites et virements, reçus en français et en arabe, avoirs et remboursements, caisse du jour, reste à payer de chaque famille.
- **F-106 Payment table by class, unpaid families and cheques to deposit** ([#43](https://github.com/atefjlassi/myschool/pull/43); ADR-0027)
  - Table of a level or a class: students in rows, months in columns. One click marks a month paid in cash, with a receipt; the person who clicked can undo it for 10 minutes. A small window takes a cheque, a traite, a transfer, a part of the amount, or several months and children on one receipt.
  - "Impayés": families with a late amount, the highest first, with the phone to call, filters and search. "Chèques et traites": to deposit, to come, at the bank, rejected; up to 100 cheques marked deposited or cleared at once.
  - Home page: late amount, cheques to deposit and the school year in four parts for the owner. Only the owner sees totals in dinars for a class or the school; the others see numbers of families and cheques.
  - **FR :** Suivi des paiements par classe en un clic, familles en retard avec leur téléphone, chèques et traites à déposer, résumé des paiements sur le tableau de bord.
- **F-107 Staff accounts: director, secretary, accountant** ([#47](https://github.com/atefjlassi/myschool/pull/47); ADR-0028)
  - "Paramètres → Personnel": the owner invites directors, secretaries and accountants by e-mail, for one school or for all; a director does it for the secretaries and accountants of their own schools. The link can also be copied. At most 30 invitation e-mails per hour.
  - An access can be added, changed, removed or stopped, with effect on the next click of the person, and given back later. Stopping a director cancels the invitations they sent. The owner reads who did what in the "Historique" of each person.
  - An invitation for one school opens that school only. The platform console now shows the invitations of owners only.
  - **FR :** Comptes du personnel : inviter un directeur, un secrétaire ou un comptable par école, changer ou arrêter un accès, historique de chaque personne.
- **F-111 Teachers and their classes: "Mes classes"** ([#51](https://github.com/atefjlassi/myschool/pull/51); ADR-0029)
  - The owner or a director invites a teacher for one school, then adds or removes their classes of the current school year on their page in "Personnel". The page of a class names its teachers. When an access or a class stops, the teacher loses the classes at once.
  - A teacher has "Mes classes" as home page, made for the phone: the students of their own classes with names, matricule, girl or boy. No phone, family, age or money. Each opening of a class is written in the audit log.
  - Now 100 invitation e-mails per hour in place of 30.
  - **FR :** Enseignants : les inviter par école, choisir leurs classes ; chaque enseignant voit seulement les élèves de ses classes, sur son téléphone.
- **F-110 Opening balances: starting with MySchool in the middle of the year** ([#53](https://github.com/atefjlassi/myschool/pull/53); ADR-0030)
  - Before the prices are activated, two simple questions: since when MySchool charges, then what to do with the months before (nothing, by hand, Excel file).
  - For each student, what was still owed or paid ahead. A debt is late at once and is paid like any other amount; money paid ahead pays the next months, without a receipt and outside the daily cash page. Owners and directors only, with the history of each change.
  - Excel file with the students and their price already in it: the school writes what it received each month, MySchool calculates, and everything is checked on the page before saving.
  - **FR :** Soldes d'ouverture : commencer en cours d'année, saisir ce que chaque élève devait encore ou avait payé d'avance, à la main ou avec un fichier Excel.

### Changed
- "Paiements" opens on the table by class, and the list of payments is one of its tabs. A cheque "Reçu, à encaisser" is now "Reçu, à l'école", or "Remis à la banque" once it is deposited ([#43](https://github.com/atefjlassi/myschool/pull/43)).
- **Improvements from the manual tests** (IMP-001, IMP-003 to IMP-009, ADR-0024)
  - The result of every action shows in a toast; the language is chosen with flags; "Familles" is opened from "Élèves", whose search also finds a parent by name.
  - Settings, "Niveaux": a changed row is saved or undone in place. One window for the sibling discount, one for the staff discount. The Excel import reads the birth date, and the model has its column.
  - An archived organization can be reactivated; an account is blocked for a minute after 5 wrong passwords.
  - **FR :** Résultat de chaque action dans un message, langue avec des drapeaux, familles dans « Élèves », enregistrement dans la ligne, date de naissance dans l'import Excel.
- **Every page redrawn** ([#42](https://github.com/atefjlassi/myschool/pull/42); ADR-0026): a large title with the name in both languages and the key facts under it, flat sections in place of boxes, forms on one sheet with the help at the side, single messages on the chalkboard. Lists, dates, bank names and fold-out blocks are no longer the browser's own: a date is typed or chosen in a calendar, day first in French and in Arabic.
  - **FR :** Toutes les pages redessinées : grands titres, sections plus claires, formulaires sur une seule feuille, dates à taper ou à choisir dans un calendrier.
- **Dark green menu** ([#39](https://github.com/atefjlassi/myschool/pull/39); IMP-010, ADR-0025): the current page is a light tab joined to the content, with one chalk colour per section; also on a phone and in the setup wizard.
  - **FR :** Menu vert foncé, avec la page en cours en onglet clair et une couleur par rubrique.
- **New look** (ADR-0021, ADR-0022): stock shadcn/ui components on every page, soft green theme in light and dark, chalkboard home page, one colour per menu section and per level; the login page and the emails follow. It replaces the violet look of ADR-0020.
  - **FR :** Nouvelle apparence : tableau d'accueil, couleurs douces, mode sombre, une couleur par rubrique et par niveau.
- **Months of the school year** (ADR-0023): one box per month, paid, covered, late or to come, on the family page, in the student's "Frais" tab and on a new payment, where they fill in while the amount is typed. Student search in the top bar of every page (Ctrl + K), all the classes on one screen, plan-expiry banner on the home page only.
  - **FR :** Mois payés, en retard et à venir en un coup d'œil, recherche d'un élève depuis chaque page, classes sur un seul écran.
- A service that still has subscribers can no longer be deactivated ([#29](https://github.com/atefjlassi/myschool/pull/29)).
- Red buttons are a little darker, for readable text ([#29](https://github.com/atefjlassi/myschool/pull/29)).
- Archiving or moving a student is no longer refused because a later school year is already paid, and an amount already paid can be corrected ([#31](https://github.com/atefjlassi/myschool/pull/31)).
- "À vérifier" stays fast with a long list, and the thousands in amounts are easier to read ([#31](https://github.com/atefjlassi/myschool/pull/31)).

### Fixed
- In "Nouveau paiement", an amount typed before a slow page was ready is no longer lost: the fields open once the page is ready ([#45](https://github.com/atefjlassi/myschool/pull/45)).
- A receipt printed at the moment its payment is undone says "Annulé" ([#43](https://github.com/atefjlassi/myschool/pull/43)).
- In Arabic, the school year is written 2026-2027 everywhere: it was reversed in the title and the messages of the school year settings ([#42](https://github.com/atefjlassi/myschool/pull/42)).
- A red button at the bottom of a window is easy to read under the pointer and in the dark theme ([#42](https://github.com/atefjlassi/myschool/pull/42)).
- A person who is already owner of an organization can no longer be invited again to it, and the invitation form and the cash line of a payment stay on one line when an error shows (BUG-001, BUG-002).
- "À vérifier" forgets a change that was undone (a service taken again, a level put back): ending such an item could cancel months that were really due ([#31](https://github.com/atefjlassi/myschool/pull/31)).
- A school that is not set up yet is no longer shown as read-only to staff who can register students, and "Annuler l'import" is fully visible on a phone ([#27](https://github.com/atefjlassi/myschool/pull/27)).

### Documentation
- UML-style architecture diagrams (Mermaid) in `docs/architecture/`: system context, backend modules, use cases, domain model, sequences, state machines.

## [Unreleased] — R0 Foundation

**FR :** Socle technique du projet : backend, frontend, environnement local et intégration continue.

### Added
- **F-001 Foundation** ([#1](https://github.com/atefjlassi/myschool/pull/1), [#2](https://github.com/atefjlassi/myschool/pull/2))
  - Backend: Spring Boot 4.2 / Java 21 modular monolith (Spring Modulith), contract-first API generation from `docs/api/openapi.yaml`, Flyway baseline, `GET /api/v1/system/info`.
  - Frontend: Next.js 16 / React 19 as BFF (ADR-0007), typed server-only API client (openapi-typescript + openapi-fetch), placeholder home page showing the backend version.
  - Local stack: Docker Compose with PostgreSQL 18, Keycloak 26.8, Mailpit.
  - CI (GitHub Actions): OpenAPI lint, backend `mvnw verify` (Testcontainers), frontend lint / format / Vitest / build / Playwright smoke.
  - Fail-fast check for an unsupported Node (needs 64-bit Node ≥ 24).
- **F-002 Tenancy, authentication and app shell** ([#5](https://github.com/atefjlassi/myschool/pull/5); absorbs former F-003)
  - Tenant isolation: tenant only from the JWT `tenant_id` claim; PostgreSQL Row-Level Security (forced, non-owner app role, transaction-local settings); audited `runAsPlatform` for cross-tenant work (ADR-0002, ADR-0009).
  - Identity: Keycloak resource server, just-in-time users, memberships and roles, `/me`, tenant switch without logout, preferred language; RFC 9457 errors with i18n codes; no personal data in logs.
  - Keycloak realm import with FR/AR login and local dev users.
  - Frontend BFF login with openid-client (encrypted session cookie, refresh in `proxy.ts`) and FR/AR (RTL) app shell with organization and language switchers (ADR-0008).
  - **FR :** Connexion sécurisée, séparation stricte des données entre écoles, interface en français et en arabe.
- **F-004 Platform console** ([#7](https://github.com/atefjlassi/myschool/pull/7), [#8](https://github.com/atefjlassi/myschool/pull/8); absorbs the minimal platform audit from F-005)
  - Platform console (FR): organizations with plan, trial/active/suspended/archived lifecycle, search and filters; owner invitations (one-time link, resend, revoke); audit log page.
  - Public invitation pages (FR/AR): preview, account setup through a Keycloak "choose your password" email, accept; per-IP and per-invitation rate limits; token hashed, never logged.
  - Password reset by email and realm password policy; Keycloak emails in FR/AR (Mailpit locally, Brevo later).
  - Append-only audit log of platform actions, denied calls included, with request ids and no personal data (ADR-0010); explicit tenant entry for admins and invitations (ADR-0011).
  - App banners: suspended organization and plan expiring within 15 days (owners).
  - **FR :** Console plateforme : création des écoles clientes, abonnement, invitation du promoteur, journal d'audit.
- **F-006 One staff account per organization** ([#11](https://github.com/atefjlassi/myschool/pull/11), [#12](https://github.com/atefjlassi/myschool/pull/12); ADR-0013)
  - An account with a staff role belongs to one organization only; parent/student accounts may belong to several and keep the switcher. Enforced in the database (race-safe, no cross-tenant reads) and on invitation accept, send and resend (`409 invitation.accountInOtherOrganization`).
  - Dev users: `teacher.a@`, `teacher.b@`, `parent@` replace `teacher@`.
  - **FR :** Un compte du personnel appartient à une seule école ; les parents gardent un seul compte pour toutes les écoles de leurs enfants.
- **F-007 Branded login pages** ([#18](https://github.com/atefjlassi/myschool/pull/18); ADR-0015)
  - Keycloak login and e-mail theme `myschool` (split layout, FR/AR with RTL, no JavaScript required, no external requests, accessible); neutral errors that never reveal whether an account exists.
  - Themed password-reset and activation e-mails; the language chosen on the login page carries into the app, and the app language is kept in sync with Keycloak.
  - **FR :** Nouvelles pages de connexion MySchool en français et en arabe.

### Changed
- Frontend framework: Angular skeleton replaced by Next.js before any product feature (ADR-0007).
- Global identity (ADR-0003) restricted by ADR-0013: the tenant switcher is now for family-only accounts.

### Fixed
- Logout from the invitation accept page was refused (403): invitation pages now use `Referrer-Policy: strict-origin` (F-006).
