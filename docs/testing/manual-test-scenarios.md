# Manual test scenarios

Hand-run checks of what is built, to reproduce after each merge or before a demo. Automated tests (JUnit, Vitest, Playwright) remain the safety net; these scenarios check the real stack the way a user sees it.

**How to use**
- Run section 0 once, then any scenario. Each scenario is independent unless its preconditions say otherwise.
- Tick the result box. When something fails, report the scenario ID and step (e.g. *MT-F101-05, step 3*) with the backend and frontend logs.
- When a feature adds or changes behaviour, add or update its scenarios in the same PR.

**Scenario format**

> ### MT-Fxxx-nn — Title
> **Covers:** spec ACs · **As:** user · **Preconditions:** state needed
>
> | # | Action | Expected result |
> |---|---|---|
>
> **Result:** ☐ pass ☐ fail — notes

---

## 0. Setup

| # | Action | Expected result |
|---|---|---|
| 1 | Stop the backend and `next dev`; pull `main` | Up to date |
| 2 | Only when a release note says so (new Keycloak users or seed conflicts): `docker compose down -v`, then `docker compose up -d` | `docker volume inspect myschool_postgres-data --format '{{.CreatedAt}}'` shows today |
| 3 | Start the backend with the `local` profile | Starts without Flyway errors |
| 4 | `cd frontend; npm run dev` | http://localhost:3000 answers |

**Dev users** (local only, password `Dev-only-2026!`): `admin@`, `owner.a@` (Les Oliviers, fully set up), `secretary.b@` (El Amal), `teacher.a@` (Les Oliviers, classes 5B1 and 7B1), `teacher.b@` (El Amal, no class), `parent@` (both schools); domain `@myschool.local`.
**Tools:** Mailpit http://localhost:8025 (all emails) · Keycloak admin http://localhost:8180 · one **private window per user**.
**Dev invitation:** http://localhost:3000/fr/invitations/dev-only-invitation-token-el-amal-owner-b00 (owner of El Amal for `owner.b@myschool.local`; usable once per database reset).

---

## F-002 — Login, tenancy, app shell

### MT-F002-01 — Login, language, logout
**Covers:** AC-18, AC-20…22 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open http://localhost:3000 | Redirect to the Keycloak login page (French) |
| 2 | Log in as `owner.a@` | Home: "Bonjour" and the name; École Les Oliviers in the top bar; role Promoteur in the user menu |
| 3 | Switch language to العربية | Page in Arabic, right-to-left, Arabic font |
| 4 | Switch back to Français, then log out | Back to the login page; Back button shows no protected data |

**Result:** ☐ pass ☐ fail —

### MT-F002-02 — Organization switcher (family account)
**Covers:** AC-21, AC-23 (since ADR-0013 for family-only accounts) · **As:** `parent@`

| # | Action | Expected result |
|---|---|---|
| 1 | Log in as `parent@` | Header shows the organization switcher |
| 2 | Switch to the other school | Page reloads with the other organization's name; no logout |
| 3 | Log in as `teacher.a@` in another private window | No switcher (staff account, one organization) |

**Result:** ☐ pass ☐ fail —

### MT-F002-03 — Sidebar and top bar
**Covers:** AC-21, UI redesign (`docs/design/ui-redesign/`) · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Log in | Sidebar with the logo, "Tableau de bord" (current item: a light tab joined to the page), Élèves, Paramètres; no item for a feature that is not built. Top bar: school name, language, name with role |
| 2 | Click "Paramètres" | Submenu opens: Organisation, Établissements, Matricules; no page change |
| 3 | Open "Matricules", then close the submenu | The page stays; the light tab is on "Paramètres" because the current page is inside |
| 4 | Click the round handle on the sidebar edge, then reload | Icons only, with a tooltip on each; still collapsed after the reload |
| 5 | Click the handle again, switch to العربية | Full sidebar on the right; arrows point the other way |
| 6 | Reduce the window under 768 px, open the menu button | Same menu in a panel; choosing a page closes it |
| 7 | Log in as `teacher.a@` | Only "Mes classes" (F-111) |

**Result:** ☐ pass ☐ fail —

---

## F-004 — Platform console, invitations, passwords, audit

### MT-F004-01 — Organizations: create, edit, filter
**Covers:** AC-1, AC-10, AC-12 · **As:** `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | Log in as `admin@` | Lands on `/fr/platform/organizations` |
| 2 | Filter by status, search "oliv", sort | List updates; the URL keeps the filters |
| 3 | "Nouvelle organisation" → "École Test" | Created in **Essai** (trial), slug generated |
| 4 | Edit name and phone | Saved; slug editable only while in trial |
| 5 | Open the same organization in two tabs, save in both | Second save shows a "modified elsewhere" error |
| 6 | As `owner.a@`, open `/fr/platform/organizations` | Forbidden page; no console link in the user menu |

**Result:** ☐ pass ☐ fail —

### MT-F004-02 — Status lifecycle and banners
**Covers:** AC-7, AC-8, AC-9, AC-11 · **As:** `admin@`, then `owner.a@` / `teacher.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | As `owner.a@`, open the home page | Plan-expiry banner (owner only), FR and AR |
| 2 | As `owner.a@`, open Élèves; then as `teacher.a@`, the home page | No expiry banner |
| 3 | As `admin@`, suspend Les Oliviers | Only allowed transitions offered |
| 4 | As `owner.a@` or `teacher.a@`, reload | "Suspended" banner on every page, read-only |
| 5 | As `admin@`, reactivate Les Oliviers | Banner gone |
| 6 | Archive "École Test" (only a test organization): type the slug to confirm | Archived; the only button is "Réactiver" |
| 7 | "Réactiver", confirm | "Suspendue": its data and users are back, read-only. "Activer" opens it completely |

**Result:** ☐ pass ☐ fail —

### MT-F004-03 — Owner invitation, end to end
**Covers:** AC-2…6, AC-14, AC-15, AC-22 · **As:** `admin@`, then the invitee · **Preconditions:** an open organization (e.g. École Test)

| # | Action | Expected result |
|---|---|---|
| 1 | Invite `owner.test@myschool.local` as owner (language FR) | Dialog shows the link **once**, with copy |
| 2 | Open Mailpit | Invitation email received (try another invite in AR: Arabic subject) |
| 3 | Open the link in a private window | Public preview: organization, role, expiry; `/ar/...` works in RTL |
| 4 | "Créer mon compte" | Keycloak "choose your password" email in Mailpit |
| 5 | Follow it; fill the profile; try a weak password first | Policy message; then a valid password is accepted |
| 6 | Back on the invitation page: log in, accept | Lands on `/fr/setup/organization` with the new organization active |
| 7 | Invite someone else, then "Renvoyer" | Old link shows invalid; new link works |
| 8 | "Révoquer" another invitation | Link shows revoked |
| 9 | Change one character of a link | "Not found" |
| 10 | On a computer, invite `owner.test@myschool.local` again (accepted in step 6) | Refused under the email field: "Cette adresse appartient déjà à un membre de cette organisation…"; no new e-mail in Mailpit. The field, the language list and the button stay on one line |

**Result:** ☐ pass ☐ fail —

### MT-F004-04 — Password reset
**Covers:** AC-14…16 · **As:** anonymous

| # | Action | Expected result |
|---|---|---|
| 1 | Keycloak login → "Mot de passe oublié ?" → `owner.a@myschool.local` | Reset email in Mailpit |
| 2 | Follow it; try the username as password, then a valid one | Policy refuses the first, accepts the second |
| 3 | Repeat step 1 with an unknown email | **Same** confirmation message; no email sent |
| 4 | Repeat from `/ar` | Arabic page and email |

**Result:** ☐ pass ☐ fail — *(owner.a@ now has the new password until the next reset)*

### MT-F004-05 — Audit log
**Covers:** AC-17…21 · **As:** `admin@` · **Preconditions:** after MT-F004-01…03

| # | Action | Expected result |
|---|---|---|
| 1 | Open `/fr/platform/audit` | Create, edit, status, invite, resend, revoke, account request, accept: with actor, Tunis time, request id |
| 2 | Filter by organization, action, dates | List filtered |
| 3 | Read the rows | No email, phone or person name anywhere |
| 4 | As `owner.a@`, try a console URL; back as `admin@` | A **denied** entry appears |

**Result:** ☐ pass ☐ fail —

---

## F-006 — One staff account per organization

