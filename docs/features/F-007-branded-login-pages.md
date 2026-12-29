# F-007 — Branded login pages

- **Release:** R0 (platform polish)
- **Status:** approved (2026-12-19) — derived from the approved F-007 design (Gate 1b, 2026-12-19)
- **Modules:** Keycloak theme `myschool` (login + email) under `docker/keycloak/themes/myschool/`, realm settings (`docker/keycloak/myschool-realm.json`); frontend BFF `/auth/callback` (language carry-over); e2e (full stack). No backend module, no database change.
- **Builds on:** F-002 (Keycloak login via BFF, AC-13 FR/AR login theme, AC-18 logout), F-004 (AC-14…16 password reset, policy, emails; §6.4 account setup), F-006 — ADR-0003, ADR-0004, ADR-0008, ADR-0011, ADR-0012
- **Design (binding):** `docs/design/F-007-login-pages/README.md` (direction **B, split screen**; decisions Q1–Q15 of Gate 1b) and `docs/design/F-007-login-pages/prototype.html`
- **Roles:** every user who signs in: `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`, `PLATFORM_ADMIN`; invitees (no membership yet); later `PARENT` (R3). The pages do not change with the role.

## Why
The login page is the first MySchool screen an owner, a secretary or a parent sees, and today it is Keycloak's generic page. It does not look like the product we demo, its Arabic is untested, and the reset and account-activation e-mails use Keycloak's default template. A branded, bilingual login with clear messages makes the product look finished at the demo. It also saves the secretary the support calls ("I can't log in", "I never got the e-mail").

## User stories
- As **office staff on a desktop** (owner, director, secretary, accountant), I want a clean MySchool login page in French or Arabic, so that I recognise the product and sign in without hesitation.
- As a **teacher on my phone**, I want a compact login page that does not zoom or overflow, so that I can sign in quickly between classes.
- As **any user who forgot the password**, I want to request a reset link and get a clear, branded e-mail in my language, so that I can choose a new password alone, without calling the school.
- As an **invitee** (new owner now, new staff with F-107), I want the activation e-mail and pages to tell me the steps (check my name, choose my password), so that I finish my account setup at the first try.
- As a **user who picks Arabic on the login page**, I want the app to open in Arabic after I sign in, so that I do not have to switch language twice.
- As a **school owner**, I want the login page to never reveal whether an e-mail has an account, so that nobody can test which of my staff use MySchool.
- *Later (R3)*, as a **parent on a phone**, I use the same pages; only the login label changes when phone login arrives.

## Acceptance criteria

The layout, components, wording (FR/AR) and states are those of the design: README §2 direction B, §3 page inventory, §4 copy table, §6 accessibility. "Shows the design copy for X" means the §4 entry for X in the current language. The ACs below do not repeat the copy. A difference from the design in the build is a defect, unless it is reported and accepted.

### Shared layout (all pages)
- **AC-1** Given any Keycloak page reachable with our realm settings (login, forgot password, activation intro, your information, choose password, info, page expired, error, logout confirm), when it renders on a desktop (≥ 900 px), then it uses the split layout of direction B: form column at the inline start (max 400 px, no card), language switch at the top end, `brand-950` panel at the inline end with the "M" wordmark placeholder, "MySchool" in Latin script, the welcome line in French (`lang="fr"`) **and** Arabic (`lang="ar" dir="rtl"`) at once, and the tagline in the current language. Footer "© 2026 MySchool". One `<h1>` inside `<main>`. Document title "<page> · MySchool".
- **AC-2** Given a viewport under 900 px (reference phone: 390 px wide), when any page renders, then the panel collapses into the 112 px `brand-950` band (wordmark plus the bilingual welcome on one line), the form sits below, there is no horizontal scroll, inputs use 16 px text (no iOS zoom), and inputs, buttons, language-switch items and text links have a hit area of at least 44 px. The layout also reflows at 320 px and at 200 % zoom.
- **AC-3** Given the current Keycloak locale is `ar`, when a page renders, then `<html lang="ar" dir="rtl">`, the form is on the right and the panel on the left, direction-dependent icons (the "back" arrow) are flipped, and the layout uses only logical CSS properties. E-mail and password inputs stay `dir="ltr"`, aligned to the end. Name inputs use `dir="auto"`. Arabic body text is 15 px with line height 1.7. Given `fr`, `<html lang="fr" dir="ltr">`.
- **AC-4** Given any page, when I use the language switch (since 2026-12-29, IMP-005: the flag of France with "FR", the flag of Tunisia with "ع"; the name of the language is the accessible name and the tooltip, the current one marked `aria-current="true"`), then the same page reloads in the other language. Typed values are kept only where Keycloak keeps them (e-mail). The form's state is not lost in any other way.
- **AC-5** Given any page or e-mail, when it loads, then it makes **no request to a host other than Keycloak itself**: fonts (Outfit, Inter fallback, Noto Sans Arabic) are self-hosted woff2 files copied from `frontend/src/fonts/`, and there is no CDN, analytics or remote image. Verified in the full-stack test by recording network requests.
- **AC-6** Given pages that our realm settings never reach (registration, OTP, verify e-mail, identity-provider linking, WebAuthn, terms, identity-first login, select authenticator), when one is reached anyway, then it renders inside our layout with Keycloak's default inner markup (no broken page). These pages are not tested beyond one smoke render.

### Login
- **AC-7** Given I open any protected app page without a session, when the BFF sends me to Keycloak with `ui_locales=fr|ar`, then the login page shows in that language with the design copy: title, subtitle, "Adresse e-mail" field (`type="text"`, `inputmode="email"`, `autocomplete="username"`, `autocapitalize="none"`, `spellcheck="false"`, required), password field (`autocomplete="current-password"`, required, never prefilled), "Mot de passe oublié ?" link under the password field, "Se connecter" primary button, and the line "Les comptes MySchool sont créés sur invitation." There is **no** "remember me" checkbox and **no** "create account" link. Focus starts on the e-mail field.
- **AC-8** Given valid credentials, when I submit, then I return to the app exactly as today (`/auth/callback` → `returnTo` or home). Given JS is on, while submitting the button is disabled and shows "Connexion en cours…" with a spinner that respects `prefers-reduced-motion`. A double click sends one request.
- **AC-9** Given a wrong password for an existing account **or** any password for an unknown e-mail, when I submit, then the same error alert shows in both cases: the design copy "Adresse e-mail ou mot de passe incorrect." followed by the permanent lockout hint ("…bloquée quelques minutes…"). The e-mail stays filled, the password is cleared, and focus moves to the alert. The HTML of the two responses differs only in the echoed e-mail value.
- **AC-10** Given an account temporarily locked by brute-force protection, when I submit any password (right or wrong), then the page is **identical to AC-9**: same alert, same hint, no "account locked" wording, nothing that tells a locked existing account from an unknown e-mail (Gate 1b Q3). No number of minutes is ever shown.
- **AC-11** Given a disabled account (an administrator disabled it in Keycloak), when I submit, then the page shows the design copy "Ce compte est désactivé. Contactez l'administration de votre école." **only if** Keycloak shows it after a correct password. Otherwise it shows the AC-9 text. Phase 2 verifies which behaviour Keycloak 26 has (Open question 2). A disabled account must never be distinguishable from an unknown e-mail when the password is wrong.
- **AC-12** Given I submit with an empty field (HTML validation bypassed), when the page returns, then an error summary "Veuillez corriger les points suivants :" appears at the top of the form with a link to each invalid field. The field has `aria-invalid="true"`, a red border and its message below ("Saisissez votre adresse e-mail." / "Saisissez votre mot de passe."), linked by `aria-describedby`.
- **AC-13** Given the login page was left open longer than Keycloak's login timeout, when I submit, then an info alert shows the design copy "Votre tentative de connexion a expiré. Veuillez vous reconnecter." above an empty form.
- **AC-14** Given my organization is `SUSPENDED`, when I log in, then the login page behaves normally. The suspended banner is the app's job (F-004 AC-8). Login has no read-only state.

### Forgot password (F-004 AC-14 and AC-16 kept)
- **AC-15** Given I click "Mot de passe oublié ?", when the page opens, then it shows the design copy (title, intro, e-mail field with the login attributes, "Envoyer le lien", "Retour à la connexion" with a back arrow flipped in RTL). The e-mail is prefilled with what I typed on the login page, if Keycloak keeps it (Open question 6). Otherwise it is empty.
- **AC-16** Given I submit an empty e-mail, then the error summary and the field error "Saisissez votre adresse e-mail." show.
- **AC-17** Given I submit **any** e-mail, known or unknown, when Keycloak accepts the form, then I return to the login page with the same success alert "Vérifiez votre boîte e-mail" and the neutral text (link valid 30 minutes, check spam). The page is identical for known and unknown addresses. A reset e-mail is sent only if the account exists (verified in Mailpit). The login form below stays usable.

### Account activation (invitation, ADR-0011)
- **AC-18** Given a new invitee clicks the "Activez votre compte MySchool" e-mail link (actions `UPDATE_PROFILE` + `UPDATE_PASSWORD`), when the link is valid, then an intro page shows the design copy "Activez votre compte": the intro, a numbered list of 2 steps ("Vérifier votre nom", "Choisir votre mot de passe"), the hint "Ce lien est personnel. Ne le partagez pas." and the "Commencer" button. Given an existing user who only gets `UPDATE_PASSWORD`, then the list shows only "Choisir votre mot de passe". If Keycloak 26 has no intro page and starts the first action directly (Open question 3), this AC is replaced by "the first action page opens directly", and the e-mail (AC-32) remains the only list of steps.
- **AC-19** Given "Vos informations" (new invitee only), when it opens, then it shows the e-mail as a **read-only** input (`readonly`, `aria-readonly`, grey background, focusable) with the help text "L'adresse de votre invitation…", and empty required fields "Prénom" (`autocomplete="given-name"`) and "Nom" (`autocomplete="family-name"`), both `dir="auto"`, any script. There is no username field and no other personal field. There is no step indicator.
- **AC-20** Given I submit with a missing name, a name longer than 255 characters, or characters forbidden by Keycloak's person-name validator, then the error summary and the field errors show the design copy ("Saisissez votre prénom." / "Saisissez votre nom." / "Texte trop long (255 caractères au plus)." / "Ce champ contient des caractères non autorisés."), and my typed values are kept. Given valid names, "Continuer" leads to "Choisissez votre mot de passe".
- **AC-21** Given an attempt to change the e-mail (tampered form), when it is submitted, then the e-mail is not changed: the user profile makes `email` view-only for users.

