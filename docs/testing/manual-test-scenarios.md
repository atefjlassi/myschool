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

## Not testable by hand yet
- **Director limited to their own establishment (F-101 AC-10):** no director account can be created until F-107; covered by automated tests.
- **Accept refused for an account bound elsewhere (F-006 AC-6):** the console now refuses earlier (MT-F006-01); the accept-time refusal is covered by automated tests.
- **Arabic catalog labels marked [VERIFY] in F-101:** proofreading by someone who knows Tunisian schools, not a functional test.