### MT-F006-01 — Console refuses an account bound elsewhere
**Covers:** AC-8, AC-9 · **As:** `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open El Amal → invite `teacher.a@myschool.local` as owner | Error under the email field ("appartient déjà à un compte d'une autre organisation"); no email in Mailpit |
| 2 | Same with `parent@myschool.local` | Same error |
| 3 | Invite a new address, e.g. `owner.new@myschool.local` | Works as in MT-F004-03 |

**Result:** ☐ pass ☐ fail —

### MT-F006-02 — Logout from the accept page
**Covers:** AC-7 (logout), F-004 fix · **As:** `owner.a@` · **Preconditions:** dev invitation not yet used

| # | Action | Expected result |
|---|---|---|
| 1 | Open the dev invitation link, choose "J'ai déjà un compte", log in as `owner.a@` | Accept page |
| 2 | Click accept | "Wrong account" message with a logout button |
| 3 | Click logout | Keycloak login page (no 403) |

**Result:** ☐ pass ☐ fail — *(the invitation stays usable for MT-F101-01)*

---

## F-101 — Setup wizard and settings

### MT-F101-01 — Enter an empty school through the invitation
**Covers:** AC-1 · **As:** invitee `owner.b@myschool.local` · **Preconditions:** dev invitation not yet used

| # | Action | Expected result |
|---|---|---|
| 1 | Open the dev invitation link → "Créer mon compte" | Email in Mailpit |
| 2 | Set the password, log in, accept | Lands on `/fr/setup/organization` (El Amal) |

**Result:** ☐ pass ☐ fail —

### MT-F101-02 — Organization and establishments
**Covers:** AC-2, Gate 2 Q2, Decision 1 · **As:** `owner.b@`

| # | Action | Expected result |
|---|---|---|
| 1 | Organization step | French legal name read-only; Arabic name, tax ID, phone, email, addresses editable |
| 2 | Establishments: tick Primaire + Préparatoire, answer **no** to "same director for all cycles" | One establishment per cycle is created |
| 3 | Leave the Arabic name empty | Warning, not blocking |
| 4 | Check the document header preview | Name, address, phone shown |

**Result:** ☐ pass ☐ fail —

### MT-F101-03 — Academic year and terms
**Covers:** AC-3a, AC-3b, AC-4 · **As:** `owner.b@`

| # | Action | Expected result |
|---|---|---|
| 0 | Open the step on the first establishment | 2026-2027 is pre-filled: 15/09/2026 – 30/06/2027; terms 15/09 – 13/12, 28/12 – 14/03, 29/03 – 30/06; a note says these are the usual dates |
| 1 | Make two terms overlap | Error on the term's date field |
| 2 | Put a term outside the year | Error on that field |
| 3 | Valid year 2026-2027 with 3 terms | Saved; next step |
| 4 | Change a date, then "Revenir aux dates habituelles" | The usual dates are back; nothing saved before "Enregistrer et continuer" |
| 5 | Second establishment | Starts from the dates of the first one, with a note naming it; editable |
| 6 | Change the year to 2027-2028 on an untouched form | 15/09/2027 – 30/06/2028, empty terms, note "calendrier national pas encore disponible" |

**Result:** ☐ pass ☐ fail —

### MT-F101-04 — Levels, classes, services
**Covers:** AC-5, AC-6, AC-7, AC-7a · **As:** `owner.b@`

| # | Action | Expected result |
|---|---|---|
| 1 | Levels step; change a short code | Levels of the chosen cycles pre-ticked, names in both languages; the new code is used for the class names |
| 2 | (Secondary establishment) save 2ème–4ème without a section | Refused |
| 3 | Classes: type 3 classes and 30 places for a level | Names 7B1, 7B2, 7B3 appear at once; the total and the button count every level |
| 4 | "Changer la façon de nommer": letters, then rename one class to an existing name | 7BA, 7BB…; the duplicate is refused and nothing is created |
| 5 | "Créer … classes et continuer" | Every level's classes are created together |
| 6 | Services: tick Cantine, "Ajouter un autre service" | Saved; going back and unticking Cantine deactivates it |
| 7 | "Vérifier et terminer" | One row per establishment (year, levels, classes, services), what is missing in Arabic, next actions |

**Result:** ☐ pass ☐ fail —

### MT-F101-05 — Resume and language
**Covers:** AC-1a, AC-11 · **As:** an owner with unfinished setup (e.g. a new organization from MT-F004-03)

| # | Action | Expected result |
|---|---|---|
| 1 | "Terminer plus tard" half-way; log out; log back in | Home, not the wizard: a card with the steps done, the next step and "Reprendre la configuration", which opens that step |
| 2 | Type in a form without saving, switch to العربية | Input kept; RTL; catalog labels in Arabic |
| 3 | Phone width (375 px) | Steps folded behind "Voir les étapes"; no sideways scroll |
| 4 | Finish the wizard; open the home page | The card is gone |

**Result:** ☐ pass ☐ fail —

### MT-F101-06 — Settings after setup
**Covers:** AC-8a, AC-9, AC-13 · **As:** `owner.a@` (Les Oliviers is fully set up)

| # | Action | Expected result |
|---|---|---|
| 1 | Log in | Home, without the setup card |
| 2 | "Paramètres" → organization, establishments, year, levels, classes, services | Everything editable with the same rules |
| 2b | "Établissements" | Each card: cycle, year, classes, active students, "Configuration terminée" or the steps left |
| 3 | "Niveaux": untick a level that has classes, save | A confirmation says how many classes are deactivated; then the level is unticked with "Désactivé" |
| 4 | Reactivate one of its classes | Refused ("Ce niveau n'est pas ouvert cette année.") |
| 5 | Tick the level again, save | Active again; the class can now be reactivated ("Modifier" → "Réactiver") |
| 5b | "Classes": "Ajouter une classe", then "Créer plusieurs classes" | The next name is proposed; the preview lists the names before creating |
| 5c | Add an establishment | Its card shows the steps left; "Terminer la configuration" opens its first step and ends in its settings |
| 5d | "Niveaux": change the short codes of two levels, "Enregistrer" in the row of the first | Both rows were marked "Non enregistré"; only the first is saved, a green toast says "Enregistré."; the bar at the bottom says "1 changement non enregistré" |
| 5e | "Annuler" in the second row; change it again and click another menu item | The old code is back; then "Quitter sans enregistrer ?" |
| 6 | As `admin@`, open the audit page | Organization / establishment changes and "setup completed" listed |

**Result:** ☐ pass ☐ fail —

---

## F-007 — Branded login pages

Precondition for every F-007 scenario: the stack was recreated once after F-007 (`docker compose down -v`, then `docker compose up -d`, section 0 step 2), so Keycloak has the `myschool` theme and the new realm settings. Without it you still see Keycloak's generic page.

### MT-F007-01 — Login page look, FR/AR, desktop and phone
**Covers:** AC-1…5, AC-7 · **As:** anonymous

| # | Action | Expected result |
|---|---|---|
| 1 | Open http://localhost:3000/fr on a desktop-width window | MySchool login page: form on the left, black panel on the right with "M", "MySchool", "Bienvenue sur MySchool" **and** "مرحبًا بكم في MySchool", tagline in French. Tab title "Connexion · MySchool". Focus in the e-mail field |
| 2 | Check the form | "Adresse e-mail", "Mot de passe" with an eye button, "Mot de passe oublié ?" under the password, "Se connecter", line "Les comptes MySchool sont créés sur invitation." No "remember me", no "create account" |
| 3 | Click the flag of Tunisia, "ع" (top corner) | Same page in Arabic, right to left: form on the right, panel on the left. E-mail and password text still typed left to right |
| 4 | Open http://localhost:3000/ar in a fresh private window | The login page opens directly in Arabic |
| 5 | Phone width (DevTools, 390 px) in FR and AR | Panel becomes a dark band at the top ("M MySchool · Bienvenue · مرحبًا بكم"), form below, no sideways scroll, typing in a field does not zoom (iPhone) |
| 6 | DevTools → Network, reload | Every request goes to `localhost:8180` (no Google Fonts, no CDN) |

**Result:** ☐ pass ☐ fail —

### MT-F007-02 — Failed sign-in never tells who has an account
**Covers:** AC-8…12 · **As:** anonymous, then `admin@` (Keycloak admin console)

| # | Action | Expected result |
|---|---|---|
| 1 | Sign in as `teacher.b@myschool.local` with a wrong password | Red alert "Adresse e-mail ou mot de passe incorrect." plus the hint about a block of a few minutes. E-mail kept, password empty, screen reader announces the alert |
| 2 | Sign in with `nobody@myschool.local` and any password | **Exactly the same** alert |
| 3 | Submit five wrong passwords for `teacher.b@`, then the right one | Still the same alert (temporary lock), no "account locked" text and no minutes. Wait one minute without trying: the right password works |
| 4 | Keycloak admin: disable `teacher.b@`; sign in with the **right** password | "Ce compte est désactivé. Contactez l'administration de votre école." With a wrong password: the step 1 alert. Re-enable the user afterwards |
| 5 | Double-click "Se connecter" with valid credentials | Button shows "Connexion en cours…" and is disabled; you land in the app once |

**Result:** ☐ pass ☐ fail —

### MT-F007-03 — Forgot password, reset e-mail, expired link
**Covers:** AC-15…17, AC-22…26, AC-30, AC-32, AC-33 · **As:** anonymous · **Preconditions:** a user whose password you may change (e.g. the owner created in MT-F004-03)

| # | Action | Expected result |
|---|---|---|
| 1 | Type the e-mail on the login page with a wrong password, then "Mot de passe oublié ?" | "Mot de passe oublié" page, e-mail prefilled, "Retour à la connexion" link with a back arrow |
| 2 | Empty the field and submit (DevTools: remove `required`) | "Veuillez corriger les points suivants :" with a link, and "Saisissez votre adresse e-mail." under the field |
| 3 | Submit the user's e-mail, then an unknown e-mail | Both times the login page with the green "Vérifiez votre boîte e-mail" alert (valid 30 minutes, check spam), same text. Mailpit: one e-mail, for the real user only |
| 4 | Open the e-mail in Mailpit (HTML and Text tabs) | MySchool layout, no image, a single button/link, "30 minutes", in the user's language. Request it again from the **Arabic** page after clicking "العربية" on that page: the e-mail is in Arabic and right to left |
| 5 | Open the link in **another** browser; type the current password | "Choisissez votre mot de passe" page; rules always shown; error "Vous avez déjà utilisé ce mot de passe récemment…", both fields emptied, the history rule turns red |
| 6 | Enter a valid new password ("Me déconnecter de mes autres appareils" is checked) | "Mot de passe modifié" with "Se connecter" (or Keycloak signs you straight into the app) |
| 7 | Open the same e-mail link again | "Lien expiré ou déjà utilisé" with "Demander un nouveau lien" |

**Result:** ☐ pass ☐ fail —

### MT-F007-04 — Account activation from an invitation
**Covers:** AC-18…24, AC-27, AC-32 · **As:** `admin@`, then the invitee · **Preconditions:** an open organization

| # | Action | Expected result |
|---|---|---|
| 1 | Invite `owner.f007@myschool.local` as owner (language FR); on the public page "Créer mon compte" | Mailpit: "Activez votre compte MySchool" e-mail listing 2 steps, "24 heures" |
| 2 | Follow the link | "Activez votre compte" page: steps "Vérifier votre nom", "Choisir votre mot de passe", "Ce lien est personnel. Ne le partagez pas.", "Commencer" |
| 3 | "Commencer"; empty the first name and submit (remove `required`) | "Vos informations": e-mail shown read-only; error "Saisissez votre prénom." with the summary |
| 4 | Fill first and last name, "Continuer" | "Choisissez votre mot de passe" |
| 5 | Try in turn: empty, two different passwords, `Short-1!`, the e-mail address, 129 characters | One error at a time, both fields emptied: "Saisissez un mot de passe." / "Les deux mots de passe ne sont pas identiques." (under the confirmation) / "…au moins 10 caractères." (length rule turns red) / "…pas être votre adresse e-mail." / "…pas dépasser 128 caractères." |
| 6 | Valid password | "Votre compte est prêt" → "Continuer" → app accept page; log in and accept as in MT-F004-03 |
| 7 | Repeat steps 1–2 with an invitation in AR | Arabic e-mail and pages, right to left |

**Result:** ☐ pass ☐ fail —

### MT-F007-05 — Language chosen on the login page carries into the app
**Covers:** AC-34…36 · **As:** `teacher.b@` (French), `teacher.a@` (Arabic), `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | Private window: open http://localhost:3000/fr?x=1; on the login page click the flag of Tunisia; sign in as `teacher.b@` | The app opens at `/ar?x=1`, in Arabic. A later login from another browser also opens in Arabic (preference saved) |
| 2 | New private window: open `/ar`, click the flag of France on the login page, sign in as `teacher.b@` | The app opens at `/fr` (restores the French preference) |
| 3 | New private window: open `/fr`, sign in as `teacher.a@` **without** touching the language switch | Stays on `/fr` (no switch happened) |
| 4 | New private window: login page, click the flag of Tunisia, sign in as `admin@` | The platform console opens in French, no error. Then repeat with the flag of France to restore |
| 5 | Stop Keycloak (`docker compose stop keycloak`), then in the app change the language in the header; start Keycloak again | A red toast "Le service d'identité est indisponible…", which stays until it is closed; the language does **not** change (nothing saved) |

*Known limitation (accepted):* with a French preference, opening `/ar/...` and clicking "Français" on the login page is not detected; you land on `/ar/...`.

**Result:** ☐ pass ☐ fail —