### Choose password (reset link and invitation)
- **AC-22** Given I open "Choisissez votre mot de passe" (from a reset link, or as the invitation's password step), when it renders, then it shows the design copy: one neutral title for both flows, the intro, "Nouveau mot de passe" and "Confirmez le mot de passe" (`autocomplete="new-password"`, show/hide on each), a hidden `username` field holding my e-mail (for password managers), the tip, the checkbox "Me déconnecter de mes autres appareils" **checked by default** in both flows, and "Enregistrer le mot de passe". Focus starts on the new password.
- **AC-23** Given the page, then the rules list is **always visible** under the first field and referenced by its `aria-describedby`: at least 10 characters, different from your e-mail address, different from your last 3 passwords. With JS, the length rule is ticked live with an icon plus the screen-reader text "(fait)" (never colour alone). The server stays the only judge.
- **AC-24** Given I submit, when the server rejects it, then I see **one** error at a time with the design copy, as a field error plus the error summary, and both password fields come back empty:
  - empty → "Saisissez un mot de passe."
  - confirmation differs → "Les deux mots de passe ne sont pas identiques." on the confirmation field
  - fewer than 10 characters → "Le mot de passe doit contenir au moins 10 caractères.", and the length rule in the list turns red with a cross icon
  - more than 128 characters → "Le mot de passe ne doit pas dépasser 128 caractères."
  - equal to my e-mail or username → "Le mot de passe ne doit pas être votre adresse e-mail." (one wording for `notEmail` and `notUsername`)
  - one of my last 3 passwords → "Vous avez déjà utilisé ce mot de passe récemment. Choisissez-en un autre."
  The numbers shown come from the realm policy (`{0}`), not from hardcoded text.
- **AC-25** Given a valid new password from a **reset link opened in the browser that holds the login session**, when I save, then Keycloak signs me in and returns me to the app (no extra page), and my other sessions end if the box was checked.
- **AC-26** Given a valid new password from a reset link with **no login session** (other browser or device), when I save, then the info page "Mot de passe modifié" shows with "Se connecter", which goes to the login page.
- **AC-27** Given a valid new password in the **invitation** flow, when I save, then the info page "Votre compte est prêt" shows with "Continuer", which goes to the app accept page (`redirect_uri`, F-004 §6.5). From there the normal login and accept flow runs, unchanged.

### Info, page expired, error, logout
- **AC-28** Given any info page (account ready, password changed, logged out), then it shows a success icon (green circle with check) plus the title, body and action from the design, in the form layout. Focus moves to the `<h1>`.
- **AC-29** Given I press the browser Back button after a step, or resubmit an old form, when Keycloak detects it, then the "Cette page a expiré" page shows with "Recommencer la connexion" (restarts the flow at login) and "Continuer là où j'en étais" (resumes the current step).
- **AC-30** Given a Keycloak error, when the error page renders, then it uses one layout (red alert icon, title, body, actions, focus on `<h1>`), with these variants:
  - **link expired or already used** (reset or activation link): "Lien expiré ou déjà utilisé", with a body that also tells invitees to reopen their invitation link (this resends the activation e-mail, F-004 §6.4; Gate 1b Q12), "Demander un nouveau lien" (→ forgot password) and "Retour à la connexion"
  - **cookies blocked**: "Cookies désactivés", "Recommencer la connexion"
  - **another account already signed in in this browser** (activation link opened while logged in as someone else): "Une autre session est ouverte", "Se déconnecter" and "Retour à MySchool". The other account's username is **never** shown.
  - **anything else**: "Une erreur est survenue", "Retour à MySchool" (the client's base URL, or the app URL when there is no client)
  No page shows a stack trace, an exception text or a raw message key. A Keycloak reference id, if available, shows only as a small grey "Référence : …" line (Open question 7).
- **AC-31** Given I log out from the app user menu with the id token kept (normal case, F-002 AC-18), then no Keycloak page shows: I land on the app `/`, which goes to the login page (unchanged behaviour). Given the fallback without `id_token_hint`, then Keycloak shows the confirm page "Se déconnecter ?" (body, "Se déconnecter", "Retour à MySchool"), then the "Vous êtes déconnecté" page with the shared-computer advice and "Se reconnecter" (→ login).

### Transactional e-mails (changes F-004 open question 2)
- **AC-32** Given a password reset or an account activation, when Keycloak sends the e-mail, then it uses the `myschool` e-mail theme as in design §3.10:
  - a single column at most 600 px wide, built with tables, inline CSS, **no images** (the wordmark is HTML text), the button colour `brand-500` with a fallback link under it, and the footer "E-mail automatique envoyé par MySchool. Merci de ne pas y répondre."
  - an HTML part **and** a plain-text part with the same content
  - **one language only**: the user's Keycloak `locale` (Gate 1b Q7). The AR version has `dir="rtl"` on `<html>` and the main table, right-aligned text, and the font stack Noto Sans Arabic → Tahoma → Arial.
  - a greeting with the first name when it is known ("Bonjour Amel,"), otherwise without a name ("Bonjour,")
  - **reset**: subject "Réinitialisez votre mot de passe MySchool", button "Choisir un nouveau mot de passe", validity of 30 minutes, the "ignore if you did not ask" line
  - **activation**: subject "Activez votre compte MySchool", a body naming the required actions (both steps, or only the password for an existing user), button "Activer mon compte", validity of 24 hours, the "personal, do not forward" line
  - the validity text comes from Keycloak's link expiration value, not from hardcoded text
  The sender stays `no-reply@<domain>` / "MySchool" (F-004 AC-16). Locally, both e-mails are visible in Mailpit, in FR and in AR.
- **AC-33** Given a user whose stored `locale` is `fr` requests a reset from the Arabic login page, then the e-mail language follows what Keycloak 26 actually does (stored locale or page locale). Phase 2 verifies it (Open question 5), and the full-stack test asserts the verified behaviour. Either result is acceptable. The e-mail never mixes both languages.

### Language carried back into the app (Gate 1b Q5)
- **AC-34** Given I arrive at the login page in French (`returnTo=/fr/...`) and switch to Arabic on the Keycloak page, when I sign in, then the app opens in Arabic: the BFF takes the locale chosen on Keycloak (claim in the token, mechanism decided in design), replaces the locale segment of `returnTo` (`/fr/students` → `/ar/students`, query string kept), and updates the `NEXT_LOCALE` cookie. Without `returnTo` I land on `/ar`. Given I did not switch, then behaviour is unchanged.
- **AC-35** Given a platform admin who chose Arabic on the login page, when the target is the platform console, then the console still opens in French (the console is French-only, F-004 §10), and no error occurs.
- **AC-36** Given the token carries no locale or an unsupported value, then the BFF keeps today's rule (`NEXT_LOCALE` cookie, else the stored preferred locale), and `returnTo` stays relative-only (ADR-0008 §4: no open redirect introduced).

### Accessibility (WCAG 2.1 AA)
- **AC-37** Given any page, then every control shows a **2 px solid `brand-500` focus outline** (offset 2 px) on `:focus-visible`. Every input has a visible `<label for>`. Fields use no placeholders. Text colours meet the design §6 contrast values: error text `red-700` (never `red-500`/`red-600`), help text `gray-500`, never `gray-400` for text.
- **AC-38** Given a server-rendered form error, then the error summary (`role="alert"`, `tabindex="-1"`) receives focus on load and links to each invalid field. Single-message errors (AC-9) are one alert without links. Every alert has an icon **and** text: status is never shown by colour alone.
- **AC-39** Given the keyboard only, then on the login page the tab order is language switch → e-mail → password → show/hide → "Mot de passe oublié ?" → "Se connecter". Other pages follow reading order (fields → primary → secondary links). `Enter` submits. The show/hide button is a real `<button type="button">` (44 × 44, `aria-pressed`, `aria-controls`, label switching between "Afficher…" and "Masquer…"), rendered only when JS runs.
- **AC-40** Given JS is disabled, then every page still works end to end (sign in, request a reset, activate, set a password, log out). Only the show/hide button, the live length tick, the submitting state and focusing the error summary are lost.
- **AC-41** An automated accessibility check (axe or equivalent) on login, forgot password, choose password (with an error) and the error page, in FR and AR at desktop and 390 px, reports no serious or critical violation. The known input-border contrast gap (`gray-300`, Gate 1b Q13) is the only accepted exception and is documented in the test.

### Non-regression
- **AC-42** Existing full-stack specs (login, logout, password reset, invitation with policy error) pass against the new theme. Form element ids stay `#kc-form-login`, `#username`, `#password`, `#kc-login`, `#kc-reset-password-form`, `#password-new`, `#password-confirm`, `#firstName`, `#lastName`, `#email`. The realm imports with `loginTheme: myschool` and `emailTheme: myschool` (checked by `KeycloakRealmIT`).

## Business rules
- **Never reveal account existence.** Login errors, lockout, the forgot-password confirmation and response timing must not differ between an existing and an unknown e-mail (AC-9, AC-10, AC-17). This rule wins over helpfulness: no "this account is locked" and no "no account with this e-mail".
- **Password policy unchanged** (F-004 AC-15): `length(10) and maxLength(128) and notUsername and notEmail and passwordHistory(3)`. The rules list repeats the policy. If the policy changes, the rules list must change with it (the numbers come from the realm where Keycloak passes them).
- **Lifespans unchanged:** reset link 30 min (`actionTokenGeneratedByUserLifespan` 1800 s), activation link 24 h (`lifespan=86400`), brute-force protection on: 1 minute after 5 wrong passwords, longer if they go on, 15 minutes at most (2026-12-29, IMP-004; Keycloak's default is 30). Pages say "quelques minutes" and never print a lockout duration.
- **No sign-up, no "remember me"** (`registrationAllowed: false`, `rememberMe: false`): accounts exist only by invitation.
- **No per-school branding.** One realm, one login page: the school is unknown before login. ADR-0012 §4 tenant branding applies inside the app only.
- **No support contact** on any page or e-mail until a support channel exists (Gate 1b Q10).
- **Names entered in Keycloak** are first and last name only, in any script. Bilingual FR/AR staff names that print on official documents belong to the app (F-107), not Keycloak (Gate 1b Q11). The app must cope with empty Keycloak names (shows the e-mail), for example after an invitee recovered access via "Mot de passe oublié ?" and skipped the profile step (Gate 1b Q12).
- **Login label** stays "Adresse e-mail". It becomes "E-mail ou numéro de téléphone" only when phone login arrives (R3, Gate 1b Q4).
- **Session expiry** in the app leads to the plain login page. There is no app-specific "session expired" message on Keycloak (Gate 1b Q15).
- Arabic copy items marked for native review in design §4 (`ms.panel.tagline`, `login.sent.body`, `error.cookie.body`) **[VERIFY]** with a native speaker before release. This does not block the build.

## Data
- **No new tenant data, no migration, no new PII.** Everything shown is Keycloak model data (design §5). There are no student fields anywhere.
- Keycloak realm changes (`myschool-realm.json`): `loginTheme: myschool`, `emailTheme: myschool`; user profile: `email` view-only for users, `username` hidden, `firstName`/`lastName` required with length 1–255 and the person-name validator; a protocol mapper exposing the user's `locale` in the token if not already present (for AC-34). The realm change needs `docker compose down -v` locally (release note).
- Theme files: `docker/keycloak/themes/myschool/` (login templates, `messages_fr/ar.properties`, CSS with the theme colours copied from `globals.css` (ADR-0022), self-hosted fonts under the OFL licence, e-mail templates HTML + text).

## API
- **No new endpoint and no change to the backend contract** is expected. Everything goes through Keycloak forms.
- **Small BFF change** for AC-34…36: `/auth/callback` reads the locale from the token and rewrites the locale segment of `returnTo`. Whether this touches `docs/api/openapi.yaml` is decided in design. The expected answer is **no**, unless the architect also chooses to persist the language through the existing preferred-locale endpoint, which needs no contract change either.

## UI
- Screens, states and copy: design README §3 (pages), §4 (copy table, FR/AR, Keycloak keys), §6 (accessibility), §7 (templates, theme), and the prototype (toolbar: page, state, FR/AR, desktop/mobile, direction B).
- Theme tooling (plain FreeMarker or Keycloakify) is an architect decision (ADR if not plain FreeMarker). The design recommends plain FreeMarker.
- Key terms: see the glossary entries added with this spec (Login page, Account activation, Password reset).
- **Manual test scenarios:** the PR adds an `F-007` section to `docs/testing/manual-test-scenarios.md` (login FR/AR desktop and 390 px, neutral errors, reset with Mailpit, invitation activation, language carry-over, error pages).

## Out of scope
- **Per-school branding** on the login page (logo or name of the school). This needs Keycloak Organizations or subdomains, to revisit when a school asks.
- **Phone-number login / OTP by SMS** (parents, R3).
- **App-wide input border contrast fix** (`gray-300` → stronger). This is a separate design-system item. F-007 only adds the strong focus outline.
- **Support contact** (phone, WhatsApp, e-mail) on pages or e-mails.
- **Keycloak account console theme** (`/account`): not linked from the app, so it keeps the default look.
- A real logo (the "M" placeholder stays until one exists), a "you are logged out" message on the normal logout path, a step indicator in the invitation flow, and an app-specific "session expired" message on the login page.
- Our own invitation e-mail (F-004 §7, Thymeleaf), which is not a Keycloak e-mail and is unchanged.
- Dark mode on the auth pages.

## Decisions changed by this spec
- **F-004 open question 2** ("Keycloak default e-mail template, MySchool name only") is replaced: F-007 themes the reset and activation e-mails (Gate 1b Q6). F-004 §8 `emailTheme: keycloak` becomes `myschool`.

## Open questions
None needs a user decision: the user settled the product choices at Gate 1b (Q1–Q15). The items below are **Keycloak 26 behaviours to verify in Phase 2** (architect spike or full-stack test). Each AC already states the fallback, so the spec stands whatever the answer.

1. **Lockout message [VERIFY]:** which message Keycloak shows for a brute-force-locked account (`accountTemporarilyDisabledMessage` or `invalidUserMessage`), and whether it shows for a wrong password too. The theme must map it to the AC-9 text either way (AC-10).
2. **Disabled account [VERIFY]:** whether `accountDisabledMessage` shows only after a correct password. If it shows with any password, use the AC-9 text (AC-11).
3. **Activation intro page [VERIFY]:** whether Keycloak 26 shows a required-actions intro (`info.ftl` with `requiredActions`) after the action link, or jumps to the first action (AC-18 fallback).
4. **Template names [VERIFY]:** `login-update-profile.ftl` vs `update-user-profile.ftl`; v2 field macros (`field.ftl`, `buttons.ftl`); `parent=keycloak.v2` vs `parent=base`; message keys marked [VERIFY] in design §4.
5. **E-mail locale [VERIFY]:** for a reset requested from a page in another language than the user's stored `locale`, which language Keycloak uses. Also whether switching language on the login page updates the user's stored `locale` (AC-33, AC-34).
6. **Locale and RTL helpers [VERIFY]:** whether `locale.rtl` exists in 26 (else derive `dir` from the language tag), and whether `auth.attemptedUsername` prefills the forgot-password form (AC-15).
7. **Error reference [VERIFY]:** whether a Keycloak error id is available to `error.ftl` for the "Référence : …" line. If not, the line is dropped.
8. **Locale claim [VERIFY]:** whether the token already carries `locale` (default `profile` scope mapper) or needs a mapper (AC-34). The architect confirms it.

## Design

Architect, 2026-12-19. Inputs: this spec, design README + prototype (direction B, binding), ADR-0003/0004/0008/0011/0012, realm and users JSON, `docker-compose.yml`, `frontend/src/app/auth/*`, `frontend/src/lib/auth/*`, `globals.css`, `KeycloakRealmIT`, `KeycloakInvitationIT`, `frontend/e2e/fullstack/*`.

**Summary.** There is no backend module, no table, no event and no OpenAPI change. F-007 adds three things:
- a **plain FreeMarker** Keycloak theme `myschool` (login + email) with `parent=base`, in `docker/keycloak/themes/myschool/`, mounted into the dev container and into every Testcontainers Keycloak
- realm settings: theme names and user-profile permissions
- a small change in the BFF `/auth/callback`: the language chosen on the Keycloak page is read from the validated ID token's `locale` claim, the `returnTo` locale segment is swapped, and `NEXT_LOCALE` is updated

The ADR is a Gate 2 question (G1).

### §1 Theme tooling and structure

#### §1.1 Plain FreeMarker, not Keycloakify (decided)
| Criterion | Plain FreeMarker | Keycloakify |
|---|---|---|
| Works without JS (AC-40) | yes, server-rendered | **no**: the pages are a React SPA, so every page needs JS. This alone rules it out. |
| Build / dependencies | none. Files are mounted as they are, and the edit-reload loop works with `start-dev`. | `keycloakify` + Vite + a Maven/Java step to build the theme jar inside the frontend toolchain. New dependencies need approval, and the build gets heavier. |
| Keycloak 26.x upgrades | templates follow the `base` contract (`registrationLayout`, `url.*`, `messagesPerField`) | follows Keycloakify releases that track Keycloak, which adds another upgrade axis |
| Size of the job | 8 small templates + 1 layout + 2 e-mails | the same screens in JSX, plus the plumbing |

The team writes HTML/CSS (frontend-dev) in FreeMarker. The cost is two template conventions (JSX in the app, FTL in Keycloak). It is contained in one folder.

#### §1.2 Parent theme: `parent=base`, `import=common/keycloak` (decided; settles Open question 4, part 3)
- We replace `template.ftl` and every designed page. `keycloak.v2` would only add PatternFly 5 CSS (heavy), dark-mode handling and its own `field.ftl`/`buttons.ftl` macros, which our markup would not use. With `parent=keycloak.v2`, the pages we do not design (AC-6) would emit PF5 classes our CSS does not style.
- `base` holds all message bundles, including Keycloak's `messages_ar`. So inheriting from `base` keeps every key we do not override. `base` pages call `<@layout.registrationLayout …; section>` with the `header`/`form`/`info`/`socialProviders` sections and use `properties.kc*Class`. Our `template.ftl` keeps **the same macro name and parameters** (`displayInfo`, `displayMessage`, `displayRequiredFields`, `bodyClass`). `theme.properties` maps the main `kc*Class` properties (`kcInputClass`, `kcButtonPrimaryClass`, `kcLabelClass`, `kcFormGroupClass`, `kcAlert*`…) onto our CSS classes, so AC-6 pages render inside our layout with a decent look.
- `import=common/keycloak` stays so that `base` pages that load `${url.resourcesCommonPath}/…` scripts (WebAuthn etc.) keep working. Keycloak serves those itself, so AC-5 still holds. We link no common CSS.
- Keycloak 24 removed `update-user-profile.ftl`. `login-update-profile.ftl` is the UPDATE_PROFILE template and renders the user profile (Red Hat build of Keycloak 24 migration notes). **We override `login-update-profile.ftl` only** (Open question 4, part 1, settled; the IT re-checks it, §5).

#### §1.3 Files (all new)
```
docker/keycloak/themes/myschool/
├── login/
│   ├── theme.properties          parent=base, import=common/keycloak, locales=fr,ar, kc*Class mappings,
│   │                             msPasswordMinLength / msPasswordMaxLength / msPasswordHistory (fallback, §1.6)
│   ├── template.ftl              direction B layout: <html lang dir>, skip link, language switch, panel/band,
│   │                             <main> with one <h1>, footer; macro registrationLayout (base-compatible)
│   ├── ms-components.ftl         our macros: textField, passwordField (show/hide), errorSummary, alert, icon,
│   │                             backLink, submitButton (imported by our pages only)
│   ├── login.ftl                 3.1
│   ├── login-reset-password.ftl  3.2
│   ├── info.ftl                  3.3 activation intro + 3.6 info variants + logged out (§1.5)
│   ├── login-update-profile.ftl  3.4
│   ├── login-update-password.ftl 3.5
│   ├── login-page-expired.ftl    3.7
│   ├── error.ftl                 3.8 (§1.5)
│   ├── logout-confirm.ftl        3.9
│   ├── messages/messages_fr.properties, messages_ar.properties
│   └── resources/
│       ├── css/myschool.css      hand-written, tokens as CSS variables, logical properties only
│       ├── js/myschool.js        progressive enhancement only (§1.7), loaded with `defer`, no inline JS
│       └── fonts/Outfit-latin-wght.woff2, Inter-latin-wght.woff2, NotoSansArabic-arabic-wght.woff2,
│                 OFL-Outfit.txt, OFL-Inter.txt, OFL-NotoSansArabic.txt
└── email/
    ├── theme.properties          parent=base, locales=fr,ar
    ├── html/template.ftl         macro emailLayout (tables, inline CSS, dir), used by all Keycloak e-mails
    ├── html/password-reset.ftl, html/executeActions.ftl
    ├── text/password-reset.ftl, text/executeActions.ftl
    └── messages/messages_fr.properties, messages_ar.properties
```
`select-authenticator.ftl`, `register.ftl`, OTP, WebAuthn, IdP, terms and identity-first templates are **not** overridden (AC-6). They render through our `template.ftl`.

#### §1.4 Shared layout rules (`template.ftl`)
- `<html lang="${msg('ms.lang')}" dir="${msg('ms.dir')}">`, with `ms.lang=fr|ar` and `ms.dir=ltr|rtl` in each bundle. Direction then comes from **the same bundle as the text**, so the two cannot disagree. We do not depend on `locale.rtl`. It exists in the `base` template (keycloak#33642 shows that `keycloak.v2` once dropped it), but we do not need it. This settles Open question 6, part 1.
- Language switch: one `<a href="${l.url}" lang hreflang aria-current>` per `locale.supported`. These are **links, never forms**: the ITs take the first `<form action>` as the page form. Labels come from `ms.lang.fr`/`ms.lang.ar` (each in its own script).
- Panel/band: a static wordmark. The welcome lines are `ms.panel.welcomeFr` (in a `lang="fr" dir="ltr"` element) and `ms.panel.welcomeAr` (in a `lang="ar" dir="rtl"` element). Both keys have **the same value in both bundles**, so both lines always render.
- `<title>`: `${msg('ms.<page>.docTitle')}`. This is a FreeMarker variable each page sets before it calls the layout.
- Server messages: the layout renders **no** generic message box for our pages. Each page decides how a message shows (alert, summary or field). For non-designed pages (`displayMessage=true`), the layout renders a generic alert.
- No inline `style`/`script`. `<link rel="stylesheet" href="${url.resourcesPath}/css/myschool.css">` and `<script defer src="${url.resourcesPath}/js/myschool.js">`. No `<link rel=preconnect>` and no remote URL anywhere (AC-5).
- Stable ids (AC-42): `#kc-form-login`, `#username`, `#password`, `#kc-login`, `#kc-reset-password-form`, `#password-new`, `#password-confirm`, `#firstName`, `#lastName`, `#email`. Field error ids follow the Keycloak pattern **`input-error-<field>`** (`input-error-username`, `input-error-password`, `input-error-password-confirm`, `input-error-firstName`, `input-error-lastName`). `helpers.ts › completeKeycloakActions` selects `[id^="input-error"]`. Error summary `#ms-error-summary`, single alert `#ms-alert`, page heading `#ms-title`.
- Form contracts kept from `base` (ITs and Keycloak depend on them):
  - login posts `username`, `password` and a hidden `credentialId` to `url.loginAction`
  - forgot password links to `url.loginResetCredentialsUrl`
  - the password page posts `password-new`, `password-confirm` and `logout-sessions=on`, with a hidden `username` (`readonly`, visually hidden, `autocomplete="username"`)
  - info "proceed" actions are `<a href="${actionUri}">` styled as a button. `KeycloakInvitationIT.PROCEED_LINK` follows `href`s, so it must not be a form.

#### §1.5 Page logic that is not plain markup
**Login (`login.ftl`).**

Keycloak reports failed credentials as `message` plus `messagesPerField` on `username`/`password`. We set one text, the AC-9 copy, for every key that can show for a failed sign-in, in both bundles:
- `invalidUserMessage`
- `invalidPasswordMessage`
- `invalidUsernameMessage`
- `invalidUsernameOrEmailMessage`
- `accountTemporarilyDisabledMessage`
- `accountPermanentlyDisabledMessage`
- plus `accountDisabledMessage` (only if the spike says so, §5 item 2)

The template appends `ms.login.lockHint` when `message.summary == msg('invalidUserMessage')`. All the mapped keys render the same text, so locked, unknown and wrong-password cases produce byte-identical alerts (AC-9, AC-10). This needs no knowledge of which key Keycloak used, so Open question 1 no longer matters for correctness. The spike only records the key.

Other alerts and fields:

| Case | What renders |
|---|---|
| `message.type == 'success'` | success alert with title `ms.login.sent.title`. The body is `emailSentMessage`, overridden with the neutral copy. |
| `loginTimeout` (info) | info alert |
| field-only errors, if Keycloak reports a missing field per field | error summary with links |
| e-mail input | value `${login.username!''}` |
| password input | never prefilled |
| focus | `autofocus` on `#username`, or on `#password` when the username is prefilled |

**Forgot password.** Value `${auth.attemptedUsername!''}` (AC-15, whatever the spike finds).

**Choose password (`login-update-password.ftl`).**
- Rules list numbers come from §1.6.
- Which rule failed: the template compares `messagesPerField.get('password')` with `msg('invalidPasswordMinLengthMessage', min)` to turn the length rule red (AC-24).
- `invalidPasswordNotUsernameMessage` and `invalidPasswordNotEmailMessage` get the same text.
- Error placement: mismatch goes on `#password-confirm`, everything else on `#password-new`.
- Checkbox `logout-sessions` is checked by default (AC-22). Focus on `#password-new`.

**Profile (`login-update-profile.ftl`).**
- It renders **explicit fields**: `email` (read-only input, `readonly aria-readonly`, help text), `firstName` and `lastName` (`dir="auto"`, `autocomplete`). It does not loop over all profile attributes, so no username or extra attribute can appear, whatever the profile holds.
- Errors come from `messagesPerField`. We override `missingFirstNameMessage`, `missingLastNameMessage`, `error-invalid-length` and `error-person-name-invalid-character` (key names re-checked by the IT, §5 item 4).

**Info (`info.ftl`), variant chosen in this order:**

| # | Condition | Page |
|---|---|---|
| 1 | `requiredActions??` (execute-actions confirmation) | activation intro: a numbered list from `requiredActions` mapped to `ms.actions.step.UPDATE_PROFILE` / `UPDATE_PASSWORD`, "Commencer" = `<a href="${actionUri}">` (AC-18) |
| 2 | `client?? && client.clientId == 'myschool-invitations'` | "Votre compte est prêt", "Continuer" → `pageRedirectUri` / `client.baseUrl` / `actionUri` (AC-27) |
| 3 | `message.summary == msg('successLogoutMessage')` (key re-checked) | "Vous êtes déconnecté" (AC-31) |
| 4 | `message.summary == msg('accountPasswordUpdatedMessage')`, or a reset flow with no client redirect | "Mot de passe modifié" (AC-26) |
| 5 | anything else | generic info: the summary as body, and a back-to-app link if one exists |

Note: variant 1 applies to **every** execute-actions link. Today only invitations send one (F-004, later F-107). If an admin ever sends execute-actions for another reason, the copy "Activez votre compte" would be wrong (§8 risk R6).

**Error (`error.ftl`).** The variant comes from `message.summary` compared with `msg(key)`. We override each key with our body copy:
- **link expired or used:** `expiredActionTokenNoSessionMessage`, `expiredActionTokenSessionExistsMessage`, `expiredActionMessage`, `expiredCodeMessage`, `invalidCodeMessage`, `staleCodeMessage` [VERIFY list]
- **cookies blocked:** `cookieNotFoundMessage`
- **another session:** `differentUserAuthenticated`. We override it **without `{0}`**, so the username can never print, and the comparison works because MessageFormat ignores unused arguments.
- **generic:** anything else. The summary text is **not** shown, so no raw key or exception can leak (AC-30).

"Référence : …": the `base` `error.ftl` gets no error id. **The line is dropped** (Open question 7 fallback). The spike only confirms that no id exists.

**Logout confirm.** It posts to `url.logoutConfirmAction` with `session_code`. "Retour à MySchool" goes to `client.baseUrl` if present, else the app URL.

#### §1.6 Password-rule numbers (business rule "numbers come from the realm")
- Error messages: Keycloak passes the policy value as `{0}`. This is already realm-driven.
- Always-visible rules list: if the `login-update-password` model exposes the password policy (a `passwordPolicies` attribute is mentioned for 26.x, **[VERIFY, new]**), use it. Otherwise the numbers come from `theme.properties` (`msPasswordMinLength=10`, `msPasswordMaxLength=128`, `msPasswordHistory=3`). In that case a **drift guard** in `KeycloakThemeIT` parses the realm `passwordPolicy` and fails if it disagrees with the theme properties. The live length tick reads `data-min-length` from the same value.

#### §1.7 CSS, fonts, JS
- **Tokens without a build step.** `myschool.css` starts with a `:root` block copied from the prototype:
  - `brand-50…950` (hex equivalents of `globals.css` `--color-brand-*`)
  - gray, red, green and amber hex values from design §6 (the contrast ratios were computed on these values)
  - radius 10 px, `shadow-theme-xs/sm`

  **Sync guard:** a Vitest test `frontend/src/test/keycloak-theme-sync.test.ts` reads `globals.css` and `docker/keycloak/themes/myschool/login/resources/css/myschool.css`. It fails if any `brand-*` value differs, and if any of the 3 woff2 files differs byte-for-byte from `frontend/src/app/fonts/` (SHA-256). Tailwind v4's default grays are defined in oklch, not in `globals.css`, so the theme keeps the design's hex grays. That is a documented, intended difference.
- **Fonts:** the three variable woff2 files from **`frontend/src/app/fonts/`** (the spec's `frontend/src/fonts/` path is wrong, see spec issue S1), with their `OFL-*.txt` next to them (SIL OFL 1.1 allows bundling and redistribution when the licence is included). Stack: Latin `Outfit, Inter, ui-sans-serif, system-ui, sans-serif`. `html[lang=ar] body`: `'Noto Sans Arabic', Outfit, …` at 15 px / 1.7. `font-display: swap`. There is no Arabic preload on French pages. Note: `@font-face` `unicode-range` limits downloads anyway.
- **CSS rules:**
  - logical properties only (`margin-inline-*`, `inset-inline-*`, `text-align: start/end`); a grep check in `KeycloakThemeIT` (§6.1) fails on `left|right` in properties
  - `[dir=rtl] .ms-icon-back { transform: scaleX(-1) }`
  - inputs `font-size: 16px`, 44 px heights
  - `:focus-visible { outline: 2px solid var(--brand-500); outline-offset: 2px }`
  - `prefers-reduced-motion` stops the spinner
  - breakpoint 900 px for panel → band
- **JS (`myschool.js`, about 80 lines, no dependencies):**
  1. reveal the show/hide buttons (`hidden` by default) and wire `aria-pressed` / `aria-label` / `type`
  2. on submit: disable the button, swap the label to `data-busy-label`, ignore a second submit
  3. focus `#ms-error-summary`, else `#ms-alert`, else `[data-autofocus-title]` (info/error/expired pages)
  4. live length tick on `#password-new`

  Without JS every page still works (AC-40). Keycloak's default CSP has no `script-src`, but we stay compatible with a strict CSP (no inline JS) anyway.

### §2 E-mail theme
- `email/theme.properties`: `parent=base`, `locales=fr,ar`. We override `html/template.ftl` (the `emailLayout` macro), so **every** Keycloak e-mail (including ones we do not design, such as `email-verification`) gets the MySchool layout and direction. Body texts come from `base` when we do not override them.
- **Layout:** a 600 px single-column table, inline CSS only, no `<img>`, no web fonts. The wordmark is styled HTML text. The button is a `brand-500` "bulletproof" table-cell link, with the fallback link underneath (`word-break: break-all`). The footer sits outside the card.
- **Direction and language:** `<html lang="${msg('ms.lang')}" dir="${msg('ms.dir')}">` and `dir` on the main table, the same trick as §1.4. This removes any dependency on a `locale` variable in the e-mail model. AR font stack: `'Noto Sans Arabic', Tahoma, Arial, sans-serif`. AR alignment `right` (inline CSS cannot use logical values reliably in mail clients, so `text-align` is set explicitly per `ms.dir`: `${(msg('ms.dir') == 'rtl')?then('right','left')}`).
- **Greeting:** `user.firstName?has_content` → `msg('ms.email.hello', user.firstName)`, else `msg('ms.email.helloNoName')`.
- **Reset (`password-reset.ftl`):** subject key `passwordResetSubject` (overridden). Variables `link`, `linkExpiration` (minutes).
- **Activation (`executeActions.ftl`):** subject key `executeActionsSubject`. The body picks `ms.email.setup.body.both` when `requiredActions?seq_contains('UPDATE_PROFILE')`, else `ms.email.setup.body.passwordOnly`.
- **Validity text:** computed by our own FTL macro from `linkExpiration`: under 60 → `ms.expiry.minutes` (`{0} minutes` / `{0} دقيقة`), else `ms.expiry.hours` (`{0,choice,1#1 heure|1<{0} heures}` / `{0} ساعة`). This gives "30 minutes" and "24 heures" as the design says. Keycloak's `linkExpirationFormatter` would print "1 jour" for 1440 min. The value still comes from the token lifespan (AC-32).
- **Text part:** the same content and order, the link on its own line, no HTML.
- **E-mail language** is whatever Keycloak resolves for the user, normally the stored `locale` (AC-33). §4 explains how the stored `locale` stays current.

### §3 Deployment (dev) and realm
#### §3.1 docker-compose (diff to apply in CP1)
```diff
     volumes:
       - ./docker/keycloak:/opt/keycloak/data/import:ro
+      # F-007: MySchool login + e-mail theme (plain FreeMarker, edits visible on reload in start-dev)
+      - ./docker/keycloak/themes/myschool:/opt/keycloak/themes/myschool:ro
```
- `start-dev` already turns off theme and template caching, so no extra option is needed (avoid `--spi-theme-*` flags, whose syntax changed in 26.x).
- The import mount now also contains `themes/`. `--import-realm` only imports the realm/user JSON files. The first container start confirms this ignores the sub-folder [VERIFY, low].
- Applying the change locally needs: the container recreated (new mount) **and** the realm re-imported (`loginTheme`, user profile). The realm lives in the shared `postgres-data` volume, so re-importing means `docker compose down -v`. That also wipes the local app DB; Flyway and the local seed rebuild it. Agents never do this (CLAUDE.md), so it is Gate 2 question G5.

#### §3.2 Realm (`myschool-realm.json`), changes to make in CP1
| Setting | From | To |
|---|---|---|
| `loginTheme` | `keycloak.v2` | `myschool` |
| `emailTheme` | `keycloak` | `myschool` |
| user profile `username` | view/edit `admin,user` | view `admin`, edit `admin` (hidden from users; `editUsernameAllowed:false` already blocks edits) [VERIFY that Keycloak accepts root-attribute permissions; fallback: unchanged, the template does not render it anyway] |
| user profile `email` | edit `admin,user` | view `admin,user`, edit `admin` (AC-21) |
| user profile `firstName`/`lastName` | `length {max:255}` | `length {min:1, max:255}`, keep `person-name-prohibited-characters`, `required.roles:["user"]` |
| `accountTheme` | — | unchanged (out of scope) |
| protocol mappers | — | **none added.** The built-in `profile` client scope (a default scope of `myschool-web`) already has the `locale` user-attribute mapper (ID token, access token, userinfo). `UserProvisioner` already reads the `locale` access-token claim. `KeycloakRealmIT` will assert the ID-token claim (§5 item 8). |

Fixed values the theme relies on (unchanged and asserted by the IT): `internationalizationEnabled:true`, `supportedLocales:[fr,ar]`, `defaultLocale:fr`, `rememberMe:false`, `registrationAllowed:false`, `resetPasswordAllowed:true`, policy and lifespans.

Keycloak's default required action `update_user_locale` must stay enabled, because it persists a language switch made on the login page (§4). The realm JSON does not list required actions, so the defaults apply.

#### §3.3 Production (note only, for the deployment feature)
- Bake the theme into a derived image: `FROM quay.io/keycloak/keycloak:26.8.2`, `COPY themes/myschool /opt/keycloak/themes/myschool`, `RUN kc.sh build`, `start --optimized`. Theme caching stays on (the default in `start`).
- Version the theme with the realm. A theme change ships as a new image, with no realm re-import: the theme name does not change.
- A JAR in `providers/` is the alternative if we ever ship several themes.

### §4 BFF language carry-over (AC-34…36)
**Facts this design relies on:**
- **a.** Switching language on a Keycloak page (`kc_locale`) stores it as the auth note `locale_user_requested`. The `update_user_locale` required action then writes the user's `locale` attribute when sign-in completes. `ui_locales` does **not** update the stored locale (keycloak#41959 is the open request to change that).
- **b.** The `profile` scope `locale` mapper puts that attribute in the tokens issued by the same code exchange.

**The problem with "claim ≠ app locale ⇒ switched".** A user whose stored Keycloak `locale` is stale gets wrongly switched. Example: invited in `ar`, then switches the app to `fr` (`PUT /me/preferred-locale` only updates our DB), then logs in from `/fr`. That breaks AC-34's "if I did not switch, behaviour is unchanged".

**Fix:**
1. `/auth/login` sends **`kc_locale=<locale>` together with `ui_locales=<locale>`** whenever it knows the locale (`startLogin`, `oidc.ts`). The page then always opens in the app's language: `kc_locale` takes precedence over the `KEYCLOAK_LOCALE` cookie. When sign-in completes, Keycloak's stored `locale` equals the language of the page **at submit time**. That is the app locale, unless the user switched on the page.
2. `completeLogin` also returns the **validated ID-token** `locale` claim (`tokens.claims().locale`; openid-client has already checked signature, nonce and issuer). It is not stored in the session cookie.

[VERIFY, new, spike CP0] whether `kc_locale` on the **authorization endpoint** is treated as a user request, i.e. persisted on sign-in. If not, Gate 2 G3 picks the fallback.

**`/auth/callback` logic (replaces lines 65–77):**
```
claim    = isLocale(idTokenLocale) ? idTokenLocale : null                  // AC-36: unsupported/missing → null
shown    = transaction.locale ?? me.user.preferredLocale                   // language the page was asked in
switched = claim !== null && claim !== shown
locale   = switched ? claim : (isLocale(cookieLocale) ? cookieLocale : me.user.preferredLocale)   // today's rule otherwise
console  = me.user.platformAdmin && me.organizations.length === 0
home     = console ? PLATFORM_CONSOLE_PATH : `/${locale}`
target   = transaction.returnTo
             ? (switched && !isPlatformPath(transaction.returnTo)
                  ? withLocale(transaction.returnTo, claim)                // AC-34
                  : transaction.returnTo)                                  // AC-35: console stays /fr
             : home
cookie   : set NEXT_LOCALE=locale when switched && !isPlatformTarget(target), or when no cookie (today)
persist  : when switched → best effort PUT /api/v1/me/preferred-locale {locale: claim} (G4), errors ignored
```
- `withLocale(path, locale)` is a new pure function in `lib/auth/return-to.ts`:
  - it takes a value already accepted by `safeReturnTo`
  - it replaces only a leading `/(fr|ar)` segment that is followed by `/`, `?`, `#` or the end (`/fr/students?x=1#a` → `/ar/students?x=1#a`, `/fr` → `/ar`)
  - a path without a locale segment is returned as it is
  - the result goes **through `safeReturnTo` again**, and the unchanged `returnTo` is used if that returns `null`

  The redirect stays `new URL(target, env.appUrl)` with a relative target. The claim can only be `fr` or `ar` (allow-list), so no new redirect source exists (ADR-0008 §4, AC-36).
- `isPlatformPath`: `^/[a-z]{2}/platform(/|$)`. `proxy.ts` already pins `/ar/platform…` to `/fr/platform…` (defence in depth), so a mistake cannot produce an error page (AC-35).
- No change to `proxy.ts` or `/auth/logout`. No change to `openapi.yaml`: `PUT /me/preferred-locale` already exists (F-002 Decision 2).

**Unit tests** (Vitest, existing `route.test.ts` / `return-to.test.ts` / `login/route.test.ts`):
- `withLocale`: `/fr/students?x=1#h` → `/ar/…`; `/fr` → `/ar`; `/fresh` is unchanged; `/` is unchanged; an encoded or odd input still passes `safeReturnTo`
- callback:
  - switched with `returnTo` → swapped path plus `NEXT_LOCALE=ar` plus one PUT call
  - switched, no `returnTo` → `/ar`
  - not switched → unchanged target and cookie behaviour (the current tests stay green)
  - claim missing or `en` → today's rule and no PUT
  - platform admin without organization, claim `ar` → console path, cookie untouched
  - `returnTo=/fr/platform/organizations`, claim `ar` → unchanged
  - a failing PUT does not affect the redirect
- login route: the authorize URL has both `ui_locales` and `kc_locale` when a locale is known, and neither otherwise

### §5 Verification plan for every [VERIFY]
CP0 is a **spike IT** (backend-dev): `KeycloakBehaviourIT` on Testcontainers Keycloak 26.8.2 + Mailpit (the `KeycloakInvitationIT` set-up, with the theme mounted). Its findings are written into this spec as "§5 Findings", and the templates and messages then follow them. Each check becomes a permanent assertion, either in `KeycloakThemeIT` (CI, `mvn verify`) or in full-stack Playwright (local, :3001/:8081).

| # | Item | How it is proven | Where it stays tested | Fallback if the answer is "no" |
|---|---|---|---|---|
| 1 | Lockout message key | Rapid wrong passwords on a fresh user (Keycloak's quick-login check locks after 2 failures within 1 s, 60 s minimum wait). Then submit the **correct** password and record the key and HTML. | `KeycloakThemeIT`: the locked page's visible text equals the unknown-e-mail page (AC-10) | none needed: every candidate key has the AC-9 text (§1.5) |
| 2 | Disabled account: when the message shows | Admin disables a fresh user; submit the wrong password, then the right one | `KeycloakThemeIT` (AC-11) | if it shows with a wrong password, `accountDisabledMessage` gets the AC-9 text |
| 3 | Activation intro page | Execute-actions link → expect an `info` page with `requiredActions` and a proceed link (the existing IT already follows one) | `KeycloakThemeIT` (AC-18, both and single action) | AC-18 fallback: the first action opens directly |
| 4 | Template names, message keys | Assert `login-update-profile.ftl` renders our `#firstName` page (no `update-user-profile`); log the actual message keys of each error (debug theme copy that prints the key is **not** needed: compare summaries with the `base` English texts) | `KeycloakThemeIT` | rename the template or key |
| 5a | E-mail language for a reset from a page in the other language | `teacher.a` (stored `ar`) requests a reset from an `fr` page (and the reverse) → read the Mailpit subject | `KeycloakThemeIT` + full-stack `login-language.spec` asserts the found behaviour (AC-33) | either result is accepted, the assertion just records it |
| 5b | Login-page switch updates the stored `locale` | Log in with `ui_locales=fr`, follow the `ar` switch link, submit → admin API `attributes.locale` and ID-token `locale` | `KeycloakRealmIT` | if not, AC-34 has no signal: G3 fallback |
| 5c | **New:** `kc_locale` on the authorize request is persisted | Authorize with `kc_locale=fr` for `teacher.a` (stored `ar`), no switch → the stored `locale` and claim become `fr` | `KeycloakRealmIT` | G3 fallback (backend sync or "claim wins") |
| 6a | `locale.rtl` | Not needed (`ms.dir`, §1.4) | `KeycloakThemeIT` asserts `lang`/`dir` in fr/ar | — |
| 6b | `auth.attemptedUsername` prefill | Failed login with `x@y`, then the forgot link → input value | `KeycloakThemeIT` (AC-15) | empty field |
| 7 | Error reference id | Inspect the `error.ftl` model (no id expected) | — | line dropped (decided) |
| 8 | `locale` claim present | `login(teacher.a)` → ID token and access token `locale=ar` | `KeycloakRealmIT` | add an `oidc-usermodel-attribute-mapper` `locale` to `myschool-web` |
| 9 | **New:** password policy in the template model (§1.6) | Render the password page, look for the policy numbers | drift guard in `KeycloakThemeIT` | `theme.properties` numbers plus drift guard |
| 10 | **New:** Keycloak's login form with an empty field: `missingUsernameMessage` per field, or `invalidUserMessage` (AC-12) | POST an empty username, then an empty password | `KeycloakThemeIT` | AC-9 alert instead of the summary (spec issue S3) |
| 11 | **New:** reset link in a browser with no session; logout fallback | Complete reset in a fresh client: does an info page show, or a redirect to `redirect_uri`? Logout with `client_id` + `post_logout_redirect_uri`, no hint: confirm page, then redirect or info? | full-stack `login-pages.spec` | redirect accepted (spec issue S4) |
| 12 | **New:** tampered `email` on profile submit | POST another `email` value | `KeycloakThemeIT` (AC-21): admin API e-mail unchanged, whether Keycloak ignores the value or returns an error | — |
| 13 | **New:** user-profile root permissions for `username` | Realm import succeeds; the profile page has no username | `KeycloakRealmIT` | keep the old permissions (the template hides it anyway) |
| 14 | Arabic copy review (3 keys) | Native speaker, before release | manual scenarios | does not block the build |

#### CP0 results (2026-12-19, Keycloak 26.8.2, backend-dev)
Proven by `KeycloakBehaviourIT` (base pages inside a test-only layout that dumps the page model; candidate keys rendered as their own name, because Keycloak 26 gives several keys the same text) and `KeycloakRealmIT` (items 5b, 5c, 8, 13). Each result is asserted, so a Keycloak upgrade that changes it fails the build.

| # | Result | Outcome |
|---|---|---|
| 1 | Two fast failures lock the account (`disabled: true`, quick-login check). While locked, the **right and the wrong** password both give `accountTemporarilyDisabledMessage`, reported on field `username`. A plain wrong password gives `invalidUserMessage` on field `password`; an unknown e-mail gives `invalidUserMessage` on field `username`. | proven. The §1.5 mapping holds. The template must not show field-level differences (field name differs between the cases): one alert, both fields marked the same way. |
| 2 | Disabled account: wrong password → `invalidUserMessage`; right password → `accountDisabledMessage` (field `global`). | proven, AC-11 main case. `accountDisabledMessage` keeps its own copy (no AC-9 text). |
| 3 | The execute-actions link opens `info.ftl` with `requiredActions` (`UPDATE_PROFILE,UPDATE_PASSWORD`, or `UPDATE_PASSWORD` only), `actionUri`, message `confirmExecutionOfActions` (type success). | proven, AC-18 main case (intro page exists). |
| 4 | UPDATE_PROFILE renders `login-update-profile.ftl` (`update-user-profile.ftl` does not exist in 26.8). Profile errors use the **generic** user-profile keys: empty → `error-user-attribute-required` (same key for first and last name), 256 characters → `error-invalid-length`, forbidden characters → `error-person-name-invalid-character`; `missingFirstNameMessage`/`missingLastNameMessage` are **not** used. The page opens with `updateProfileMessage` (warning); the password page with `resetPasswordMessage` (warning). Password page: empty → `missingPasswordMessage` on field `password`; mismatch → `notMatchPasswordMessage` on `password-confirm`; policy errors (`invalidPasswordMinLengthMessage`, `invalidPasswordNotUsernameMessage` for the e-mail, since username = e-mail) are **global** messages, not field errors on `password-new`. After the invitation's password step: `info.ftl`, `accountUpdatedMessage` (success), `messageHeader=accountUpdatedTitle`, `pageRedirectUri` = the accept URL. | proven; templates/keys adjust: per-field copy for "required" is chosen by field name; policy errors are read from `message.summary` (not `messagesPerField.get('password')`, §1.5) and placed on `#password-new`. |
| 5a | Reset e-mail language: a language chosen **on the page** (the `kc_locale` link) wins; otherwise the user's stored `locale`. `ui_locales` and `kc_locale` on the authorization request do not count. A reset request never changes the stored `locale`. | proven (AC-33: page choice, else stored locale). |
| 5b | Switching language with the login page's link is stored as the user's `locale` on sign-in, and the ID token of that sign-in carries it. | proven. |
| 5c | `kc_locale` on the **authorization request** is **not** persisted: stored `locale` and claim stay unchanged. Also, `ui_locales` alone already wins over the language cookie of an earlier switch, so `kc_locale` adds nothing for rendering either. | **not proven → G3 fallback implemented:** `PUT /me/preferred-locale` also writes the Keycloak `locale` (`KeycloakUserAdminClient.setLocale`, best effort: app preference saved first, a Keycloak failure is logged and the call still answers 204; no contract change). CP4 may drop `kc_locale` from `/auth/login` (harmless if kept). |
| 6a | `locale.rtl` exists (`true` for `ar`). | not needed (`ms.dir`, §1.4). |
| 6b | `auth.attemptedUsername` holds the e-mail typed on the failed login; base prefills the forgot form with it. | proven (AC-15 main case). |
| 7 | Invalid action token: `error.ftl`, HTTP 400, `invalidCodeMessage`; the model has `statusCode` but no `traceId`. | proven; "Référence" line dropped (decided). |
| 8 | ID and access tokens carry the stored `locale` (built-in `profile` scope mapper); `ui_locales` alone does not change it. | proven, no mapper added. |
| 9 | The model carries `passwordPolicies` (`PasswordPoliciesBean`): `length=10`, `maxLength=128`, `passwordHistory=3`, `notUsername`, `notEmail` (on every login page). | proven → rules list reads `passwordPolicies.*`; no `msPassword*` in `theme.properties`, no drift guard needed. |
| 10 | Empty username or empty password → `invalidUserMessage` (field `username` resp. `password`); no `missing*` key. | not proven → spec S3 fallback: AC-9 alert instead of the summary. |
| 12 | A tampered `email` is rejected with `error-user-attribute-read-only` on field `email`; the stored e-mail is unchanged. | proven (AC-21). |
| 13 | The realm imports with `username` view/edit `admin` only; the profile page has no username field (base renders the view-only e-mail `disabled`). | proven, new permissions kept. |
| 3.1 | A `themes/` sub-folder in the import directory is ignored by `--import-realm` (realm and users imported). | proven. |
| 17 | Forgot password, known and unknown e-mail: same login page with `emailSentMessage` (success). | proven (AC-17 page). |

### §6 Tests
#### §6.1 `KeycloakThemeIT` (backend, Testcontainers, CI)
- **Shared container factory** `MySchoolKeycloak` in the test package `com.myschool.identity.internal.keycloak`:
  - one place for the image, env, realm files and `withCopyToContainer(MountableFile.forClasspathResource("keycloak/themes/myschool"), "/opt/keycloak/themes/myschool")`
  - the theme is already on the test classpath: `pom.xml` copies `../docker/keycloak` unfiltered, so FTL `${…}` stays intact
  - **every** existing Keycloak IT (`KeycloakRealmIT`, `KeycloakInvitationIT`, `LocalSeedIT` and any other `KeycloakContainer` user) switches to it. Otherwise `loginTheme: myschool` is missing, Keycloak silently falls back to its built-in theme, and those ITs stop testing what users see.
- **Rendering checks**, with plain HTTP like the existing ITs, for `ui_locales=fr` and `ar` (plus `kc_locale`):
  - pages: login, forgot, profile, password, info (intro, account ready), error (an invalid action token → link-expired variant), page expired (an old `execution` resubmitted)
  - assertions per page:
    - `<html lang dir>`; exactly one `<h1>` inside `<main>`
    - the §1.4 ids; no element with `name="rememberMe"`, no `registration` link
    - **no absolute URL other than the Keycloak origin** in `src`/`href`/`url(` (regex over HTML and `myschool.css`)
    - no `${`, `msg(` or untranslated key pattern (`[a-z]+[A-Z][a-zA-Z]+Message`) in visible text
    - the Arabic page contains Arabic script and the French page contains none, except the panel welcome line
- **Behaviour:**
  - unknown e-mail vs wrong password vs locked vs (by finding) disabled: `visibleText` equal (reuse the `KeycloakInvitationIT` normaliser, which strips per-session URLs)
  - forgot known vs unknown: equal, mail only for the known address
  - empty-field responses
  - tampered e-mail
  - one smoke render of `select-authenticator`/`login-otp` is **not** feasible without enabling those flows; AC-6 is covered by a template-level check that `registrationLayout` keeps the `base` signature (render `login-config-totp` by setting a `CONFIGURE_TOTP` required action on a test user)
- **E-mails from Mailpit:**
  - an HTML part and a text part
  - no `<img`, no `http` other than the action link, no `<link`/`@import`
  - AR: `dir="rtl"` on `<html>` and the main table, Arabic subject; FR: French subject
  - the greeting with and without a first name
  - the activation e-mail body varies with `requiredActions` (both / password only)
  - validity strings "30 minutes" and "24 heures" (and AR)
- **Guards:**
  - realm `passwordPolicy` numbers equal the `theme.properties` `msPassword*` values (if the §1.6 fallback is used)
  - `myschool.css` contains no physical properties (`margin-left|right`, `padding-left|right`, `left:`, `right:`, `text-align: left|right`)
- `KeycloakRealmIT` updates:
  - `emailTheme`/`loginTheme` = `myschool` (line 227 currently asserts `keycloak`)
  - user-profile permissions (email edit = admin only, username not user-visible, names `min 1`)
  - the ID-token `locale` claim
  - items 5b and 5c

#### §6.2 Full-stack Playwright (local, agents on :3001 / :8081, `FULLSTACK_APP_URL=http://localhost:3001`)
New specs in `frontend/e2e/fullstack/`:
- `login-pages.spec.ts`:
  - AC-7 attributes and focus
  - AC-8 single request on double click (count POSTs to `login-actions/authenticate`)
  - AC-9/AC-10 neutral alert, focus on `#ms-alert`, password cleared
  - AC-13 timeout: use an expired `execution` via a stale tab rather than waiting `loginTimeout`
  - AC-15–17 reset with Mailpit
  - AC-18–27 activation (via `inviteOwner`) and reset, including every policy error in AC-24 and the red length rule
  - AC-28–31 info, expired and error pages (expired link = reuse a used action link; another session = open an activation link while logged in as `owner.a`, assert no `owner.a` text)
  - AC-31 fallback logout via `/protocol/openid-connect/logout?client_id=myschool-web&post_logout_redirect_uri=…`
  - **AC-5 network:** `page.on('request')` collects every request URL on Keycloak pages and asserts each host is `localhost:8180`
  - **AC-40:** one context with `javaScriptEnabled: false` runs sign in, reset request, activation and password
- `login-language.spec.ts`:
  - AC-34: `/fr/…` → switch to `ar` on Keycloak → land on `/ar/…` (query kept), `NEXT_LOCALE=ar`
  - AC-35: admin → console in `fr`
  - AC-36 (unit-level mostly), plus "not switched → unchanged" for `teacher.a` (stored `ar`) from `/fr`. This proves 5c.
  - AC-33 found behaviour
  - restores dev users' locale afterwards (switch back), like `fullstack.spec.ts` does
- `login-layout.spec.ts` (desktop 1280 and 390 × 844, FR/AR):
  - AC-1/2/3 geometry: the form is at the inline start (compare `boundingBox().x` with the panel in fr vs ar); band height 112 px under 900 px
  - `scrollWidth <= clientWidth` at 390 and 320
  - computed input `font-size` 16 px; hit areas ≥ 44 px
  - AC-37 focus outline after `Tab`: computed `outline` 2 px solid `rgb(70, 95, 255)`
  - AC-39 tab order
- `login-a11y.spec.ts` (AC-41):
  - pages: login, forgot, password with an error, error page
  - FR/AR × desktop/390, so 16 scans with `@axe-core/playwright` (**new dev dependency, Gate 2 G2**) at tags `wcag2a`, `wcag2aa`, `wcag21aa`
  - fail on `serious`/`critical`
  - the one accepted exception is `color-contrast`/non-text-contrast on input borders (`gray-300`, Gate 1b Q13), excluded by selector with a comment pointing to Q13 (axe does not check 1.4.11 borders, so the exclusion may be empty; document it either way)

**Non-regression (AC-42):** `fullstack.spec`, `invitation.spec`, `password-reset.spec` and `setup.spec` must pass unchanged in logic. Test hygiene is needed so they can run on :3001 at all:
- `helpers.ts` hardcodes `http://localhost:3000` in `INVITATION_LINK`, the `completeKeycloakActions` exit check and the `a[href*="localhost:3000"]` back link
- `password-reset.spec.ts` sets the `NEXT_LOCALE` cookie for `http://localhost:3000`

Derive all of these from `FULLSTACK_APP_URL`. The backend on :8081 needs `APP_URL=http://localhost:3001` so that invitation links point to agent Next. `fullstack.spec`'s soft `lang`/`dir` checks on the AR login become hard assertions.

#### §6.3 Frontend unit tests
§4 BFF tests, plus `keycloak-theme-sync.test.ts` (§1.7). `scripts/verify-frontend.sh` picks both up.

### §7 Who builds what (checkpoints)
The theme is neither a backend nor an app module. The split follows skills: HTML/CSS/a11y/i18n go to **frontend-dev**; Java Testcontainers, realm JSON and compose go to **backend-dev**.

| CP | Agent | Content | Done when |
|---|---|---|---|
| CP0 | backend-dev | `KeycloakBehaviourIT` spike (§5 items 1, 2, 3, 4, 5a–c, 6b, 8, 9, 10, 12, 13) on the default theme + realm-profile changes in a test copy; findings written into this spec ("§5 Findings") | findings committed; G3 fallback triggered or not |
| CP1 | backend-dev | realm JSON (§3.2), compose mount (§3.1), **skeleton** theme (`login/theme.properties`, `email/theme.properties` with `parent=base`) so the realm imports, `MySchoolKeycloak` factory, all Keycloak ITs migrated, `KeycloakRealmIT` updates | `scripts/verify-backend.sh` green |
| CP2 | frontend-dev | login theme: `template.ftl`, `ms-components.ftl`, the 8 pages, messages FR/AR (design §4 copy plus the Keycloak key overrides of §1.5), CSS, JS, fonts + OFL, `keycloak-theme-sync.test.ts` | renders in a Testcontainers or dev Keycloak in FR/AR; prototype parity reviewed by hand |
| CP3 | frontend-dev | e-mail theme (§2) | Mailpit shows FR/AR for reset and activation |
| CP4 | frontend-dev | BFF (§4): `oidc.ts` (`kc_locale`, the claim returned), `return-to.ts` (`withLocale`), `auth/callback/route.ts`, unit tests | `verify-frontend.sh --no-e2e` green |
| CP5 | backend-dev | `KeycloakThemeIT` (§6.1) against the real theme | `verify-backend.sh` green |
| CP6 | frontend-dev | full-stack specs (§6.2), `helpers.ts` port hygiene, `@axe-core/playwright` if G2 is approved, `docs/testing/manual-test-scenarios.md` F-007 section | all full-stack specs pass on :3001/:8081 after the user re-imports the realm (G5) |
| — | reviewer | the design-parity checklist (README §3/§4/§6), AC-1…42, ADR | — |

`docs/architecture/`: if a deployment/container diagram lists the Keycloak volumes, add the theme mount there (CP1).

### §8 Risks
| # | Risk | Mitigation |
|---|---|---|
| R1 | Keycloak upgrades change template model names (`messagesPerField`, `url.*`, `auth.attemptedUsername`, `requiredActions`) | `parent=base` (a stable contract); `KeycloakThemeIT` runs on the pinned image and fails on upgrade before users see it |
| R2 | Matching variants by message text (`message.summary == msg(key)`) breaks if two keys share a text by accident | only intended keys share a text (the AC-9 group, which is deliberate); the IT covers each variant |
| R3 | **Timing enumeration on "forgot password":** Keycloak sends the reset e-mail synchronously only for existing accounts, so a known address answers measurably slower. The spec's business rule ("response timing must not differ") cannot be met by a theme. | Accept it as a known Keycloak limitation for R0 (spec issue S5). Revisit with an async e-mail sender SPI or rate limiting at the reverse proxy (deployment feature). |
| R4 | Quick-login brute-force check (2 failures within 1 s → 60 s lock) makes wrong-password e2e tests flaky | each spec uses its own fresh user; wait ≥ 1 s between deliberate failures except in the lockout test |
| R5 | Theme missing from some IT → silent fallback to the built-in theme | single `MySchoolKeycloak` factory; `KeycloakRealmIT` asserts the login page contains `ms-` markup |
| R6 | "Activez votre compte" copy on any execute-actions e-mail and page | today only invitations use execute-actions; F-107 reuses the same meaning; revisit if admins ever force other actions |
| R7 | Token drift between `globals.css` and the theme | sync test (§1.7) on brand tokens and fonts; grays fixed by design |
| R8 | `kc_locale` on authorize is not honoured (§5 item 5c) | G3 fallback |
| R9 | Local realm re-import wipes local app data (shared volume) | G5; release note "docker compose down -v" (already in the spec) |

### §9 Spec issues found in design (for the product owner)
- **S1 (AC-5, Data):** the fonts live in `frontend/src/app/fonts/` (with `OFL-*.txt`), not `frontend/src/fonts/`.
- **S2 (AC-9):** "the HTML of the two responses differs only in the echoed e-mail value". The form action also carries per-session parameters (`session_code`, `execution`, `tab_id`, `client_data`). Proposed wording: "…differs only in the echoed e-mail value and per-session URL parameters".
- **S3 (AC-12):** Keycloak's username/password form may report an empty field as the generic invalid-credentials error (no field-specific key). Proposed fallback: "If Keycloak reports an empty field as invalid credentials, the AC-9 alert shows instead of the summary." HTML `required` catches the case first anyway.
- **S4 (AC-26, AC-31 second half):** Keycloak may never show these info pages. After a reset in a browser without a session, it may sign the user in and redirect to the app callback; the BFF then restarts login, which is satisfied by SSO. After the confirm page with `post_logout_redirect_uri`, it redirects to the app. Proposed fallback: "If Keycloak redirects instead of showing the page, the redirect is accepted. The template still exists for the case it shows."
- **S5 (Business rules, "Never reveal account existence"):** "response timing must not differ" cannot be guaranteed by a theme, because Keycloak sends the reset e-mail synchronously and only for existing accounts (§8 R3). Proposed: keep the rule for content, and record timing as a known limitation for R0, to revisit at deployment.
- **S6 (Data):** "a protocol mapper exposing `locale` if not already present". It is already present (built-in `profile` scope). No mapper is added unless §5 item 8 fails.
- **S7 (Modules):** "No backend module" still holds for production code. Backend **test** code changes (`MySchoolKeycloak`, `KeycloakThemeIT`, `KeycloakRealmIT`), and the G3 fallback, if triggered, adds a small `identity` change.

## Gate 2 questions

- **G1: ADR-0015 "MySchool Keycloak theme in the repository".** Recommendation: **yes, a short ADR.** Plain FreeMarker is what the spec expected, but three choices are new and will outlive F-007: a third UI codebase with its own conventions and owner, `parent=base`, and tokens duplicated with a sync test. Draft decision summary:
  - the login and e-mail theme `myschool` lives in `docker/keycloak/themes/myschool`; it is plain FreeMarker, `parent=base`, `import=common/keycloak`, no build step and no new dependency (Keycloakify rejected: it needs JS on every page, which breaks the no-JS rule, plus a Maven step in the frontend)
  - tokens and fonts are copied from the app and guarded by a sync test; logical CSS only; direction from the message bundle (`ms.dir`)
  - the theme is mounted in dev and in every Testcontainers Keycloak, and baked into a derived image in production
  - templates keep Keycloak's form ids and the `base` layout macro; frontend-dev owns the templates, backend-dev owns the realm and the ITs
  - consequences: Keycloak upgrades need a theme IT run; variants are matched on message text

- **G2: `@axe-core/playwright` as a frontend dev dependency (AC-41).** Recommendation: **approve.** It is the standard way to run axe from Playwright and is dev-only (licence MPL-2.0, not shipped). The alternative is a manual axe DevTools pass recorded in `manual-test-scenarios.md`. That pass would not be repeatable, so AC-41 would be checked once only.

- **G3: Language carry-over signal (AC-34).** Recommendation: **send `kc_locale` together with `ui_locales` from `/auth/login`.** The Keycloak page then opens in the app's language even if an old `KEYCLOAK_LOCALE` cookie says otherwise, and Keycloak's stored `locale` (and so the e-mail language) follows the language of the last login page. Side effect: reset e-mails go out in the language the user last signed in with. This is consistent with AC-33.

  If the CP0 spike shows `kc_locale` on the authorization endpoint is **not** persisted, the fallback I recommend is: the backend's existing `PUT /me/preferred-locale` also writes the Keycloak `locale` attribute through `KeycloakUserAdminClient` (identity module, no contract change, about 20 lines plus an IT). App, Keycloak and e-mails then share one language. The other option is "claim wins": users whose Keycloak locale is stale land in that language after login, which breaks AC-34's "unchanged if I did not switch".

- **G4: Also save the switched language as the app preference** (`PUT /me/preferred-locale`, best effort, from `/auth/callback`). Recommendation: **yes.** Without it, the cookie says `ar` but `me.user.preferredLocale` stays `fr`, so another browser without the cookie would open in French. It needs no contract change.

- **G5: Applying the realm and compose change on your machine.** Recommendation: **you run `docker compose down -v && docker compose up -d` once, after CP1 is merged into the branch.** It is needed for the theme mount and the realm re-import. It also resets the local app database, which Flyway and the local seed rebuild. Until then, agents verify on Testcontainers only. The alternative, without data loss, is that an agent applies the four realm settings to your running Keycloak through the admin API and you recreate only the Keycloak container. That changes your environment and also needs your OK.

- **G6: Spec amendments S1–S7 (§9).** None changes the user-visible design. Recommendation: **accept all of them.** The product owner applies S1–S5 to the ACs and rules, and S6–S7 are clarifications.

### Gate 2 decisions (2026-12-19)
The user approved the design and all six recommendations:
1. ADR-0015 "MySchool Keycloak theme in the repository" written and accepted.
2. `@axe-core/playwright` approved as a frontend **dev** dependency (AC-41).
3. `/auth/login` sends `kc_locale` with `ui_locales`; fallback if CP0 shows it is not persisted: `PUT /me/preferred-locale` also writes the Keycloak `locale` (identity, no contract change).
4. A language switched on the login page is also saved as the app preference (best effort, from `/auth/callback`).
5. The user runs `docker compose down -v && docker compose up -d` once after CP1; agents use Testcontainers until then.
6. Spec amendments S1–S7 (§9) accepted: where an AC conflicts with §9, §9 wins; S5 is a known R0 limitation (reset timing).

### CP4 rule after CP0 (2026-12-19)
CP0 proved `kc_locale` on the authorization request is not saved (G3 fallback implemented: `PUT /me/preferred-locale` also writes the Keycloak `locale`). So Keycloak's stored locale equals the app preference unless the user switched on the login page. The callback therefore detects a switch as `switched = idToken.locale !== me.user.preferredLocale` (read **before** any update), not against the `returnTo` locale: opening `/ar/...` while the preference is `fr` is not a switch. On a switch: swap the `returnTo` locale segment (`withLocale` + `safeReturnTo`), set `NEXT_LOCALE`, best-effort `PUT /me/preferred-locale` (G4). `/auth/login` keeps sending `ui_locales` (needed for rendering); `kc_locale` is dropped.

**Review follow-ups (2026-12-19):**
- **Stores kept in sync (review MAJOR):** `PUT /me/preferred-locale` writes the Keycloak `locale` **first** and saves the app preference only if that succeeded; if Keycloak is unavailable it answers `503 identity.providerUnavailable` and nothing is saved (contract updated). So a failed Keycloak write can no longer make the next login revert the user's choice. The callback's own PUT stays best effort (Keycloak already holds the switched locale).
- **Accepted limitation:** with preference `fr`, opening `/ar/...` and then clicking "Français" on the login page is not detected (the claim equals the preference), so the user lands on `/ar/...`. Not detectable without `kc_locale` persistence (CP0 5c).
- **Accepted behaviour:** switching language on a reset or activation page saves the Keycloak `locale` immediately (Keycloak knows the user there); the next login then treats it as a switch and updates the app preference. This counts as "language chosen on a Keycloak page".
- **Persistent environments:** before F-007 reaches an environment with existing users, run a one-off backfill (app preference → Keycloak `locale`), because preferences changed before F-007 were never written to Keycloak. Local dev is re-imported (`down -v`), so it needs none.
