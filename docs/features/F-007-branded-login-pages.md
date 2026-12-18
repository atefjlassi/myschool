# F-007 — Branded login pages

- **Release:** R0 (platform polish)
- **Status:** spec — derived from the approved F-007 design (Gate 1b, 2026-12-19); awaiting user approval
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
- **AC-4** Given any page, when I use the language switch "Français | العربية" (each label in its own `lang`, the current one marked `aria-current="true"`), then the same page reloads in the other language. Typed values are kept only where Keycloak keeps them (e-mail). The form's state is not lost in any other way.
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
- **Lifespans unchanged:** reset link 30 min (`actionTokenGeneratedByUserLifespan` 1800 s), activation link 24 h (`lifespan=86400`), brute-force protection on with Keycloak's default thresholds. Pages say "quelques minutes" and never print a lockout duration.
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
- Theme files: `docker/keycloak/themes/myschool/` (login templates, `messages_fr/ar.properties`, CSS with TailAdmin tokens copied from `globals.css`, self-hosted fonts under the OFL licence, e-mail templates HTML + text).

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