### MT-F007-06 — Logout, page expired, error pages
**Covers:** AC-28…31 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Log in, then log out from the user menu | No Keycloak page: back on the login page |
| 2 | Log in, then open http://localhost:8180/realms/myschool/protocol/openid-connect/logout?client_id=myschool-web&post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A3000%2F | "Se déconnecter ?" with "Se déconnecter" and "Retour à MySchool"; confirming signs you out (back to the app login, or "Vous êtes déconnecté" with "Se reconnecter") |
| 3 | On the login page submit a wrong password, press the browser Back button, then submit again | "Cette page a expiré" with "Recommencer la connexion" and "Continuer là où j'en étais" (if Keycloak shows it) |
| 4 | Log in as `owner.a@`, then open an activation link of another invitee in the same browser | "Une autre session est ouverte", `owner.a@` is **not** named, "Se déconnecter" button |
| 5 | Open http://localhost:8180/realms/myschool/login-actions/action-token?key=x | "Lien expiré ou déjà utilisé", no technical text |

**Result:** ☐ pass ☐ fail —

### MT-F007-07 — Keyboard and no JavaScript
**Covers:** AC-37…40 · **As:** anonymous

| # | Action | Expected result |
|---|---|---|
| 1 | On the login page press Tab repeatedly | Order: Français, العربية, e-mail, password, eye button, "Mot de passe oublié ?", "Se connecter"; a clear black outline on each |
| 2 | Eye button with Enter | Password shown, the button label changes to "Masquer le mot de passe"; again to hide |
| 3 | DevTools → disable JavaScript; sign in, request a reset, follow an activation link to the end | Everything works; only the eye button and the "Connexion en cours…" state are missing |

**Result:** ☐ pass ☐ fail —

---

## F-102 — Families, students and guardians

Local seed: Les Oliviers (one establishment) has 10 families and 12 students `00001`…`00012` (`00008` Nour Dridi and `00012` Malek Chaabane archived); the next matricule is `00013`. Phones are `+216 20 000 101`…`112` (Hammami Sami: `+33600000104`). El Amal has no student. Yassine Ben Salah is `/fr/students/0193b1c2-7a00-7000-8000-000000000c01`.

### MT-F102-01 — Student list, search and filters
**Covers:** AC-17…AC-19c, `docs/design/ui-redesign` · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Sidebar "Élèves" (no "Familles" in the menu: it is a button next to the title, with the number "à compléter") | Tabs Actifs 10, À compléter, Archivés 2, Tous 12; 10 active students sorted by last name, 25 per page; columns Élève, Classe, Âge, Matricule, Tuteur principal (name and family), Téléphone (a call button); no establishment column (one establishment); "Élèves" is highlighted in the sidebar, and stays so on a student's file |
| 2 | Look at `00007` and `00006` | `00007` shows the Arabic name with the tag "en arabe" and the badges "Nom français manquant" and "Date de naissance manquante", age "—"; `00006` shows "Nom arabe manquant" |
| 3 | Search `ياسين`, then `00009`, then `20 000 109` (with spaces), then `y` | 1 row (Yassine); 1 row (Aziz); 2 rows (Sassi children); the hint "Saisissez au moins 2 caractères." |
| 4 | Search `Zzzz` | "Aucun élève trouvé" with "Effacer la recherche"; with `Dridi` (archived) there is also "Chercher aussi parmi les archivés" |
| 5 | Tab "Archivés" | Gray note about archived students; Nour and Malek (the "Archivé" badge shows only on the tab "Tous"); the URL keeps `status=ARCHIVED`; Back restores the previous result |
| 6 | Switch to العربية | RTL; Arabic names first, sorted by Arabic last name; Adam Mansouri shows his French name with the tag "بالفرنسية"; phones and matricules stay left-to-right |
| 7 | On a computer, then at phone width (375 px, or DevTools) | Tabs and search visible at the top; the filters are behind a "Filtres" button at both widths; open it, pick "Fille": the button shows `1`; no horizontal scroll |
| 8 | Tab "À compléter", then Sexe "Fille", then Âge "6 à 11 ans" | The tab stays selected and every total follows the filters; each filter shows as a chip; a student without a birth date is in no age group |
| 9 | Remove one chip, then "Tout effacer" | The filter, then all filters, are gone; the tab and the search stay |
| 10 | Search `Zzzz`, then "Effacer la recherche" | The list is back and the search box is empty |

**Result:** ☐ pass ☐ fail —

### MT-F102-01b — Family list
**Covers:** AC-20…AC-20b, AC-28 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Élèves" → button "Familles" | Tabs Avec élèves actifs, À compléter, Sans élève actif with their totals; each row: family name in French and Arabic, primary guardian and relationship, call button, one button per active child |
| 2 | Search `Yassine` (a child), then `Trabelsi` (a guardian), then `20 000 109` | Famille Ben Salah; Famille Ben Salah; Famille Sassi |
| 3 | Click a child's name; go back; click the phone | The student's page; the phone app opens |
| 4 | Tab "À compléter" | Families with an active child and a guardian name missing in one language, with the badge "Nom arabe manquant" or "Nom français manquant" |
| 5 | Tab "Sans élève actif" | Families whose children are all archived, or without a child |
| 6 | With a second establishment and a child of the same family in each, as a director of the first one | Only the child of your establishment is named, then "+ 1 dans un autre établissement"; searching the other child's name finds nothing |

**Result:** ☐ pass ☐ fail —

