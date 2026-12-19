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

**Dev users** (local only, password `Dev-only-2026!`): `admin@`, `owner.a@` (Les Oliviers, fully set up), `secretary.b@` (El Amal), `teacher.a@` (Les Oliviers), `teacher.b@` (El Amal), `parent@` (both schools); domain `@myschool.local`.
**Tools:** Mailpit http://localhost:8025 (all emails) · Keycloak admin http://localhost:8180 · one **private window per user**.
**Dev invitation:** http://localhost:3000/fr/invitations/dev-only-invitation-token-el-amal-owner-b00 (owner of El Amal for `owner.b@myschool.local`; usable once per database reset).

---

## F-002 — Login, tenancy, app shell

### MT-F002-01 — Login, language, logout
**Covers:** AC-18, AC-20…22 · **As:** `owner.a@`

| # | Action | Expected result |
|---|---|---|
| 1 | Open http://localhost:3000 | Redirect to the Keycloak login page (French) |
| 2 | Log in as `owner.a@` | Home: "Bienvenue", organization École Les Oliviers, role Promoteur |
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
| 2 | As `teacher.a@` | No expiry banner |
| 3 | As `admin@`, suspend Les Oliviers | Only allowed transitions offered |
| 4 | As `owner.a@` or `teacher.a@`, reload | "Suspended" banner, read-only |
| 5 | As `admin@`, reactivate Les Oliviers | Banner gone |
| 6 | Archive "École Test" (only a test organization): type the slug to confirm | Archived; no transition out |

**Result:** ☐ pass ☐ fail —

### MT-F004-03 — Owner invitation, end to end
**Covers:** AC-2…6, AC-14, AC-15 · **As:** `admin@`, then the invitee · **Preconditions:** an open organization (e.g. École Test)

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
**Covers:** AC-3, AC-4 · **As:** `owner.b@`

| # | Action | Expected result |
|---|---|---|
| 1 | Make two terms overlap | Error on the term's date field |
| 2 | Put a term outside the year | Error on that field |
| 3 | Valid year 2026-2027 with 3 terms | Saved; next step |
| 4 | For the second establishment, "Copier depuis…" | Dates copied and editable |

**Result:** ☐ pass ☐ fail —

### MT-F101-04 — Levels, classes, services
**Covers:** AC-5, AC-6, AC-7 · **As:** `owner.b@`

| # | Action | Expected result |
|---|---|---|
| 1 | Levels step | Levels of the chosen cycles pre-ticked |
| 2 | (Secondary establishment) save 2ème–4ème without a section | Refused |
| 3 | Classes: 3 per level | Names 7B1, 7B2, 7B3…; editable list |
| 4 | Rename one class to an existing name | Refused (duplicate) |
| 5 | Delete one generated class before saving | Removed |
| 6 | Services: pick Cantine + add a custom one | Saved |
| 7 | Done | Checklist with next actions |

**Result:** ☐ pass ☐ fail —

### MT-F101-05 — Resume and language
**Covers:** AC-1, AC-11 · **As:** an owner with unfinished setup (e.g. a new organization from MT-F004-03)

| # | Action | Expected result |
|---|---|---|
| 1 | Stop half-way; log out; log back in; open the home page | Redirected to the first unfinished step |
| 2 | Type in a form without saving, switch to العربية | Input kept; RTL; catalog labels in Arabic |
| 3 | Finish the wizard; open the home page | No more redirect |

**Result:** ☐ pass ☐ fail —

### MT-F101-06 — Settings after setup
**Covers:** AC-8, AC-9 · **As:** `owner.a@` (Les Oliviers is fully set up)

| # | Action | Expected result |
|---|---|---|
| 1 | Log in | **Not** redirected to the wizard |
| 2 | "Paramètres" → organization, establishments, year, levels, classes, services | Everything editable with the same rules |
| 3 | Deactivate a level that has classes, then save the level selection | Level stays deactivated |
| 4 | Reactivate one of its classes | Refused ("Ce niveau n'est pas ouvert cette année.") |
| 5 | "Réactiver" the level | Active again; the class can now be reactivated |
| 6 | As `admin@`, open the audit page | Organization / establishment changes and "setup completed" listed |

**Result:** ☐ pass ☐ fail —

---

## F-007 — Branded login pages

Precondition for every F-007 scenario: the stack was recreated once after F-007 (`docker compose down -v`, then `docker compose up -d`, section 0 step 2), so Keycloak has the `myschool` theme and the new realm settings. Without it you still see Keycloak's generic page.

### MT-F007-01 — Login page look, FR/AR, desktop and phone
**Covers:** AC-1…5, AC-7 · **As:** anonymous

| # | Action | Expected result |
|---|---|---|
| 1 | Open http://localhost:3000/fr on a desktop-width window | MySchool login page: form on the left, dark blue panel on the right with "M", "MySchool", "Bienvenue sur MySchool" **and** "مرحبًا بكم في MySchool", tagline in French. Tab title "Connexion · MySchool". Focus in the e-mail field |
| 2 | Check the form | "Adresse e-mail", "Mot de passe" with an eye button, "Mot de passe oublié ?" under the password, "Se connecter", line "Les comptes MySchool sont créés sur invitation." No "remember me", no "create account" |
| 3 | Click "العربية" (top corner) | Same page in Arabic, right to left: form on the right, panel on the left. E-mail and password text still typed left to right |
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
| 3 | Quickly submit two wrong passwords for `teacher.b@`, then the right one | Still the same alert (temporary lock), no "account locked" text and no minutes. Wait one minute: the right password works |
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
| 1 | Private window: open http://localhost:3000/fr?x=1; on the login page click "العربية"; sign in as `teacher.b@` | The app opens at `/ar?x=1`, in Arabic. A later login from another browser also opens in Arabic (preference saved) |
| 2 | New private window: open `/ar`, click "Français" on the login page, sign in as `teacher.b@` | The app opens at `/fr` (restores the French preference) |
| 3 | New private window: open `/fr`, sign in as `teacher.a@` **without** touching the language switch | Stays on `/fr` (no switch happened) |
| 4 | New private window: login page, click "العربية", sign in as `admin@` | The platform console opens in French, no error. Then repeat choosing "Français" to restore |
| 5 | Stop Keycloak (`docker compose stop keycloak`), then in the app change the language in the header; start Keycloak again | Error "Le service d'identité est indisponible…"; the language does **not** change (nothing saved) |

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
| 1 | On the login page press Tab repeatedly | Order: Français, العربية, e-mail, password, eye button, "Mot de passe oublié ?", "Se connecter"; a clear blue outline on each |
| 2 | Eye button with Enter | Password shown, the button label changes to "Masquer le mot de passe"; again to hide |
| 3 | DevTools → disable JavaScript; sign in, request a reset, follow an activation link to the end | Everything works; only the eye button and the "Connexion en cours…" state are missing |

**Result:** ☐ pass ☐ fail —

---

## Not testable by hand yet
- **Director limited to their own establishment (F-101 AC-10):** no director account can be created until F-107; covered by automated tests.
- **Accept refused for an account bound elsewhere (F-006 AC-6):** the console now refuses earlier (MT-F006-01); the accept-time refusal is covered by automated tests.
- **Arabic login-page and e-mail copy (F-007 §5 item 14):** proofreading of the Arabic theme texts by a native speaker before release; not a functional test.
- **Arabic catalog labels marked [VERIFY] in F-101:** proofreading by someone who knows Tunisian schools, not a functional test.