### MT-F102-01c — Home page
**Covers:** AC-37 · **As:** `owner.a@`, then an accountant, then `teacher.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open the home page | On the board: date, greeting, student search, "Nouvelle inscription" and "Nouveau paiement". "À faire": students without a class, then incomplete files with up to 3 of them and what is missing. "L'école": school year, Élèves actifs, Familles, Classes. The 5 latest registrations, newest first |
| 2 | Compare with the lists | Élèves actifs and the incomplete files equal the tabs of the student list; Familles equals "Avec élèves actifs" |
| 3 | Type `yassine` in "Trouver un élève", Enter | The student list with the result, on the tab "Tous" |
| 4 | "À faire" → "Compléter" | The student list on "À compléter" |
| 5 | Switch to العربية, then phone width | RTL, Arabic names first; no horizontal scroll |
| 6 | As the accountant | Same page for their establishment, with "Nouveau paiement" but without "Nouvelle inscription"; the classes can be opened, not filled |
| 7 | As the teacher | The board with the date and the greeting only, then "Mes classes" (F-111), no figures of the school |

**Result:** ☐ pass ☐ fail —

### MT-F102-01d — Look of the app (ADR-0021 to ADR-0023, ADR-0025, ADR-0026)
Any staff account, on a computer, on a phone and in Arabic.

| # | Do | Expect |
|---|---|---|
| 1 | Open the home page for the first time today, then reload | The chalk writes the date and the greeting in under 2 seconds; after the reload the board is already written. Pale green page, dark green menu with one light colour per icon, dark green main button |
| 2 | Open Élèves, Paiements, Services, Tarifs, Classes | The light tab of the menu slides to the current item and is joined to the page by two curves; the line under the title has the colour of the menu icon; same title row, tables and tabs on each |
| 3 | User menu (your name), "Affichage" → "Sombre" | The page turns dark at once and stays dark after a reload, on every page and after changing the language |
| 4 | Still in dark, open a student with missing data, then Paiements | Green, amber and red labels are easy to read; no white block |
| 5 | Open a receipt and print it, in dark | Black on white on paper |
| 6 | "Affichage" → "Clair" | Back to light |
| 7 | Click the button before the school name, or press Ctrl + B (Cmd + B on a Mac) | The menu becomes a row of icons with their name on hover, and the icons do not move sideways; the choice stays after a reload |
| 8 | Open a student, then a family, a class and a payment | A trail above the title ("Élèves > name"); its first part goes back to the list |
| 9 | On a phone, open Élèves | Columns are hidden as before; nothing cut off; no sideways scroll of the page. In the menu, the current page is a light block with round corners |
| 10 | Tarifs, scroll the prices sideways | The first column stays and hides what passes under it |
| 11 | Switch to العربية | Menu on the right, its tab joined to the page on the left side; arrows of the trail reversed |
| 12 | Compare a student in the list, on the student page and in Classes | Same colour for the level everywhere (initials, class label, class bars); a student without a class level has a plain ring |
| 13 | Save a payment | A green tick is drawn above "Enregistré" |
| 14 | Turn on "reduce motion" in the system settings, delete the cookie `myschool_board`, open the home page | Everything is shown at once, nothing moves |
| 15 | Sign out | The login page has the same green button, and its side panel is the chalkboard (always light) |
| 16 | On a computer, open a class, press Ctrl + K (Cmd + K on a Mac), type a name, Enter | The cursor goes to the search of the top bar; the student list opens with the result, archived students included |
| 17 | Press the same keys on the home page, then on Élèves | The cursor goes to the search of the page; there is no second field in the top bar |
| 18 | On a phone, touch the magnifier in the top bar | The student list opens |
| 19 | On Élèves, type a name and at once click "Familles"; again with a tab in place of "Familles" (slow network in the browser tools) | The family list opens and stays; the tab opens, then the search applies to it |
| 20 | Open a student, a family, a class, a payment and an establishment | Large title, the name in the other language beside it (under it on a phone), then one line of key facts; the parts below are separated by a thin line, no box inside a box |
| 21 | Open an address that does not exist, then a bad invitation link | The message is on the chalkboard, with a button back to the home page for the first |

**Result:** ☐ pass ☐ fail

### MT-F102-01e: Lists, dates and fold-out blocks (ADR-0026)
**As:** `owner.a@`, on a computer, then on a phone, then in Arabic.

| # | Action | Expected result |
|---|---|---|
| 1 | "Nouvelle inscription", open "Lien de parenté" with the mouse, then with Tab, Space, the arrows and Enter | The list has the look of the app; the choice is kept, Escape closes the list without a change |
| 2 | "Date de naissance": type `14032016` | The field shows 14/03/2016, the slashes come by themselves |
| 3 | Type `31022016`, then save | A message on the field; nothing is saved |
| 4 | Click the calendar in the field, change the year and the month, choose a day | Weeks start on Monday; the window closes and the day is in the field |
| 5 | Paiements, filters "Du" and "Au" | The list changes when a whole day is typed, not before; emptying the field removes the filter |
| 6 | "Nouveau paiement", add a cheque, type `bi` in "Banque" | The banks that match are proposed; another name can be written too |
| 7 | Settings, "Niveaux": "Ouvrir aussi des niveaux", then again | The block opens and closes under its title; a level ticked inside stays ticked |
| 8 | Same in العربية | Lists and calendar open on the right side, the month reads from right to left, dates stay 14/03/2016 |
| 9 | On a phone | Choices and days are easy to touch; the calendar fits on the screen |

**Result:** ☐ pass ☐ fail

### MT-F102-02 — New registration with two guardians
**Covers:** AC-1…AC-7, AC-25, design §3.3 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Nouvelle inscription" | One page: "1. Tuteur principal" (phone first), "2. Élève", "3. Adresse du foyer", and "Récapitulatif" beside them with the save button (it stays in view when scrolling); Matricule "Automatique (prochain : 00013)" with "Saisir un matricule"; "* champ obligatoire" under the title, Téléphone and Lien de parenté marked `*`, E-mail/Adresse/Date de naissance/Sexe "(facultatif)" |
| 2 | Tab through the main guardian | Order: Téléphone → Lien de parenté → Nom/Prénom (français) → Nom/Prénom (arabe) → E-mail → Ajouter un autre tuteur |
| 3 | Leave the main guardian's phone empty, type a name in Arabic letters in "Nom (français)", type only "Nom" of the student, "Enregistrer l'inscription" | Red summary takes focus: "Tuteur principal · Téléphone : Le tuteur principal doit avoir un téléphone.", the Latin-letters error, "Saisissez aussi le prénom."; typed values kept |
| 4 | Fix: phone `55 123 456`, Mère, names FR only; "Ajouter un autre tuteur": Père, no phone, names FR; student names FR only, no birth date | Green "Numéro libre : une nouvelle famille sera créée."; the summary shows the new family and the student; in it, amber "Fiche incomplète pour les documents officiels" lists the missing Arabic names, birth date and sex, "Vous pouvez enregistrer maintenant…" |
| 5 | Enregistrer | Lands on the student: green "Inscription enregistrée. Matricule attribué : 00013."; family card shows both guardians, the mother with "Tuteur principal" and `+216 55 123 456` |
| 6 | Reload the form page in another tab after typing, then reload | Typed values survive a reload (draft); they are gone after a successful save and after logout |

**Result:** ☐ pass ☐ fail —

### MT-F102-03 — Known phone, sibling, duplicate
**Covers:** AC-8…AC-11, design Q18 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Nouvelle inscription, phone `20 000 101` | "Vérification du numéro…", then "Ce numéro appartient à la Famille Ben Salah" with Yassine `00001` and Mariem `00002`; the save button is disabled until you choose, and the summary says so |
| 2 | "Ce n'est pas cette famille" | Amber "Un numéro ne peut appartenir qu'à un seul tuteur…", focus back on the phone; saving with this number → "Ce numéro est déjà utilisé par un autre tuteur." on the phone, nothing created |
| 3 | Retype the phone, "Ajouter l'élève à cette famille" | Title "Nouvel élève dans la Famille Ben Salah"; guardians read-only; student fields kept; button "Enregistrer l'élève" |
| 4 | Student "Ben Salah" / "Yassine", birth date 14/03/2016, Enregistrer | Dialog "Doublon possible" listing `00001` with "Ouvrir sa fiche"; focus on "Revenir au formulaire" |
| 5 | "Ce n'est pas le même enfant : enregistrer" | Created with the next matricule; the family card lists three children |
| 6 | From Yassine's file, "Ajouter un frère / une sœur" | Opens the form in sibling mode for the same family |

**Result:** ☐ pass ☐ fail —

### MT-F102-04 — Edit, archive, restore, delete
**Covers:** AC-21…AC-23, design §3.4/§3.5 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open Adam Mansouri (`00006`) → "Compléter" in the amber callout | Edit dialog; type the Arabic names; save → "Modifications enregistrées.", the callout names only what is still missing |
| 2 | Open the same file in a second tab, edit and save there; in the first tab edit and save | Red "Ces données ont été modifiées entre-temps…" and "Recharger" |
| 3 | "Autres actions" → Archiver; set a date in the future | "La date ne peut pas être dans le futur." |
| 4 | Today's date, motif "Départ" | Gray banner "Élève archivé le … Motif : Départ."; "Restaurer" is the main button and "Modifier" moved into "Autres actions"; not in the default list any more |
| 5 | "Restaurer" → confirm | "Élève restauré : il est de nouveau actif." |
| 6 | Register a throw-away student, then "Supprimer" → confirm | Back on the list with "Fiche supprimée."; its matricule is never given again (next registration gets the following number) |

**Result:** ☐ pass ☐ fail —

### MT-F102-04b — Student page layout
**Covers:** AC-21, UI redesign (`docs/design/ui-redesign/`) · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open Yassine Ben Salah (`00001`) | Name in both scripts, then age, matricule and establishment; the family comes before the identity |
| 2 | Look at "Tuteurs" | Each guardian with a phone has a button with the number (a call link); no button without a phone |
| 3 | Look at "Identité" | Last and first names in one table, French and Arabic side by side; birth date, gender and remarks below |
| 4 | Open a student without a birth date | Age and birth date say "Non renseigné"; the amber callout says "Date de naissance manquante." |
| 5 | Same page in العربية, then at 375 px | Right-to-left; on the narrow screen one column, buttons across the width, nothing cut off |

**Result:** ☐ pass ☐ fail —

### MT-F102-05 — Move to another family, delete the empty family
**Covers:** AC-12, AC-23 (Gate 1b: owner only) · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open Malek Chaabane (`00012`) → "Changer de famille" | Amber "La Famille Chaabane n'aura plus d'élève…"; search `zzzz` → "Aucune famille trouvée…" |
| 2 | Search `20 000 107`, pick Famille الزواري (Arabic-only name shown with its tag), "Déplacer l'élève" | "Élève déplacé vers la Famille …"; the family card shows the new family |
| 3 | Familles → search `Chaabane` → open | Gray "Cette famille n'a plus aucun élève…" and "Supprimer la famille" |
| 4 | Supprimer la famille → confirm | Back on the family list with "Famille supprimée." |

**Result:** ☐ pass ☐ fail —

### MT-F102-06 — Family detail and guardians
**Covers:** AC-13…AC-16, design §3.7 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Familles → search `Trabelsi` | One row: Famille Ben Salah, Mohamed Ben Salah (Père), `+216 20 000 101`, Enfants actifs 2 |
| 2 | Open it | Name in both scripts; active children, main phone and establishments below; a call button per guardian with a phone; one part per child, its name opens the student |
| 3 | "Ajouter un tuteur" with phone `20 000 103` | "Ce numéro est déjà utilisé par un autre tuteur." (no family name revealed) |
| 4 | Same with no phone, then add a 4th guardian | "Tuteurs (4/4)"; "Ajouter un tuteur" disabled with "Cette famille a déjà 4 tuteurs, le maximum…" |
| 5 | "…" menu of the guardian without phone, then of the main guardian | "Rendre principal" greyed out with "Ajoutez d'abord un téléphone à ce tuteur…"; "Retirer" greyed out with "Le tuteur principal ne peut pas être retiré…" |
| 6 | Amel Trabelsi → "…" → "Rendre principal" → confirm | Title becomes "Famille Trabelsi"; Mohamed stays a guardian |
| 7 | Remove a non-primary guardian ("…" → "Retirer"); edit the household address with 301 characters, then a short one | Removed; "300 caractères au plus."; then saved |

**Result:** ☐ pass ☐ fail —

### MT-F102-07 — Historique
**Covers:** AC-31…AC-33, design §3.6 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open Yassine, tab "Historique" | Newest first: "A consulté la fiche" by Sami Trabelsi (Promoteur) with date and time; earlier changes from MT-F102-04 if run |
| 2 | Open the Ben Salah family → Historique | Family and guardian events (guardians added/removed, address), not the children's views |
| 3 | Search the list and use the phone lookup, then reopen the Historique | No event for lists, searches or lookups |

**Result:** ☐ pass ☐ fail —

### MT-F102-08 — Settings → Matricules
**Covers:** AC-25…AC-27, design §3.8 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Paramètres → "Matricules" | Préfixe empty, Nombre de chiffres 5, preview "Prochain matricule" = the next number |
| 2 | Type `ol/` | Upper-cased; "Lettres majuscules, chiffres ou tiret uniquement, 6 au plus."; preview "—" |
| 3 | `OL-`, 6 digits, Enregistrer | "Enregistré."; preview `OL-0000nn`, "Puis : …" |
| 4 | New registration | "Automatique (prochain : OL-0000nn)"; the saved student gets it; older matricules unchanged |
| 5 | Set the prefix back to empty and 5 digits | Next registrations continue the same number sequence |

**Result:** ☐ pass ☐ fail —

### MT-F102-09 — Other organization and roles without access
**Covers:** AC-29, AC-30 (teacher), design §3.3 · **As:** `secretary.b@`, then `teacher.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | `secretary.b@` → Élèves | Empty card "Aucun élève pour le moment". Before El Amal is set up (MT-F101-01): "Vous pourrez inscrire vos élèves dès que votre école sera configurée.", no button, no "Consultation seule". After: "Nouvelle inscription" and "Importer depuis Excel" |
| 2 | Open Yassine's URL (Les Oliviers) | "Élève introuvable" (same page as an unknown id) |
| 3 | After the setup of El Amal: Nouvelle inscription, phone `20 000 101` | No "Ce numéro appartient…" callout (another organization's phone is unknown here) |
| 4 | `teacher.a@` | No "Élèves"/"Familles" in the sidebar; `/fr/students` → "Accès refusé" |

**Result:** ☐ pass ☐ fail —

### MT-F102-10 — Plan limit and suspended organization
**Covers:** AC-36, design Q19 · **As:** `admin@`, then `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | `admin@` sets Les Oliviers' plan to 5 students | Saved |
| 2 | `owner.a@` → Élèves | Amber notice "Votre organisation compte 10 élèves actifs, au-delà des 5 prévus…"; "Nouvelle inscription" still works |
| 3 | `admin@` suspends Les Oliviers; `owner.a@` reloads a student file | No write button, "Consultation seule"; "Historique" still there; `/fr/students/new` shows "Votre organisation est suspendue…" |
| 4 | `admin@` reactivates the organization and restores the plan | Back to normal |

**Result:** ☐ pass ☐ fail —

## F-103 — Enrollment into classes

Before: the school year 2026-2027 has levels and classes (Paramètres → Classes). Give one class ("5B1") 1 place.

### MT-F103-01 — Class at registration, then "Les placer"
**Covers:** AC-1, AC-5, AC-14, AC-16, AC-20 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Nouvelle inscription"; fill a guardian and a student, choose "Niveau" 5ème année, leave "Classe" on "Sans classe"; save | Student page: Classe = "5ème année de base" + "Sans classe"; "Scolarité" has one line "En cours" |
| 2 | Tableau de bord | "Élèves sans classe" counts the student; "Les placer" opens Classes |
| 3 | On 5ème année, "Les placer"; choose 5B1, tick the student, save | The class shows 1 / 1 "Complète"; "élève sans classe" and "Les placer" are gone from the level |
| 4 | Open 5B1 | The student is listed; numbers of girls and boys match |
| 5 | Classes, on a computer | One row per level, its classes side by side; nine levels fit on about one screen |

**Result:** ☐ pass ☐ fail —

### MT-F103-02 — Full class
**Covers:** AC-6, AC-16 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | In 5B1, "Ajouter des élèves" → "Non inscrits cette année"; tick one student | Amber: "5B1 aura 2 élèves pour 1 place.", with another class that has room; the button says "Ajouter quand même 1 élève" |
| 2 | Save | Added; Classes shows "1 élève en plus" |

**Result:** ☐ pass ☐ fail —

### MT-F103-03 — Change of class, history, cancellation
**Covers:** AC-8, AC-9, AC-13, AC-18 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | In 5B1, add Yassine (`00001`) with a start date two weeks ago; his page → "Changer de classe"; choose another class and a date last week; save (a student added today can only change class today, and then keeps one line) | "Classe modifiée."; two lines in "Scolarité", the old class ends the day before |
| 2 | Same, with a date before the current class started | The date is refused |
| 3 | "Autres actions" → "Supprimer" | Refused: the student is linked to other data |
| 4 | "Changer de classe" → "Annuler l'inscription en classe" → confirm | "Inscription en classe annulée."; Classe = "Non inscrit"; the history shows who did what |
| 5 | Élèves: filter "Classe" = "Non inscrits cette année" | The student is listed |

**Result:** ☐ pass ☐ fail —

### MT-F103-04 — Archive, restore, deactivated class
**Covers:** AC-10, AC-11, AC-17 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Paramètres → Classes: deactivate a class with a student | Refused: "Des élèves sont inscrits ici…" |
| 2 | Archive the student, look at the class | No longer listed nor counted; "Scolarité" has an end date |
| 3 | Restore the student | Back in the same class |

**Result:** ☐ pass ☐ fail —

### MT-F103-05 — Arabic and phone
**Covers:** AC-14, AC-15 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open Classes, a class and a student page in Arabic | Right to left; class names (5B1) read left to right; dates keep their order |
| 2 | The same on a phone (or a 375 px window) | No sideways scrolling; dialogs open from the bottom |

**Result:** ☐ pass ☐ fail —

## F-109 — Excel import

You need an `.xlsx` in Arabic with the columns `الاسم و اللقب`, `العنوان`, `الجنس`, `رقم الهاتف`. Use invented people.

### MT-F109-01 — Import a school's own file
**Covers:** AC-1…AC-11 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Élèves → "Importer depuis Excel"; send a `.csv` | Refused, with how to save as `.xlsx` |
| 2 | Send the `.xlsx` | Numbers of students, families, names to check and missing phones; month titles and totals are under "Lignes ignorées" |
| 3 | "À vérifier": correct a name with four words, confirm another with "C'est juste" | The line says "Prêt"; the count goes down |
| 4 | Refresh the page | The corrections are still there |
| 5 | "Sans téléphone": "Réunir" a student with the same father | They appear together under "Familles" |
| 6 | "Enregistrer", confirm | Report with the numbers; Élèves lists them; those without a phone are in "À compléter" |
| 7 | Send the same file again | The students are "existe peut-être déjà" and left out |

**Result:** ☐ pass ☐ fail —

### MT-F109-02 — Undo
**Covers:** AC-12 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Import, then "Annuler l'import" → confirm | The students and their families are gone; the import says "Annulé" |
| 2 | Import again, edit one student, "Annuler l'import" | Refused: something changed since |

**Result:** ☐ pass ☐ fail —

### MT-F109-03 — Second phone
**Covers:** decision 3 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Famille → edit a guardian, add a "2ème téléphone" | Shown under the guardian on the family and student pages |
| 2 | Élèves: search this number; then type it in a new registration | The student is found; the family is recognized |

**Result:** ☐ pass ☐ fail —

## F-104 — Services and fee plans

Start with a school year that has levels and a few enrolled students, and no prices.

### MT-F104-01 — First prices and activation
**Covers:** AC-1…AC-7, AC-13 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Tarifs → "Commencer avec mes niveaux et services" | "Brouillon"; one line per fee: registration, tuition, each service |
| 2 | Frais d'inscription → Modifier: 150 in "Même prix pour tous les niveaux", "Copier partout", save | 150,000 for every level |
| 3 | "Vérifier et activer" | "Il manque un prix" names each level with students; the button is grey |
| 4 | Go back, tuition: 280 everywhere, then empty one level that has no student | That level says "Manquant"; activation is possible |
| 5 | Remise fratrie → Modifier: 10 for the 2nd child, save | The block says 10 %, "Sur : Scolarité" |
| 6 | "Vérifier et activer" | Students, total, discounts, amount to pay; students enrolled after the first month are listed, with three choices |
| 7 | "Activer la grille" | "La grille est active" with the number of students; Tarifs says "Active" |

**Result:** ☐ pass ☐ fail —

### MT-F104-02 — Change a price during the year
**Covers:** AC-10, AC-11 · **As:** `owner.a@`, active plan

| # | Action | Expected result |
|---|---|---|
| 1 | Scolarité → Modifier, type a new price for one level | Rhythm and months are grey; the number of students and the difference appear; "Confirmer" waits for them |
| 2 | Choose another month | The difference changes |
| 3 | Confirm | New price, and "avant {month}" with the old one |
| 4 | Change something, then press Escape | "Quitter sans enregistrer ?" |
| 5 | Scolarité → Modifier → "Arrêter ce frais", choose the last month | The effect is shown before; the line then says "Arrêté à partir de…" |

**Result:** ☐ pass ☐ fail —

### MT-F104-03 — Arabic and phone
**Covers:** AC-45 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Tarifs in Arabic | Right to left; `280,000 د.ت` reads left to right |
| 2 | On a phone (375 px): scroll the price table sideways | Only the table moves; the fee name stays visible |
| 3 | On a phone, in Arabic: a student's "Frais", Services, "À vérifier" | Nothing goes out of the screen; every button is easy to touch |

**Result:** ☐ pass ☐ fail —

### MT-F104-04 — Fees of a student, subscription
**Covers:** AC-16…AC-21 · **As:** `owner.a@`, active plan

| # | Action | Expected result |
|---|---|---|
| 1 | Élèves → a student → tab "Frais" | First what is late today, or "Rien en retard"; then one box per month with its amount, and the total of the year. The oldest late month is open |
| 1b | Choose another month, with the mouse then with Tab and Enter | Its fees are shown under the boxes: due date, price, paid, covered, left |
| 2 | Abonnements → "Ajouter": canteen, from next month | What it adds in DT is shown before the button; then the canteen is in the months |
| 3 | "Arrêter", choose the last month | The amount taken away is shown; later months lose the canteen |
| 4 | "Arrêter" → "Saisi par erreur : tout supprimer" | Asks again, then the subscription is gone |

**Result:** ☐ pass ☐ fail —

### MT-F104-05 — Individual discount, correction, first month
**Covers:** AC-14, AC-28, AC-29, AC-40 · **As:** `owner.a@`, a family with two children

| # | Action | Expected result |
|---|---|---|
| 1 | "Remise individuelle": save without value, then without reason | A message next to the field; the cursor goes there |
| 2 | 25 %, reason, tick the brother | The effect of each child is shown; both have the discount |
| 3 | Remise → "Arrêter" from a month | The automatic discount comes back from this month |
| 4 | A month → "Corriger": new amount and reason | New amount; the first amount, the reason and who stay visible |
| 5 | "Premier mois facturé" → Modifier: a later month | The months before are cancelled; the registration fee stays |
| 6 | Tab "Historique" | Each action is there in words, without any amount or reason |

**Result:** ☐ pass ☐ fail —

### MT-F104-06 — Family, staff mark, "À vérifier"
**Covers:** AC-16, AC-27, AC-30 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Familles → a family | What is late today; per child: class, what is left and the months, on the same columns. Each child is listed once |
| 2 | "Marquer la famille", from next month | The staff discount of the plan is shown; the total changes after saving when it is the better discount |
| 3 | "Retirer" | Nothing changes in the amounts; the home page shows "Frais à vérifier" |
| 4 | "Voir" → "Garder la remise", then "Annuler" | The student leaves the list, then comes back |
| 5 | "Arrêter la remise" from a month | The effect is shown; the student leaves the list |

**Result:** ☐ pass ☐ fail —

### MT-F104-07 — Service: several students
**Covers:** AC-22, AC-23 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Services → Cantine → "Ajouter des élèves" | Enrolled students, without those already subscribed |
| 2 | Choose a class, "Tout cocher", search another student, tick, save | Everybody is added at once; the number of this month is right |
| 3 | Search, then filter by class | The list follows |
| 4 | Paramètres → Services → Cantine → "Désactiver" | Refused: stop the subscriptions first |

**Result:** ☐ pass ☐ fail —

### MT-F104-09 — Prices and discounts planned for later
**Covers:** AC-10, AC-11 · **As:** `owner.a@`, active plan

| # | Action | Expected result |
|---|---|---|
| 1 | Scolarité: a new price for level A from a later month, at least two months away (here March), confirm | The new price, and "avant mars" with the old one |
| 2 | Scolarité → Modifier: another price for level B from next month | Under level A: "Prévu en mars"; only the students of B are counted; after saving, A still changes in March |
| 3 | Remises → Modifier: 15 % for the 2nd child from the same later month, confirm | The block shows today's discount, then "À partir de mars" |
| 4 | Register a second child of a family today | Today's discount until the month before (February), 15 % from March |
| 5 | Ajouter un frais: "Assurance", once, no date, 40, from next month | Every student of the level is counted, and has it in "Frais" |
| 6 | Two browsers: open the same fee, save in the first, then in the second | A message in the second; the effect is calculated again before "Confirmer" works |

**Result:** ☐ pass ☐ fail —

### MT-F104-08 — Effect in the existing windows
**Covers:** AC-31…AC-39 · **As:** `owner.a@`, active plan, two levels with different prices

| # | Action | Expected result |
|---|---|---|
| 1 | "Changer de classe", same level | "Même niveau : les frais ne changent pas." |
| 2 | Another level | Old and new amount, total of the year; "Nouveau prix à partir de" can be changed; fees paid once can be ticked |
| 3 | "Archiver", today | What stays due and what is cancelled; after it, the tab "Frais" shows only what is due |
| 4 | A student with a subscription: "Annuler l'inscription en classe" | Refused in the window, with what to do |
| 5 | The archived student: "Restaurer" | The window and the message remind of the subscriptions |
| 6 | "Nouvelle inscription": choose a level | The prices of this level; the registration is possible even without a price |

**Result:** ☐ pass ☐ fail —

## F-105 — Payments and receipts

Start with an active fee plan and a family with two children (F-104). Amounts depend on your prices.

### MT-F105-01 — One amount in cash, and the receipt
**Covers:** AC-1…AC-7, AC-41…AC-49 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Paiements → "Nouveau paiement" → type a name, choose the family | What is left to pay; the cursor is in "Espèces" |
| 2 | Type an amount | The oldest months are paid first, for both children: their boxes turn green, a month paid in part gets a green line, and "En retard après ce paiement" goes down; the new "Reste à payer" is shown |
| 3 | Press Enter | "Paiement enregistré" with a receipt number |
| 4 | "Imprimer le reçu en français" | Two copies on one A4 page; the amount in words is right; no "DUPLICATA" |
| 5 | Print it on paper | Nothing is cut; the two copies are the same, except "Exemplaire de…" |
| 6 | Open it again, in Arabic | "نسخة ثانية"; right to left; numbers and dates read normally |

**Result:** ☐ pass ☐ fail —

### MT-F105-02 — Cash and several cheques
**Covers:** AC-3, AC-4, AC-8…AC-10, AC-14 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | New payment: cash, then "+ Chèque" with bank, number, date | Under the cheque: the months it covers |
| 2 | "Ajouter un autre chèque" | Same bank, date one month later; amount and number are empty |
| 3 | "Modifier" the sharing: put too much on one month | A message on this line; saving is not possible. The month boxes follow the amounts typed by hand |
| 4 | "Revenir à la proposition", save | One payment, one receipt with every cheque |
| 5 | Record the same cheque again | "Ce paiement existe peut-être déjà"; it is saved only after you confirm |
| 6 | Pay more than everything that is left | The rest becomes "Avoir", said before saving |

**Result:** ☐ pass ☐ fail —

### MT-F105-03 — Life of a cheque
**Covers:** AC-16…AC-23, AC-50 · **As:** `owner.a@`, the payment of MT-F105-02

| # | Action | Expected result |
|---|---|---|
| 1 | Student → "Frais" | The months of the cheques are dashed with an hourglass, "Couvert par chèque", apart from "Payé" |
| 2 | Payment → "Encaissé" on one cheque | Before and after are shown; the months become "Payé" |
| 3 | "Rejeté" on another one, with a reason | The months due again are listed; after saving, the past ones say "En retard" |
| 4 | Print the receipt | "REJETÉ le…" under this cheque; the total does not change |
| 5 | "Remettre en « reçu »" | The months are covered again |
| 6 | "Rendre à la famille" | Due again; the cheque does not say "Rejeté" |

**Result:** ☐ pass ☐ fail —

### MT-F105-04 — Cancel, credit, refund
**Covers:** AC-24…AC-27, AC-37…AC-40 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Payment → "Annuler le paiement", without a reason | A message on the field |
| 2 | With a reason | "Annulé"; the months are due again; the payment stays in the list and in "Annulés et remboursements" |
| 3 | Print its receipt | "ANNULÉ" across the page, without the reason |
| 4 | A family with credit → "Utiliser l'avoir" | The months it pays are shown first; no new receipt |
| 5 | The payment → undo this use | The money is credit again |
| 6 | "Rembourser", more than the credit, then a right amount | Refused, then recorded with its reason |
| 7 | Cancel the payment that gave this credit | Refused: cancel the refund first |

**Result:** ☐ pass ☐ fail —

### MT-F105-05 — Caisse du jour
**Covers:** AC-53…AC-56 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Paiements → "Caisse du jour" | Totals per person and per method; the net cash is what should be in the drawer |
| 2 | Record a payment with yesterday's date | It is in today's page, with its own date |
| 3 | Cancel today a cash payment of another day | Today's net cash goes down; the page of the other day keeps its total, with a mark |

**Result:** ☐ pass ☐ fail —

### MT-F105-06 — A student who paid ahead leaves
**Covers:** AC-28…AC-34 · **As:** `owner.a@`, a student whose next months are paid

| # | Action | Expected result |
|---|---|---|
| 1 | "Archiver" | The months already paid are listed; "Décider plus tard" is chosen |
| 2 | Archive with "Décider plus tard" | The student is archived; "À vérifier" has a line with the amount |
| 3 | "Libérer" there | The effect is shown; then the money is credit of the family |
| 4 | Another student: change of level with "Garder" | The paid months keep their price |
| 5 | Tarifs: change a price | The number of paid months that keep their amount is shown |
| 6 | A paid month → "Corriger", a lower amount | The difference becomes credit |

**Result:** ☐ pass ☐ fail —

### MT-F105-07 — Arabic and phone
**Covers:** AC-60 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Record a payment in Arabic | Right to left; `252,000 د.ت` reads left to right |
| 2 | The same on a phone (375 px) | Nothing goes out of the screen; every button is easy to touch |
| 3 | Open the receipt on a phone | The whole page, then "Agrandir" |

**Result:** ☐ pass ☐ fail —

### MT-F105-08 — Tax ID or Arabic name missing
**Covers:** AC-51, AC-52 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Empty the tax ID in the settings, record a payment | A warning; the payment and the receipt exist, without the tax line |
| 2 | Empty the Arabic name of the school, print in Arabic | Refused, with a link to the setting; French works |
| 3 | Fill in the Arabic name, print the same receipt in Arabic | It works |

**Result:** ☐ pass ☐ fail —

## F-106 — Payment table, unpaid families and cheques

Start with an active fee plan, a class with some students, and at least one month whose due date has passed (F-104).

### MT-F106-01 — One click = paid
**Covers:** AC-45…AC-48, AC-52, AC-55, AC-58…AC-60 · **As:** `owner.a@`, on a screen of 1280 px or more

| # | Action | Expected result |
|---|---|---|
| 1 | Menu "Paiements" | "Suivi par classe" opens: students in rows, months in columns, by class. The help is open; "J'ai compris" closes it for good |
| 2 | Scroll down, then to the right | The months and the names stay visible |
| 3 | Click the circle of a red month | A spinner, then a green tick. A message: amount, "en espèces", receipt number, "Annuler", "Imprimer le reçu". If an older month is late, the message says so |
| 4 | Double-click the circle of another month | One payment only; no window opens |
| 5 | "Annuler" in the message | The month is red again; in "Annulés et remboursements" there is a line "Erreur de saisie" |
| 6 | Click the circle of a paid month | Only its details open |
| 7 | Change "Date des paiements" to yesterday, click a month, open its details | The payment has yesterday's date. Reload the page: the date is today again |
| 8 | "En retard seulement"; then "Pas encore payé" with a month; then type a name | The table shows only those students. The address of the page has no name |
| 9 | Tab until the table, then the arrow keys, then Enter | The focus goes from place to place; Enter does what a click does |

**Result:** ☐ pass ☐ fail —

### MT-F106-02 — The window of a month
**Covers:** AC-49…AC-54, AC-57 · **As:** `owner.a@`, a family with two children

| # | Action | Expected result |
|---|---|---|
| 1 | Click the **amount** of a month not paid | The fees of the month, "Reste à payer", the methods |
| 2 | Tick another month and a month of the brother or sister | The amount follows |
| 3 | "Chèque", bank, number, date written on it, save | One receipt; every ticked month is dashed with an hourglass |
| 4 | Open one of these months | The cheque, everything it pays, and its status |
| 5 | "Rejeté", with a reason of the bank | An orange note says how many months are due again; after saving they are red |
| 6 | Pay a part of a month | The box shows what is left, with a green line |
| 7 | A paid month whose payment also covers others → "Remettre à « non payé »" | Nothing is cancelled yet: the list of what will be due again, and a reason to write |
| 8 | A family with a credit: click a circle | Nothing is saved; the window offers "Utiliser l'avoir" |

**Result:** ☐ pass ☐ fail —

### MT-F106-03 — Impayés
**Covers:** AC-1…AC-16, AC-29, AC-30 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Impayés" | One line per late family, the highest amount first; the totals above |
| 2 | Open a line with the arrow | The late months, with the same amounts as on the family page |
| 3 | Add up the late boxes of this family in "Suivi par classe" | The same amount as its line |
| 4 | "Trier par" → "Retard le plus ancien"; filter by class and by duration | The lines change, never the amounts inside a line; "Familles trouvées" gives their total |
| 5 | Search a name, then reload the page | The search is still there; the address of the page has no name |
| 6 | Click the phone number (on a phone: "Appeler") | The call starts |
| 7 | "Nouveau paiement" | The page of F-105 with this family chosen |

**Result:** ☐ pass ☐ fail —

### MT-F106-04 — Chèques et traites
**Covers:** AC-17…AC-28 · **As:** `owner.a@`, with three cheques: two with a past date, one with a date next month

| # | Action | Expected result |
|---|---|---|
| 1 | "Chèques et traites" | "À déposer" has the two past ones, with "il y a … jours"; "À venir" has the other |
| 2 | Tick both | Their sum, in a bar at the bottom |
| 3 | "Remis à la banque", a date, confirm | They are in "Remis à la banque". In the table the months are still dashed |
| 4 | In "À venir", tick the cheque and "Remis à la banque" | A warning about its date; it is not refused. Close without saving |
| 5 | Open the payment of a deposited cheque | "Remis à la banque" with the date; the history says who and when; "Rendre à la famille" says why it is refused |
| 6 | In "Remis à la banque": tick one → "Encaissés" | Its months become paid |
| 7 | The other one → "Rejeté…" | The window of F-105; then it is in "Rejetés" with what the family has late now |
| 8 | Open the list in two tabs, deposit the same cheque in both | In the second tab: nothing is saved, the cheque is named, the list is up to date |

**Result:** ☐ pass ☐ fail —

### MT-F106-05 — Home page and empty screens
**Covers:** AC-32…AC-36 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Home page | "Les paiements": late amount and families, cheques to deposit, the year in four parts. Paid + covered + late + to come = "Total demandé" |
| 2 | Click each number | It opens the list it counts |
| 3 | A school without active prices | The table and "Impayés" say that the prices are not active, with a link; never "Aucune famille en retard" |
| 4 | Enrol a student at a level without a price | A note says how many students are not counted |

**Result:** ☐ pass ☐ fail —

### MT-F106-06 — Arabic, phone, tablet, dark
**Covers:** AC-41, AC-42, AC-60 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | The table in Arabic | Right to left, the first month on the right; amounts read left to right |
| 2 | On a phone (375 px) | One month at a time, chosen in a row of buttons; the same click and the same window, from the bottom of the screen |
| 3 | On a tablet | Three months; every place is easy to touch |
| 4 | Dark theme, the three tabs | Every state can be read, also without the colours: tick, hourglass, warning sign |

**Result:** ☐ pass ☐ fail —

---

## F-107 — Staff accounts

**Before:** in "Paramètres → Établissements", `owner.a@` adds a second establishment, for example "Collège Les Oliviers". Use one private window per person. New people can be `directeur@test.tn`, `secretaire@test.tn`…: all their e-mails arrive in Mailpit.

### MT-F107-01 — Invite a secretary, who works the same day
**Covers:** AC-1, AC-2, AC-7, AC-8, AC-13, AC-16, AC-17 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Paramètres → Personnel" | The owner ("Vous") and Karim Haddad, Enseignant (local data of F-111) |
| 2 | "Inviter" | No role and no school is chosen. Each role has one line that explains it |
| 3 | Send without filling anything | A message under the e-mail, the role and the school |
| 4 | `secretaire@test.tn`, Secrétaire, the first school, Français, "Envoyer l'invitation" | "Invitation envoyée", with a link to copy. In Mailpit: an e-mail in French with "secrétaire" |
| 5 | "Terminer" | The person is in the list with "Invité" and the end date. The link is nowhere |
| 6 | In a private window, open the link of the e-mail → "Créer mon compte", choose a name and a password, sign in, accept | The home page opens, not the wizard. The menu has no "Paramètres" |
| 7 | As this secretary: "Élèves", "Paiements" | Only the first school is there. Record a payment: it works |
| 8 | As the owner, reload "Personnel" | The name typed by the person, "depuis le" today, no "Invité" |

**Result:** ☐ pass ☐ fail —

### MT-F107-02 — Invitation: refusals, send again, cancel
**Covers:** AC-10, AC-11, AC-12, AC-14, AC-18 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Invite `secretaire@test.tn` again, same role and school | Under the e-mail: this person is already "secrétaire" there. Nothing is sent |
| 2 | Invite `comptable@test.tn`, Comptable, "Toutes les écoles", العربية | The e-mail is in Arabic, right to left |
| 3 | Invite the same address and role for one school | "Une invitation attend déjà une réponse" |
| 4 | Invite `secretary.b@myschool.local` (she works for El Amal) | Sent like any other: nothing says that she works elsewhere |
| 5 | "⋮" of `comptable@test.tn` → "Envoyer à nouveau l'e-mail" | A new link. The link of the first e-mail says that it is not valid |
| 6 | "⋮" → "Annuler l'invitation", confirm | The person leaves the list. The link says "Invitation annulée" and to contact **the school**, not MySchool |

**Result:** ☐ pass ☐ fail —

### MT-F107-03 — A director manages their school
**Covers:** AC-4, AC-5, AC-6, AC-8 · **As:** `owner.a@`, then the new director

| # | Action | Expected result |
|---|---|---|
| 1 | Invite `directeur@test.tn`, Directeur, the first school; accept in a private window | The director has "Paramètres" with "Établissements" and "Personnel" |
| 2 | As the director, open "Personnel" | The secretary and the teacher of the first school. No owner, no director, nobody of the second school |
| 3 | "Inviter" | Only Secrétaire, Comptable and Enseignant. The school is written, not chosen |
| 4 | As the owner, give the secretary "Comptable" in the second school | As the director, after a reload: only "Secrétaire" is shown, nothing says more |
| 5 | As the director, open the page of the secretary | Accesses, no "Historique" |
| 6 | As the owner: search by name without accents, by e-mail; filter by school and by role | The list follows; "Toutes les écoles" people stay with each school |
| 7 | As the secretary, open `/fr/settings/staff` | Access refused |

**Result:** ☐ pass ☐ fail —

### MT-F107-04 — Add, change, remove; Historique
**Covers:** AC-20, AC-21, AC-24, AC-30 · **As:** `owner.a@`, page of the secretary

| # | Action | Expected result |
|---|---|---|
| 1 | "Ajouter un accès": Comptable, second school | A message at the top; two lines. No e-mail |
| 2 | "Changer" on Comptable → "Toutes les écoles" | One line "Comptable, Toutes les écoles" |
| 3 | "Ajouter un accès": Comptable, first school | Refused: this person has this access already |
| 4 | "Retirer" on Secrétaire | The window says what goes and what is left |
| 5 | "Historique" | Every step, newest first, with who, and "Collège… → Toutes les écoles" |
| 6 | In the list, look at your own line | "Vous", no link and no "⋮" |

**Result:** ☐ pass ☐ fail —

### MT-F107-05 — Stop an access, and give it back
**Covers:** AC-3, AC-19, AC-22, AC-23, AC-25, AC-26, AC-27 · **As:** `owner.a@`, with the secretary signed in in another window

| # | Action | Expected result |
|---|---|---|
| 1 | "⋮" of the secretary → "Arrêter l'accès" | The window names the person and the schools |
| 2 | Confirm; in the window of the secretary click on any menu | "Votre accès est arrêté", with only "Se déconnecter" |
| 3 | Open a payment recorded by the secretary, and its receipt | Their name is still there |
| 4 | Tab "Accès arrêté" | The person, the access of before, the date and who stopped it |
| 5 | "Redonner un accès", choose a role and a school | The secretary signs in and works again, without an invitation |
| 6 | As the director, invite `autre@test.tn`. As the owner, stop the director | The window says that 1 invitation will be cancelled. Its link then says "Invitation annulée" |

**Result:** ☐ pass ☐ fail —

### MT-F107-06 — Wizard, suspended organization, Arabic, phone
**Covers:** AC-32, AC-33 · **As:** `owner.a@`, `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | `/fr/setup/done` → "Inviter le personnel" | Opens "Personnel" |
| 2 | As `admin@`, suspend Les Oliviers; as the owner reload "Personnel" | The list is there; no "Inviter", no "⋮", no button on the page of a person. Reactivate it after |
| 3 | As `admin@`, page of the organization, invitations | Only the invitations of owners |
| 4 | "Personnel" in Arabic | Right to left; names in Latin letters and e-mails read correctly |
| 5 | On a phone (375 px) | Cards, "Filtres" opens the lists, windows come from the bottom |
| 6 | Dark theme | Roles and states can be read |

**Result:** ☐ pass ☐ fail —

## F-111 — Teachers and their classes

**Before:** the local data gives `teacher.a@` the classes 5B1 and 7B1. As `owner.a@`, put three students in 7B1: one with names in French only, one without "Fille / Garçon". Use one private window per person.

### MT-F111-01 — "Mes classes" on a phone
**Covers:** AC-11, AC-12, AC-13, AC-15, AC-16 · **As:** `teacher.a@`, phone width (360 px)

| # | Action | Expected result |
|---|---|---|
| 1 | Sign in | The board with the greeting, then "Mes classes" with 5B1 and 7B1: level and number of students. No menu button |
| 2 | Open 7B1 | Number of students, girls and boys; the list by last name, with both names, the matricule and "Fille" or "Garçon". No phone, no age, no money |
| 3 | Look at the two incomplete students | The French name alone, without a second line; "—" in place of "Fille / Garçon", and "1 non renseigné" above |
| 4 | Switch to العربية | Right to left, Arabic names first, sorted in Arabic, nothing goes past the edge |
| 5 | As the owner, move one student to 7B2; as the teacher, reload | The student is gone. Nothing says where |
| 6 | Sign in as `teacher.b@` | "Aucune classe pour le moment. Votre école doit vous indiquer vos classes." |

**Result:** ☐ pass ☐ fail —

### MT-F111-02 — Invite a teacher, then choose the classes
**Covers:** AC-1 to AC-4, AC-6, AC-8 · **As:** `owner.a@`; the second school of F-107 exists

| # | Action | Expected result |
|---|---|---|
| 1 | "Paramètres → Personnel → Inviter", on a small window | The title and the buttons stay visible, the middle scrolls |
| 2 | School "Toutes les écoles", then the role Enseignant | The school is asked again, without "Toutes les écoles". A blue text says when a second e-mail address is needed |
| 3 | `prof@test.tn`, the first school, send; accept in a private window | In the e-mail: "enseignant". The teacher sees "Aucune classe pour le moment" |
| 4 | As the owner, open the page of this person → "Ajouter des classes" → "Ajouter" without a choice | "Choisissez au moins une classe." |
| 5 | Choose 7B1 and 7B2 | "Les 2 classes sont ajoutées." The teacher sees them after a reload |
| 6 | "Ajouter des classes" again | 7B1 and 7B2 are grey and ticked |
| 7 | "Retirer" on 7B2 | The window names the class and what is left. The teacher no longer has it after a reload |
| 8 | Filter "Personnel" by "Enseignant" | The two teachers |

**Result:** ☐ pass ☐ fail —

### MT-F111-03 — The end of an access or of a class
**Covers:** AC-14, AC-17, AC-18 · **As:** `owner.a@`, with the teacher of MT-F111-02 signed in on 7B1

| # | Action | Expected result |
|---|---|---|
| 1 | As the teacher, change the address to a class that is not theirs, then to `/fr/students` | "Page introuvable", then "Accès refusé" |
| 2 | As the owner, page of this teacher → "Arrêter l'accès" | The window says how many classes go, and which |
| 3 | Confirm; as the teacher, reload 7B1 | "Votre accès est arrêté" |
| 4 | "Redonner un accès": Enseignant, first school | The access is back, without any class |
| 5 | "Paramètres → Établissements → Classes": delete 5B1 | Refused: the class is used. "Désactiver" works, and `teacher.a@` no longer sees 5B1 |

**Result:** ☐ pass ☐ fail —

### MT-F111-04 — The page of a class; two roles; suspended organization
**Covers:** AC-10, AC-11, AC-21 · **As:** `owner.a@`, `secretaire@test.tn`, `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | As the owner, "Classes" → 7B1 → "Matières et enseignants" (F-201) | The names of the teachers; a click opens the page of the person |
| 2 | As the secretary, the same page | The names, without a link |
| 3 | As the owner, give the secretary the access Enseignant in the first school and the class 6B1 | The secretary keeps the home page and the menu, with "Mes classes" under "Classes" |
| 4 | As `admin@`, suspend Les Oliviers | The teacher still reads "Mes classes". On the page of a teacher the owner has no button. Reactivate it after |

**Result:** ☐ pass ☐ fail —

---

## F-201 — Subjects, coefficients and the subjects of each teacher
**Before:** the local data fills 7B with the usual subjects; the other levels of Les Oliviers are empty. `teacher.a@` gives Mathématiques and Informatique in 7B1. Keep a real bulletin of a collège beside you: the coefficients are indicative.

### MT-F201-01 — Fill the levels, then correct one
**Covers:** AC-1 to AC-9, AC-25 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Paramètres → Établissements → Les Oliviers → Matières" | Primaire and collège, no préscolaire. 7B "Complet", 24,5; the others "Vide" |
| 2 | "Remplir" on 8B | Only empty levels, 8B first and alone ticked, its 16 subjects with their coefficients, and "Coefficients indicatifs…" |
| 3 | Tick 1B too, "Remplir 2 niveaux" | 8B "Complet", 1B "À compléter : 9 coefficients" |
| 4 | Open 7B. Compare each coefficient with the bulletin | Write down every difference: the catalog needs it |
| 5 | Type 25 for Anglais, scroll to the end of the page | The bar stays at the bottom; "À corriger : Anglais" brings back to the field |
| 6 | Type 2, move Anglais up, "Enregistrer", reload | "Enregistré."; the order and the coefficient are kept |
| 7 | "Ajouter une matière" → "Robotique" → create with الإعلامية, then with الروبوتيك, without "Compte dans la moyenne" | First: "Ce nom existe déjà dans l’école." Then the line "Ne compte pas"; the total does not change |
| 8 | The pencil on Robotique → another name | Changed at once, also in the other levels that have it |
| 9 | Change something, then click "Élèves" | "Quitter sans enregistrer ?" |
| 10 | The same pages in العربية, then at 360 px | Right to left, Arabic name first; nothing goes past the edge |

**Result:** ☐ pass ☐ fail —

### MT-F201-02 — What a teacher gives
**Covers:** AC-13 to AC-20 · **As:** `owner.a@`, `teacher.a@` in a private window

| # | Action | Expected result |
|---|---|---|
| 1 | "Personnel" → the teacher | 7B1 with Mathématiques and Informatique; 5B1 "Matière à préciser" |
| 2 | "Choisir les matières" on 5B1 | The level has no subject: "Ouvrir les matières du niveau" opens it. Fill it from "Matières", come back |
| 3 | "Toutes les matières", save | All the subjects on 5B1 |
| 4 | "Ajouter des classes" → 7B2 alone | The window of its subjects opens by itself. Tick Mathématiques, and 7B1 under "Les mêmes matières aussi dans" |
| 5 | Save | 7B1 and 7B2 have Mathématiques only |
| 6 | As the teacher, reload "Mes classes" | The subjects on each class, no coefficient anywhere |
| 7 | As the owner, "Classes" → 7B1 → "Matières et enseignants" | Each subject with its coefficient and teachers; "15 matières n’ont pas encore d’enseignant." |
| 8 | As a secretary, the same page | The same list, names without links; "Matières" in the settings is refused |

**Result:** ☐ pass ☐ fail —

### MT-F201-03 — A subject leaves the level
**Covers:** AC-11, AC-18 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | 7B → "Retirer" on Histoire | Crossed out, "Retirée à l’enregistrement"; "Remettre" brings it back |
| 2 | "Retirer" on Mathématiques | The window names the teacher and the classes |
| 3 | "Retirer de ce niveau", then "Enregistrer" | The line is gone; the teacher keeps 7B1 and 7B2, "Matière à préciser" |
| 4 | "Ajouter une matière" → Mathématiques, save | The subject is back, without a teacher |
| 5 | Take 7B1 from the teacher, give it back | 7B1 without a subject |
| 6 | "Niveaux": untick a level that has subjects and no class, save | A question says that its subjects go too |

**Result:** ☐ pass ☐ fail —

### MT-F201-04 — Two people, ended year, suspended organization
**Covers:** AC-10, AC-12, AC-24 · **As:** `owner.a@` in two windows, `admin@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open 7B in both windows; save Arabe 5 in the first, then Arabe 3 in the second | The second shows both values. "Reprendre ma saisie" keeps 3 on the screen, and it can then be saved |
| 2 | The same again, "Garder l’enregistré" | The saved value is shown |
| 3 | Choose a year that has ended at the top of "Matières" | A message, no field and no button |
| 4 | As `admin@`, suspend Les Oliviers | The same pages are read only. Reactivate it after |

**Result:** ☐ pass ☐ fail —

### MT-F201-05 — Two teachers for one subject; Arabic and phone
**Covers:** AC-13, AC-15, AC-16, AC-19, AC-20, AC-25 · **As:** `owner.a@`, `teacher.a@` in a private window · **Preconditions:** 7B filled, `teacher.a@` gives Mathématiques in 7B1, a second teacher invited as in MT-F111-02, who does not have 7B1 ("Retirer" when needed)

| # | Action | Expected result |
|---|---|---|
| 1 | "Personnel" → the second teacher → "Ajouter des classes" → 7B1 alone; close the window of the subjects without choosing | 7B1 with "Matière à préciser" |
| 2 | "Classes" → 7B1 → "Matières et enseignants" | Above the table: "Enseignants sans matière précisée :" and the name of the second teacher |
| 3 | The second teacher → "Choisir les matières" on 7B1 | "Déjà :" and the name of the first teacher under Mathématiques; nothing is refused |
| 4 | Tick Mathématiques, save, go back to the page of 7B1 | Both names on the line Mathématiques; the line "Enseignants sans matière précisée" is gone |
| 5 | At 360 px, open the same window again and scroll the list | The title and the buttons stay in sight; only the list scrolls |
| 6 | The page of 7B1 at 360 px, then in العربية | Nothing goes past the edge; right to left, "دون مدرّس" where there is no teacher |
| 7 | As the teacher, on a phone in العربية: "أقسامي" → 7B1 | The subjects in Arabic on the card and on the class; no coefficient, nothing about the other teacher |

**Result:** ☐ pass ☐ fail —

---

## F-110 — Opening balances

**Before:** `owner.a@`, a school year with students in classes and prices still in "Brouillon". When the prices are already active, start at MT-F110-02. Use invented amounts only.

### MT-F110-01 — The two questions
**Covers:** AC-5, AC-14, AC-33 · **As:** `owner.a@`; prices filled in, not active; at least one month of the year has passed

| # | Action | Expected result |
|---|---|---|
| 1 | Open `/fr/fee-plan/opening-balances` | "Activez d'abord les tarifs", with a button to the prices |
| 2 | "Tarifs" → "Vérifier et activer" | "Depuis quand MySchool doit-il facturer ?", no answer chosen, no figures |
| 3 | "Activer la grille" at once | "Choisissez une réponse pour activer." Nothing is activated |
| 4 | Choose "Depuis septembre" | The figures come; "En retard dès le lendemain" is above zero |
| 5 | Choose "À partir de", then next month | The figures change; "En retard dès le lendemain" is 0,000 |
| 6 | "Activer la grille" | "La grille est active", then "Et avant {month chosen} ?" with three choices |
| 7 | "Ne rien saisir" | "Tarifs", with the button "Soldes d'ouverture" |

**Result:** ☐ pass ☐ fail —

### MT-F110-02 — By hand: a debt and money paid ahead
**Covers:** AC-1 to AC-3, AC-6 to AC-11, AC-13 · **As:** `owner.a@`; active prices

| # | Action | Expected result |
|---|---|---|
| 1 | "Tarifs" → "Soldes d'ouverture", choose a class | One line per student, two empty fields, the first month billed in the titles |
| 2 | First student: "Reste dû" 560 | "En retard, 560,000 DT à payer en premier" |
| 3 | Second student: "Payé d'avance" three times the price of a month | "Payé" with the names of three months |
| 4 | Third student: type in both fields, "Enregistrer" | "Une seule case par élève" on the line. Nothing is saved, the amounts stay |
| 5 | Empty the third line, "Enregistrer" | "2 soldes enregistrés." |
| 6 | "Paiements → Impayés" | The family of the first student, late 560,000 |
| 7 | "Caisse du jour", then "Paiements" | Nothing from the opening balances |
| 8 | "Suivi par classe": the second student, click on a paid month | "Payé avant MySchool", without a receipt, with who typed it |
| 9 | "Nouveau paiement" for the first family, 560,000 in cash | The opening balance is proposed first. The receipt has the line "Solde d'ouverture" and no month |
| 10 | "Soldes d'ouverture": first student 500, "Enregistrer", then "Historique" | 60,000 DT becomes credit; the history shows 560,000 → 500,000 |

**Result:** ☐ pass ☐ fail —

### MT-F110-03 — With the Excel file
**Covers:** AC-23 to AC-31 · **As:** `owner.a@`; active prices that start after September (the month chosen in MT-F110-01)

| # | Action | Expected result |
|---|---|---|
| 1 | "Soldes d'ouverture" → "Utiliser un fichier Excel" → "Télécharger" | A file with the students, their price, one column per month before the first month billed |
| 2 | In Excel: first student all months paid; second one two months empty; third one a dash in September; fourth one `28O` in a month; fifth one nothing. Save | The help line explains the cheques and the dash |
| 3 | Send the file | "À corriger" has the fourth student, "Rien de rempli" the fifth. Each line shows its calculation |
| 4 | "Enregistrer" at once | A list of what is missing, with links. Nothing is saved |
| 5 | Correct 280, answer "Rien payé", "Enregistrer" | "… soldes sont enregistrés" with the numbers by result |
| 6 | Send the same file again | The same lines change nothing |
| 7 | Change an amount in Excel and send it | "Déjà un solde": old and new; it changes only when ticked |
| 8 | Send any other `.xlsx` | "Ce n'est pas le fichier de MySchool" |

**Result:** ☐ pass ☐ fail —

### MT-F110-04 — Refund, Arabic, phone
**Covers:** AC-12, AC-13, AC-21 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | "Payé d'avance" higher than the rest of the year | The line says how much is credit |
| 2 | Page of the family → refund a part of the credit; then change the balance | Refused: "Annulez d'abord le remboursement" |
| 3 | "Paiements → Annulés et remboursements" → "Annuler le remboursement", then change the balance | Saved |
| 4 | The page and the Excel file in Arabic, on a phone | Right to left, no sideways scroll, "حفظ" always in sight |

**Result:** ☐ pass ☐ fail —

---

## Not testable by hand yet
- **F-110 two people on the same student (AC-4), 1,500 students (AC-32), another organization (AC-19), roles of one school (AC-18):** covered by `OpeningBalanceIT`, `OpeningBalanceLoadIT`, `OpeningBalanceFileIT` and `EstablishmentScopeSecurityIT`.
- **F-110 Arabic texts of the screens and of the Excel file:** proofreading by a native speaker.
- **F-111 AC-7 (year that has ended), AC-8 (two people at the same moment), AC-19 (audit), AC-20 (another organization):** covered by `TeacherClassIT` and `MyClassesIT`.
- **F-201 AC-21 to AC-23 (roles, audit, another school or organization):** covered by `SubjectIT`, `LevelSubjectIT` and `TeacherSubjectIT`; a director on the "Matières" of another school also by the stub e2e `subjects.spec.ts`.
- **F-201 "Matières" that do not load (message and "Réessayer"):** only this one call has to fail; covered by the stub e2e `subjects.spec.ts`.
- **F-201 Arabic texts of the screens:** proofreading by a native speaker.
- **F-111 Arabic texts of the screens:** proofreading by a native speaker.
- **F-107 AC-11 for a director who does not see the other invitation, AC-15 (100 e-mails per hour since F-111), AC-28 (two people at the same moment), AC-34 (another organization):** covered by `StaffInvitationIT`, `StaffAccessIT` and `StaffListIT`.
- **F-107 Arabic texts of the screens and of the e-mail (role names):** proofreading by a native speaker.
- **F-106 as DIRECTOR, ACCOUNTANT or SECRETARY, and with several establishments (AC-8, AC-9, AC-16, AC-31, AC-33, AC-37):** the local seed has one establishment and no such account (create them with F-107); covered by the backend tests and the stub e2e `tracking.spec.ts`.
- **F-106 undo after 10 minutes (AC-52), two users on the same box (AC-55), 1,500 students (AC-44, AC-61):** covered by `PaymentGridIT` and `TrackingLoadIT`.
- **F-106 Arabic texts of the screens:** proofreading by a native speaker.
- **F-105 as DIRECTOR, SECRETARY or ACCOUNTANT, and with several establishments (AC-2, AC-31, AC-32, AC-56, AC-57):** the local seed has one establishment and no such account (create them with F-107); covered by the backend tests and the stub e2e.
- **F-105 Arabic texts of the screens:** proofreading by a native speaker before the first sale. The Arabic receipt was read and accepted by the user on 2026-12-25.
- **F-104 with several establishments or as DIRECTOR, SECRETARY, ACCOUNTANT (AC-35, AC-41, AC-42, and "Donner la remise" for a mark set by another school):** the local seed has one establishment and no such account (create them with F-107); covered by the stub e2e `student-fees.spec.ts` and the backend tests.
- **Move to another establishment with a new class (F-103 AC-12), two people taking the last place together (AC-6):** one establishment in the local seed; covered by `EnrollmentLifecycleIT` and `EnrollmentIT`.
- **Director, secretary and accountant scoped to one establishment (F-102 AC-17, AC-28, AC-30):** the local seed has one establishment and no scoped staff account (create them with F-107); covered by the stub e2e `students-scope.spec.ts` and the backend `RecordScopeSecurityIT`.
- **Phone lookup rate limit (F-102, 60 per minute):** covered by `FamilyLookupIT` and the BFF route test.
- **Arabic F-102 copy marked [VERIFY] in the design (نشط, تسجيل جديد, الوصي, …):** proofreading by a native speaker.
- **Director limited to their own establishment (F-101 AC-10):** the local seed has no director (create one with F-107); covered by automated tests.
- **Accept refused for an account bound elsewhere (F-006 AC-6):** the console now refuses earlier (MT-F006-01); the accept-time refusal is covered by automated tests.
- **Arabic login-page and e-mail copy (F-007 §5 item 14):** proofreading of the Arabic theme texts by a native speaker before release; not a functional test.
- **Arabic catalog labels marked [VERIFY] in F-101:** proofreading by someone who knows Tunisian schools, not a functional test.
