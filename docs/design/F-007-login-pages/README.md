# F-007 — Branded login pages (UX design)

- **Status:** design draft, 2026-12-19. No spec yet: the coordinator's brief is the scope. The spec will follow this design.
- **Prototype:** `docs/design/F-007-login-pages/prototype.html`. One self-contained file, no network. Toolbar: page, state, FR/AR, desktop/mobile, direction A/B.
- **Builds on:** ADR-0003 (Keycloak, FR/AR login theme), ADR-0004 (i18n/RTL), ADR-0008 (BFF, RP logout with `id_token_hint`), ADR-0011 (account setup by `execute-actions-email`), ADR-0012 (TailAdmin tokens), F-002 AC-13/AC-18, F-004 AC-14…16.

## 0. Constraints this design respects

- The pages are **Keycloak 26 login-theme pages**, rendered on the server. Each form posts to Keycloak. There is no client-side app state and no call to our API. Optional inline JS only adds small enhancements (show/hide password, disabled button while submitting, focus on the error summary), and every page works without JS.
- **No external resources.** Outfit, Inter and Noto Sans Arabic are copied as woff2 from `frontend/src/fonts/` into the theme. Note: the app's UI font is **Outfit**, with Inter as the fallback for missing glyphs (`frontend/src/app/[locale]/layout.tsx`), not Inter alone as the brief says. The theme should use the same stack.
- **No per-school branding.** The organization is unknown before login (one realm, one login page for everyone). See question Q14.
- **No enumeration.** Login, reset and lockout messages never confirm that an account exists.
- **No new business rules.** The password policy, lifespans and lockout come from `docker/keycloak/myschool-realm.json`:
  - `length(10) and maxLength(128) and notUsername and notEmail and passwordHistory(3)`
  - reset link: 1800 s = 30 min (`actionTokenGeneratedByUserLifespan`)
  - invitation account-setup link: 24 h (`lifespan=86400` in F-004 §6.4)
  - `bruteForceProtected: true` with Keycloak's default thresholds (we never print minutes, only "quelques minutes")
  - `rememberMe: false`, so the page has no "remember me" checkbox
  - `registrationAllowed: false`, so the page has no "create account" link

## 1. Flow

The same pages serve every role: owner, director, secretary, accountant, teacher, and later parent. Only the device differs. Office staff are mostly on desktop. Teachers, and later parents, are phone-first. No page changes with the role.

```mermaid
flowchart TD
  subgraph Login["Login (all roles)"]
    APP0["App: any protected page<br/>→ /auth/login?ui_locales=fr|ar"] --> L["Login page"]
    L -- "credentials OK" --> CB["Back to the app<br/>/auth/callback → returnTo"]
    L -- "wrong e-mail or password" --> LE["Login + neutral error"] --> L
    L -- "too many attempts (brute force)" --> LL["Login + lockout message<br/>(see Q3)"] --> L
    L -- "left open too long" --> LT["Login + 'attempt expired'"] --> L
    L -- "browser Back / stale form" --> PE["Page expired"]
    PE -- "Recommencer" --> L
    PE -- "Continuer" --> L
    L -- "cookies blocked" --> EC["Error: cookies"]
  end

  subgraph Reset["Forgot password"]
    L -- "Mot de passe oublié ?" --> F["Forgot password"]
    F -- "empty field" --> F
    F -- "any e-mail (known or not)" --> LS["Login + neutral 'check your e-mail'"]
    LS -. "only if the account exists" .-> M1[("E-mail: reset<br/>link 30 min")]
    M1 -- "link valid" --> P["Choose password"]
    M1 -- "expired / already used" --> EL["Error: link expired"]
    EL -- "Demander un nouveau lien" --> F
    P -- "policy / mismatch error" --> P
    P -- "OK, same browser" --> CB
    P -- "OK, other browser / no session" --> DR["Info: password changed"] --> L
  end

  subgraph Invite["Invitation account setup (new user, ADR-0011)"]
    INV["App: public invitation page<br/>'Je n'ai pas encore de compte'"] -. "backend → Keycloak" .-> M2[("E-mail: activate account<br/>link 24 h")]
    M2 -- "link valid" --> RA["Info: activate your account (steps)"]
    RA -- "Commencer" --> UP["Your information"]
    UP -- "missing / invalid name" --> UP
    UP -- "Continuer" --> P2["Choose password"]
    P2 -- "policy / mismatch error" --> P2
    P2 -- "OK" --> DS["Info: account ready"]
    DS -- "Continuer" --> ACC["App: /invitations/{token}/accept<br/>→ normal login → setup wizard"]
    M2 -- "expired / used" --> EL
    M2 -- "another account already signed in" --> EO["Error: another session is open"]
    EO -- "Se déconnecter" --> LO
  end

  subgraph Logout["Logout"]
    UM["App: user menu 'Se déconnecter'"] -- "id_token_hint present (normal)" --> HOME["App '/' → Login page"]
    UM -- "no id_token_hint (fallback)" --> LC["Logout confirmation"]
    LC -- "Se déconnecter" --> LO["Info: you are logged out"]
    LO -- "Se reconnecter" --> L
  end

  ANY["Any unexpected Keycloak error"] --> EG["Generic error"] -- "Retour à MySchool" --> APP0
```

Existing users who get an invitation only receive `UPDATE_PASSWORD` (F-004 §6.4). Their path is M2 → RA (one step listed) → P2 → DS.

## 2. Two visual directions

Both directions use the same templates, copy and form components. Only the outer layout differs (`template.ftl`). The user picks one (Q1).

| | **A: Centered card** | **B: Split with bilingual welcome panel** |
|---|---|---|
| Desktop | `gray-50` page with a soft `brand-100`/`brand-50` glow in the top-start corner. Top bar: wordmark at start, language switch at end. 440 px white card (`rounded-2xl`, `gray-200` border, `shadow-theme-sm`). Small footer. | Two halves, following the **TailAdmin sign-in layout** (existing pattern). The form column sits at the inline start, with no card, max 400 px, and the language switch at the top end. A `brand-950` panel sits at the inline end, with a faint grid pattern, a large monogram, "MySchool", the welcome line **in both languages at once** (FR `lang="fr"` and AR `lang="ar" dir="rtl"`) and a one-line tagline in the current language. |
| Mobile (< 640 px) | The card fills the width with 16 px margins and 24 px padding. The top bar stays. | The panel collapses into a 112 px `brand-950` band: wordmark and the bilingual welcome on one line. The form sits below. |
| RTL | Everything mirrors through logical properties. The glow moves to the top-right. | The form moves to the right and the panel to the left. Nothing is mirrored by hand. |
| Pros | Simplest to build and maintain. Calm. Reads well on phones. | Feels more "branded". The bilingual welcome shows from the first screen that Arabic is first-class. Matches TailAdmin's look. |
| Cons | Generic look. | Half the desktop screen is decorative. Info and error pages look empty next to the panel (we keep the panel there too, for consistency). |

**Wordmark placeholder (no logo yet):** a 40 px `brand-500` rounded square (`rounded-xl`) with a white "M", followed by "MySchool" in Outfit semibold, `gray-900`. In Arabic the name stays in Latin script, "MySchool" (Q2). The panel in B uses a 64 px version in white on `brand-950`.

## 3. Page inventory

All pages share these elements:
- wordmark (links to nothing: there is no public site)
- language switch "Français | العربية" (each label in its own language, `lang` set, current one `aria-current="true"`)
- `<main>` with one `<h1>`
- footer "© 2026 MySchool"

The document `<title>` is "<page> · MySchool". `<html lang dir>` follows the Keycloak locale.

### 3.1 Login (`login.ftl`)

- **Purpose:** sign in to MySchool.
- **Who:** every user. Platform admins also use it, in French (the console is French-only), but the page does not change.
- **Entry:** any protected app page → `/auth/login` → Keycloak with `ui_locales`. Also reached after logout, after the forgot-password submit (with an info banner), and from the "Recommencer" link on the page-expired screen.
- **Fields:** e-mail (`type="text"`, `inputmode="email"`, `autocomplete="username"`, `autocapitalize="none"`, `spellcheck="false"`, required, prefilled by Keycloak after an error). Password (`autocomplete="current-password"`, required, show/hide button, never prefilled).
- **Actions:** "Se connecter" (primary, full width, 44 px). "Mot de passe oublié ?" (link right under the password field, aligned to the inline end). Language switch.
- **Helper line** under the button: "Les comptes MySchool sont créés sur invitation." (Q8).
- **States:**

| State | What shows |
|---|---|
| default | Empty form. Focus on the e-mail field (`autofocus`), or on the password field when the e-mail is prefilled. |
| submitting | The button is disabled and shows "Connexion en cours…" with a spinner (JS). This prevents double submits. |
| missing field | Error summary at the top ("Veuillez corriger les points suivants :" with links to the fields). The field gets `aria-invalid` and its message below it. HTML `required` catches most cases first. |
| invalid credentials | Error alert above the form: "Adresse e-mail ou mot de passe incorrect." plus the lockout hint. The e-mail is kept, the password is cleared, focus goes to the alert. The same text shows for an unknown e-mail. |
| locked (brute force) | Recommended: **identical to invalid credentials** (the hint already explains the lockout). The option, if the user prefers: a warning alert with "Connexion momentanément bloquée…" (generic, never "votre compte"). Q3. |
| attempt expired | Info alert: "Votre tentative de connexion a expiré. Veuillez vous reconnecter." (Keycloak `loginTimeout`). Empty form. |
| reset e-mail sent | Success alert with a title, "Vérifiez votre boîte e-mail", and the neutral text (30-minute link, check spam). The same text shows for known and unknown addresses (F-004 AC-16). The form is still usable below. |
| account disabled | Error alert: "Ce compte est désactivé. Contactez l'administration de votre école." **[VERIFY]** that Keycloak shows `accountDisabledMessage` only after a correct password. Otherwise use the invalid-credentials text. |
| read-only | Not applicable. A suspended organization still logs in, and the app shows its banner. |

### 3.2 Forgot password (`login-reset-password.ftl`)

- **Purpose:** request a reset link.
- **Who:** every user.
- **Entry:** "Mot de passe oublié ?" on the login page. "Demander un nouveau lien" on the link-expired error.
- **Fields:** e-mail (same attributes as login, `autocomplete="username"`, required, prefilled with what was typed on the login page **[VERIFY]**: Keycloak keeps `auth.attemptedUsername`).
- **Actions:** "Envoyer le lien" (primary). "Retour à la connexion" (link with a back arrow that flips in RTL).
- **States:**

| State | What shows |
|---|---|
| default | Intro text and the field. |
| missing e-mail | Error summary plus the field error "Saisissez votre adresse e-mail." |
| submitted | Keycloak returns to **login** with the neutral success alert (3.1, "reset e-mail sent"). There is no separate page. |
| rate limited | Keycloak has no per-address throttle on this form **[VERIFY]**. We design no extra state. |

### 3.3 Activate your account: required actions intro (`info.ftl` with `requiredActions`)

- **Purpose:** the first page after clicking the activation e-mail link. It says what will happen.
- **Who:** a new invitee (two steps). An existing user invited again sees only the password step.
- **Entry:** the link in the "Activez votre compte MySchool" e-mail.
- **Content:** title, intro, a numbered list of the steps from Keycloak's `requiredActions` ("Vérifier votre nom", "Choisir votre mot de passe"), the hint "Ce lien est personnel. Ne le partagez pas.", and the primary button "Commencer".
- **States:**

| State | What shows |
|---|---|
| default (two steps) | Both steps listed. |
| one step | Only "Choisir votre mot de passe". |
| link expired or used | The link-expired error page (3.8). |
| another account signed in | The "another session is open" error page (3.8). |

**[VERIFY]** whether Keycloak 26 shows this intro or jumps straight to the first action.

### 3.4 Your information (`login-update-profile.ftl`; **[VERIFY]** vs `update-user-profile.ftl` in 26)

- **Purpose:** the new invitee confirms the name shown in MySchool.
- **Who:** a new invitee only (`UPDATE_PROFILE`).
- **Entry:** "Commencer" on 3.3.
- **Fields:**

| Field | Required | Format | Notes |
|---|---|---|---|
| E-mail | — | read-only text | Shown as a read-only input (`readonly`, `aria-readonly`, `gray-100` background) with help "L'adresse de votre invitation. Elle ne peut pas être modifiée ici." Configure the user profile so `email` is view-only for users and the `username` field is hidden (username = e-mail) **[VERIFY]**. |
| Prénom | yes | text, 1–255, `autocomplete="given-name"` | Any script (Latin or Arabic). No `dir` forced: `dir="auto"`. |
| Nom | yes | text, 1–255, `autocomplete="family-name"` | Same as Prénom. |

  Only first and last name, as the spec of F-004 implies. **No other personal fields.** Bilingual FR/AR names: Q11.
- **Actions:** "Continuer" (primary).
- **States:**

| State | What shows |
|---|---|
| default | Empty names (the Keycloak user is created without names, F-004 §6.4). |
| missing name | Error summary plus field errors. |
| invalid characters | Keycloak's person-name validator: "Ce champ contient des caractères non autorisés." **[VERIFY]** key. |
| too long | "Texte trop long (255 caractères au plus)." |

  There is no step indicator ("Étape 1 sur 2"): the template cannot reliably know it is inside an invitation flow **[VERIFY]**. The intro page 3.3 lists the steps instead.

### 3.5 Choose your password (`login-update-password.ftl`)

- **Purpose:** set a password. One neutral title, "Choisissez votre mot de passe", serves both the reset link and the invitation, so the template never needs to know which flow it is in.
- **Who:** anyone with a reset link, or an invitee.
- **Entry:** reset e-mail link, or "Continuer" on 3.4, or straight after 3.3 for existing users.
- **Fields:**

| Field | Required | Format | Notes |
|---|---|---|---|
| Hidden `username` | — | — | `autocomplete="username"`, value = the user's e-mail, visually hidden. Lets password managers store the right pair. |
| Nouveau mot de passe | yes | 10–128 characters, `autocomplete="new-password"`, show/hide | `aria-describedby` points to the rules list. |
| Confirmez le mot de passe | yes | must equal the new password, `autocomplete="new-password"`, show/hide | |
| Me déconnecter de mes autres appareils | — | checkbox, checked by default | Keycloak's `logout-sessions`. Shown in both flows (Q9). |

  The **rules list** is always visible under the first field, never hidden behind an error:
  - at least 10 characters
  - different from your e-mail address
  - different from your last 3 passwords

  JS may tick the length rule live (a check icon plus the text "fait", not colour alone). The server stays the judge.
- **Actions:** "Enregistrer le mot de passe" (primary).
- **States:**

| State | Message (field-level, plus an error summary at the top) |
|---|---|
| default | Rules list, empty fields. Focus on the new password. |
| missing | "Saisissez un mot de passe." |
| mismatch | "Les deux mots de passe ne sont pas identiques." It sits on the confirmation field. |
| too short | "Le mot de passe doit contenir au moins 10 caractères." The matching rule in the list turns red with a cross icon. |
| too long | "Le mot de passe ne doit pas dépasser 128 caractères." |
| equals e-mail / username | "Le mot de passe ne doit pas être votre adresse e-mail." Usernames are e-mails, so we show the e-mail wording for both `notEmail` and `notUsername`. |
| reused | "Vous avez déjà utilisé ce mot de passe récemment. Choisissez-en un autre." |
| success (same browser, reset) | Keycloak signs the user in and returns to the app. No page. |
| success (invitation, or reset with no session) | Info page 3.6. |

  Keycloak returns **one** policy error at a time. Both password fields come back empty after an error (Keycloak behaviour), so the rules list is what helps the user retry.

### 3.6 Info pages (`info.ftl`)

| Variant | Title | Body | Action |
|---|---|---|---|
| account ready (invitation) | "Votre compte est prêt" | "Votre mot de passe est enregistré. Continuez pour vous connecter et accepter votre invitation." | "Continuer" → `redirect_uri` (the app accept page, which starts a normal login, ADR-0011) |
| password changed (no session) | "Mot de passe modifié" | "Vous pouvez maintenant vous connecter avec votre nouveau mot de passe." | "Se connecter" → login |
| logged out (3.9) | see 3.9 | | |

Each variant has a large success icon (green circle with a check) and the same layout as the forms. Focus goes to the `<h1>`.

### 3.7 Page expired (`login-page-expired.ftl`)

- **When:** the user pressed Back after a step, or resubmitted an old form.
- **Content:** "Cette page a expiré", an explanation, the primary button "Recommencer la connexion" (`url.loginRestartFlowUrl`) and the secondary "Continuer là où j'en étais" (`url.loginAction`).

### 3.8 Error page (`error.ftl`)

One layout with an icon (red alert circle), title, body and actions. Variants by Keycloak message:

| Variant | Keycloak message key(s) | Title / actions |
|---|---|---|
| generic | anything else | "Une erreur est survenue"; "Retour à MySchool" (`client.baseUrl`, or the app URL when there is no client) |
| link expired or already used | `expiredActionTokenNoSessionMessage`, `expiredActionMessage`, `expiredCodeMessage`, `invalidCodeMessage` **[VERIFY]** | "Lien expiré ou déjà utilisé"; "Demander un nouveau lien" (→ forgot password); "Retour à la connexion". Body also tells invitees to reopen their invitation link. |
| cookies blocked | `cookieNotFoundMessage` | "Cookies désactivés"; "Recommencer la connexion" |
| another account signed in | `differentUserAuthenticated` | "Une autre session est ouverte"; "Se déconnecter" (Keycloak logout URL), "Retour à MySchool". **We drop the `{0}` username** Keycloak puts in this message (shared office PCs). |

We never show a stack trace or a technical code. Keycloak's own error id, if any, goes in a small gray "Référence : …" line **[VERIFY]**, for support only.

### 3.9 Logout (`logout-confirm.ftl` and the logged-out `info.ftl`)

- **Normal case:** none of these pages show. The BFF sends `id_token_hint` (F-002 §4, `frontend/src/lib/auth/oidc.ts`), so Keycloak logs out silently and redirects to the app `/`, which goes to login.
- **Fallback (no id token):**
  - **Confirm page:** "Se déconnecter ?", the body "Vous allez être déconnecté de MySchool sur ce navigateur.", the primary button "Se déconnecter" and the link "Retour à MySchool".
  - **Logged-out page:** "Vous êtes déconnecté", the shared-PC advice and "Se reconnecter".

### 3.10 Transactional e-mails (`email/html/*.ftl`, `email/text/*.ftl`), layout only

There are two e-mails. Each one is in **one language**: the user's Keycloak `locale` (Q7). The AR version sets `dir="rtl"` on the `<html>` and on the main table, and the Noto Sans Arabic stack falls back to Tahoma/Arial (mail clients do not load web fonts reliably). The layout is a single column, 600 px max, built with tables, with inline CSS and no images (the wordmark is HTML text, so nothing is blocked by default). A plain-text part is always included.

```
┌──────────────────────────────────────────────┐  page bg gray-50 (#f9fafb)
│  [M] MySchool                                 │  white card, 1px gray-200, radius 16
│ ─────────────────────────────────────────────│
│  Réinitialisez votre mot de passe             │  20/30 semibold gray-900
│                                               │
│  Bonjour Amel,                                │  14/22 gray-700 ("Bonjour," without name)
│  Quelqu'un a demandé à changer le mot de      │
│  passe de votre compte MySchool. Si c'est     │
│  vous, cliquez sur le bouton ci-dessous.      │
│                                               │
│  [ Choisir un nouveau mot de passe ]          │  brand-500 button, white, 44px, radius 10
│                                               │
│  Ce lien est valable 30 minutes et ne         │  gray-500
│  fonctionne qu'une fois.                      │
│  Vous n'avez rien demandé ? Ignorez cet       │
│  e-mail : votre mot de passe reste inchangé.  │
│ ─────────────────────────────────────────────│
│  Le bouton ne fonctionne pas ? Copiez ce lien │  12px gray-500, link in brand-600,
│  https://…/login-actions/action-token?key=…   │  word-break: break-all
└──────────────────────────────────────────────┘
   E-mail automatique envoyé par MySchool.         12px gray-500, outside the card
   Merci de ne pas y répondre.
```

- **Password reset** (`password-reset.ftl`): as drawn above.
- **Activate account** (`executeActions.ftl`):
  - subject "Activez votre compte MySchool"
  - body "Votre compte MySchool a été créé. Pour l'activer, vérifiez votre nom et choisissez votre mot de passe." The middle part follows the required actions: with only `UPDATE_PASSWORD` it reads "…choisissez votre mot de passe."
  - button "Activer mon compte"
  - validity "valable 24 heures… personnel : ne le transférez pas"
  - The validity comes from Keycloak's `linkExpiration` / `linkExpirationFormatter` **[VERIFY]**, not hardcoded.
- The AR version mirrors the layout: the text aligns right, and the button and the fallback link stay inside the same column.
- The prototype has an "E-mail (aperçu)" page showing both e-mails in FR/AR.

## 4. Copy table

The "Keycloak key" column names the `messages_fr/ar.properties` key to override, where one exists. Keys marked **[VERIFY]** need checking against Keycloak 26's `messages_en.properties`. `ms.*` keys are new (custom theme messages). AR placeholders `{0}` assume the realm values (10, 128).

| Key | FR | AR | Keycloak key |
|---|---|---|---|
| ms.brand | MySchool | MySchool | — |
| ms.language | Langue | اللغة | — |
| ms.lang.fr | Français | Français | `locale_fr` |
| ms.lang.ar | العربية | العربية | `locale_ar` |
| ms.footer | © 2026 MySchool | © 2026 MySchool | — |
| ms.errorSummary | Veuillez corriger les points suivants : | يرجى تصحيح ما يلي: | — |
| ms.pw.show | Afficher le mot de passe | إظهار كلمة المرور | `showPassword` [VERIFY] |
| ms.pw.hide | Masquer le mot de passe | إخفاء كلمة المرور | `hidePassword` [VERIFY] |
| ms.backToLogin | Retour à la connexion | العودة إلى تسجيل الدخول | `backToLogin` |
| ms.backToApp | Retour à MySchool | العودة إلى MySchool | `backToApplication` |
| ms.panel.welcomeFr | Bienvenue sur MySchool | — (always French, `lang="fr"`) | — |
| ms.panel.welcomeAr | — (always Arabic, `lang="ar"`) | مرحبًا بكم في MySchool | — |
| ms.panel.tagline | Élèves, classes, paiements et notes de votre école, au même endroit. | تلاميذ مدرستك وأقسامها ودفوعاتها وأعدادها، في مكان واحد. | — |
| login.docTitle | Connexion · MySchool | تسجيل الدخول · MySchool | `loginTitle` |
| login.title | Connexion | تسجيل الدخول | `loginAccountTitle` |
| login.subtitle | Connectez-vous pour accéder à l'espace de votre école. | سجّل الدخول للوصول إلى فضاء مدرستك. | — |
| login.email | Adresse e-mail | البريد الإلكتروني | `email` / `usernameOrEmail` |
| login.password | Mot de passe | كلمة المرور | `password` |
| login.forgot | Mot de passe oublié ? | نسيت كلمة المرور؟ | `doForgotPassword` |
| login.submit | Se connecter | تسجيل الدخول | `doLogIn` |
| login.submitting | Connexion en cours… | جارٍ تسجيل الدخول… | — |
| login.inviteOnly | Les comptes MySchool sont créés sur invitation. | تُنشأ حسابات MySchool عن طريق دعوة. | — |
| login.err.invalid | Adresse e-mail ou mot de passe incorrect. | البريد الإلكتروني أو كلمة المرور غير صحيحة. | `invalidUserMessage` |
| login.err.lockHint | Après plusieurs essais incorrects, la connexion est bloquée quelques minutes pour votre sécurité. | بعد عدّة محاولات خاطئة، يُوقَف تسجيل الدخول لبضع دقائق حفاظًا على أمانك. | — (appended to `invalidUserMessage`) |
| login.err.locked | Connexion momentanément bloquée après plusieurs essais. Patientez quelques minutes, puis réessayez ou choisissez « Mot de passe oublié ? ». | تسجيل الدخول متوقّف مؤقتًا بعد عدّة محاولات. انتظر بضع دقائق ثم أعد المحاولة أو اختر «نسيت كلمة المرور؟». | `accountTemporarilyDisabledMessage` [VERIFY] (only if Q3 = distinct) |
| login.err.timeout | Votre tentative de connexion a expiré. Veuillez vous reconnecter. | انتهت مهلة محاولة تسجيل الدخول. يرجى إعادة تسجيل الدخول. | `loginTimeout` |
| login.err.disabled | Ce compte est désactivé. Contactez l'administration de votre école. | هذا الحساب معطّل. اتصل بإدارة مدرستك. | `accountDisabledMessage` [VERIFY] |
| login.err.missingEmail | Saisissez votre adresse e-mail. | أدخل بريدك الإلكتروني. | `missingUsernameMessage` |
| login.err.missingPassword | Saisissez votre mot de passe. | أدخل كلمة المرور. | `missingPasswordMessage` |
| login.sent.title | Vérifiez votre boîte e-mail | تحقّق من بريدك الإلكتروني | — |
| login.sent.body | Si un compte MySchool correspond à cette adresse, vous allez recevoir un e-mail avec un lien pour choisir un nouveau mot de passe. Le lien est valable 30 minutes. Pensez à regarder dans les courriers indésirables. | إذا كان هناك حساب MySchool مرتبط بهذا العنوان، فستصلك رسالة فيها رابط لاختيار كلمة مرور جديدة. الرابط صالح لمدة 30 دقيقة. تحقّق أيضًا من مجلد الرسائل غير المرغوب فيها. | `emailSentMessage` |
| forgot.docTitle | Mot de passe oublié · MySchool | نسيت كلمة المرور · MySchool | — |
| forgot.title | Mot de passe oublié | نسيت كلمة المرور | `emailForgotTitle` |
| forgot.intro | Saisissez l'adresse e-mail de votre compte. Nous vous enverrons un lien pour choisir un nouveau mot de passe. | أدخل البريد الإلكتروني لحسابك. سنرسل إليك رابطًا لاختيار كلمة مرور جديدة. | `emailInstruction` |
| forgot.submit | Envoyer le lien | إرسال الرابط | `doSubmit` (page-specific override) |
| actions.title | Activez votre compte | فعّل حسابك | `requiredActions` [VERIFY] |
| actions.intro | Pour terminer la création de votre compte MySchool, suivez ces étapes : | لإتمام إنشاء حسابك على MySchool، اتّبع الخطوات التالية: | — |
| actions.step.profile | Vérifier votre nom | التحقق من اسمك | `requiredAction.UPDATE_PROFILE` [VERIFY] |
| actions.step.password | Choisir votre mot de passe | اختيار كلمة المرور | `requiredAction.UPDATE_PASSWORD` [VERIFY] |
| actions.personal | Ce lien est personnel. Ne le partagez pas. | هذا الرابط شخصي. لا تشاركه مع أحد. | — |
| actions.start | Commencer | ابدأ | `proceedWithAction` [VERIFY] |
| profile.title | Vos informations | معلوماتك | `loginProfileTitle` |
| profile.intro | Vérifiez votre nom tel qu'il apparaîtra dans MySchool. | تحقّق من اسمك كما سيظهر في MySchool. | — |
| profile.email | Adresse e-mail | البريد الإلكتروني | `email` |
| profile.emailHelp | L'adresse de votre invitation. Elle ne peut pas être modifiée ici. | عنوان دعوتك. لا يمكن تعديله هنا. | — |
| profile.firstName | Prénom | الاسم | `firstName` |
| profile.lastName | Nom | اللقب | `lastName` |
| profile.submit | Continuer | مواصلة | `doSubmit` |
| profile.err.firstName | Saisissez votre prénom. | أدخل اسمك. | `missingFirstNameMessage` |
| profile.err.lastName | Saisissez votre nom. | أدخل لقبك. | `missingLastNameMessage` |
| profile.err.chars | Ce champ contient des caractères non autorisés. | يحتوي هذا الحقل على رموز غير مسموح بها. | `error-person-name-invalid-character` [VERIFY] |
| profile.err.length | Texte trop long (255 caractères au plus). | النص طويل جدًا (255 حرفًا على الأكثر). | `error-invalid-length` [VERIFY] |
| password.title | Choisissez votre mot de passe | اختر كلمة المرور | `updatePasswordTitle` |
| password.intro | Il vous servira à vous connecter à MySchool. | ستستعملها لتسجيل الدخول إلى MySchool. | — |
| password.new | Nouveau mot de passe | كلمة المرور الجديدة | `passwordNew` |
| password.confirm | Confirmez le mot de passe | تأكيد كلمة المرور | `passwordConfirm` |
| password.rules | Votre mot de passe doit : | يجب أن تكون كلمة المرور: | — |
| password.rule.length | contenir au moins 10 caractères | مكوّنة من 10 أحرف على الأقل | — |
| password.rule.notEmail | être différent de votre adresse e-mail | مختلفة عن بريدك الإلكتروني | — |
| password.rule.history | être différent de vos 3 derniers mots de passe | مختلفة عن آخر 3 كلمات مرور استعملتها | — |
| password.rule.done | (fait) | (تمّ) | — (screen-reader text next to a ticked rule) |
| password.tip | Astuce : une phrase de plusieurs mots est facile à retenir et difficile à deviner. | نصيحة: جملة من عدّة كلمات سهلة التذكّر وصعبة التخمين. | — |
| password.logoutOthers | Me déconnecter de mes autres appareils | تسجيل خروجي من أجهزتي الأخرى | `logoutOtherSessions` |
| password.submit | Enregistrer le mot de passe | حفظ كلمة المرور | `doSubmit` |
| password.err.missing | Saisissez un mot de passe. | أدخل كلمة مرور. | `missingPasswordMessage` |
| password.err.mismatch | Les deux mots de passe ne sont pas identiques. | كلمتا المرور غير متطابقتين. | `notMatchPasswordMessage` |
| password.err.minLength | Le mot de passe doit contenir au moins {0} caractères. | يجب أن تتكوّن كلمة المرور من {0} أحرف على الأقل. | `invalidPasswordMinLengthMessage` |
| password.err.maxLength | Le mot de passe ne doit pas dépasser {0} caractères. | يجب ألّا تتجاوز كلمة المرور {0} حرفًا. | `invalidPasswordMaxLengthMessage` |
| password.err.notEmail | Le mot de passe ne doit pas être votre adresse e-mail. | يجب ألّا تكون كلمة المرور هي بريدك الإلكتروني. | `invalidPasswordNotEmailMessage` and `invalidPasswordNotUsernameMessage` |
| password.err.history | Vous avez déjà utilisé ce mot de passe récemment. Choisissez-en un autre. | سبق أن استعملت كلمة المرور هذه مؤخرًا. اختر كلمة أخرى. | `invalidPasswordHistoryMessage` |
| done.setup.title | Votre compte est prêt | حسابك جاهز | `accountUpdatedMessage` [VERIFY] |
| done.setup.body | Votre mot de passe est enregistré. Continuez pour vous connecter et accepter votre invitation. | تم حفظ كلمة المرور. واصل لتسجيل الدخول وقبول دعوتك. | — |
| done.setup.cta | Continuer | مواصلة | `backToApplication` (page-specific) |
| done.reset.title | Mot de passe modifié | تم تغيير كلمة المرور | `accountPasswordUpdatedMessage` [VERIFY] |
| done.reset.body | Vous pouvez maintenant vous connecter avec votre nouveau mot de passe. | يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة. | — |
| done.reset.cta | Se connecter | تسجيل الدخول | — |
| expired.title | Cette page a expiré | انتهت صلاحية هذه الصفحة | `pageExpiredTitle` |
| expired.body | Vous êtes resté longtemps sur la page, ou vous avez utilisé le bouton Retour du navigateur. | بقيت مدّة طويلة على الصفحة، أو استعملت زر الرجوع في المتصفّح. | — |
| expired.restart | Recommencer la connexion | إعادة تسجيل الدخول من البداية | `pageExpiredMsg1` + `doClickHere` |
| expired.continue | Continuer là où j'en étais | المواصلة من حيث توقّفت | `pageExpiredMsg2` + `doClickHere` |
| error.title | Une erreur est survenue | حدث خطأ | `errorTitle` |
| error.body | Nous n'avons pas pu terminer l'opération. Revenez à MySchool et réessayez. | تعذّر إتمام العملية. عُد إلى MySchool وأعد المحاولة. | — |
| error.ref | Référence : {0} | المرجع: {0} | — [VERIFY] availability |
| error.link.title | Lien expiré ou déjà utilisé | رابط منتهي الصلاحية أو مستعمل | `expiredActionTokenNoSessionMessage` [VERIFY] |
| error.link.body | Ce lien n'est plus valable : il a expiré ou a déjà servi. Demandez un nouveau lien ci-dessous. Si vous avez reçu une invitation, rouvrez le lien de l'invitation pour recevoir un nouvel e-mail. | لم يعد هذا الرابط صالحًا: انتهت صلاحيته أو سبق استعماله. اطلب رابطًا جديدًا أدناه. إذا وصلتك دعوة، أعد فتح رابط الدعوة لتصلك رسالة جديدة. | `expiredActionMessage`, `expiredCodeMessage` [VERIFY] |
| error.link.cta | Demander un nouveau lien | طلب رابط جديد | — |
| error.cookie.title | Cookies désactivés | ملفات تعريف الارتباط معطّلة | — |
| error.cookie.body | La connexion a besoin des cookies. Activez-les dans votre navigateur, puis recommencez. | يحتاج تسجيل الدخول إلى ملفات تعريف الارتباط (cookies). فعّلها في متصفّحك ثم أعد المحاولة. | `cookieNotFoundMessage` |
| error.cookie.cta | Recommencer la connexion | إعادة تسجيل الدخول من البداية | — |
| error.other.title | Une autre session est ouverte | توجد جلسة أخرى مفتوحة | — |
| error.other.body | Vous êtes déjà connecté avec un autre compte dans ce navigateur. Déconnectez-vous, puis rouvrez le lien. | أنت متصل بحساب آخر في هذا المتصفّح. سجّل الخروج ثم أعد فتح الرابط. | `differentUserAuthenticated` (without `{0}`) |
| error.other.cta | Se déconnecter | تسجيل الخروج | `doLogout` |
| logout.title | Se déconnecter ? | تسجيل الخروج؟ | `logoutConfirmTitle` / `logoutConfirmHeader` |
| logout.body | Vous allez être déconnecté de MySchool sur ce navigateur. | سيتم تسجيل خروجك من MySchool على هذا المتصفّح. | — |
| logout.confirm | Se déconnecter | تسجيل الخروج | `doLogout` |
| loggedOut.title | Vous êtes déconnecté | تم تسجيل خروجك | `successLogout` [VERIFY] |
| loggedOut.body | Si cet ordinateur est partagé, fermez le navigateur. | إذا كان هذا الحاسوب مشتركًا، أغلق المتصفّح. | — |
| loggedOut.cta | Se reconnecter | إعادة تسجيل الدخول | — (same wording as app `errors.login`) |
| email.reset.subject | Réinitialisez votre mot de passe MySchool | إعادة تعيين كلمة مرور MySchool | `passwordResetSubject` |
| email.hello | Bonjour {0}, | مرحبًا {0}، | — (`{0}` = first name; "Bonjour," / "مرحبًا،" when empty) |
| email.reset.title | Réinitialisez votre mot de passe | أعد تعيين كلمة المرور | — |
| email.reset.body | Quelqu'un a demandé à changer le mot de passe de votre compte MySchool. Si c'est vous, cliquez sur le bouton ci-dessous. | طُلب تغيير كلمة مرور حسابك على MySchool. إن كنت صاحب الطلب، انقر على الزر أدناه. | `passwordResetBodyHtml` |
| email.reset.cta | Choisir un nouveau mot de passe | اختيار كلمة مرور جديدة | — |
| email.reset.validity | Ce lien est valable 30 minutes et ne fonctionne qu'une fois. | هذا الرابط صالح لمدة 30 دقيقة ويُستعمل مرة واحدة فقط. | — (`{linkExpiration}`) |
| email.reset.ignore | Vous n'avez rien demandé ? Ignorez cet e-mail : votre mot de passe reste inchangé. | لم تطلب ذلك؟ تجاهل هذه الرسالة: تبقى كلمة مرورك دون تغيير. | — |
| email.setup.subject | Activez votre compte MySchool | فعّل حسابك على MySchool | `executeActionsSubject` |
| email.setup.title | Activez votre compte | فعّل حسابك | — |
| email.setup.body | Votre compte MySchool a été créé. Pour l'activer, vérifiez votre nom et choisissez votre mot de passe. | تم إنشاء حسابك على MySchool. لتفعيله، تحقّق من اسمك واختر كلمة المرور. | `executeActionsBodyHtml` |
| email.setup.cta | Activer mon compte | تفعيل حسابي | — |
| email.setup.validity | Ce lien est valable 24 heures et ne fonctionne qu'une fois. Il est personnel : ne le transférez pas. | هذا الرابط صالح لمدة 24 ساعة ويُستعمل مرة واحدة فقط. وهو شخصي: لا تُعِد إرساله إلى أحد. | — (`{linkExpiration}`) |
| email.fallback | Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur : | الزر لا يعمل؟ انسخ هذا الرابط في متصفّحك: | — |
| email.footer | E-mail automatique envoyé par MySchool. Merci de ne pas y répondre. | رسالة آلية من MySchool. يرجى عدم الرد عليها. | — |

Arabic notes:
- The names follow Tunisian usage: الاسم = first name, اللقب = family name.
- Mark for review by a native speaker: [VERIFY] `ms.panel.tagline` (word order), `login.sent.body` and `error.cookie.body` ("ملفات تعريف الارتباط" is formal, and many users know "cookies").
- Existing app wording is reused where it exists: "تسجيل الخروج", "إعادة تسجيل الدخول", "حدث خطأ" and "نسيت كلمة المرور؟" (F-004 §8).

## 5. Data shown and entered per page (input for the architect)

There are no API calls. Everything is Keycloak model data.

| Page | Shown | Entered | Source / config |
|---|---|---|---|
| Login | realm display name, locale list, message | `username` (e-mail), `password` | realm `loginWithEmailAllowed: true`, `rememberMe: false`, `registrationAllowed: false` |
| Forgot | attempted username (prefill) | `username` | `resetPasswordAllowed: true` |
| Actions intro | list of required actions | — | `execute-actions-email` from backend (F-004 §6.4) |
| Your information | e-mail (read-only) | `firstName`, `lastName` (required, 1–255) | user profile config: `email` view-only for user, `username` hidden; validators `length(1,255)`, `person-name-prohibited-characters` **[VERIFY]** |
| Choose password | hidden username for password managers | `password-new`, `password-confirm`, `logout-sessions` | realm `passwordPolicy` |
| Info / error / expired / logout | message, links | — | — |
| E-mails | first name (optional), link, link expiration | — | user `locale`, `actionTokenGeneratedByUserLifespan` (30 min), action lifespan 24 h |

Minors' data: there are no student fields anywhere here. Parent login is later (R3), with the same pages.

## 6. Accessibility notes

- **Contrast (light mode tokens):**
  - `brand-500` #465fff on white is 4.8:1. It passes AA for body text and for the white button label.
  - `brand-600` #3641f5 is 6.5:1, used for link hover and text links on `gray-50`.
  - `gray-500` #6b7280 is 4.8:1 on white and 4.6:1 on `gray-50` (help text). Never use `gray-400` for text: it is placeholder-only, and auth fields use no placeholders.
  - Error text uses **`red-700` #b91c1c**: 5.9:1 on `red-50` and 6.5:1 on white. `red-600` on `red-50` is about 4.4:1 and fails, so the theme does not use `red-500`/`red-600` for text.
  - Success uses `green-700` on `green-50` (about 4.9:1). Warning uses `amber-800` #92400e on `amber-50`.
  - Panel B: white and `brand-200` on `brand-950` are above 10:1.
- **Non-text contrast (WCAG 1.4.11):** the app's input border `gray-300` is only about 1.5:1 against white, and the focus ring `brand-500/20` is faint. For the auth pages the design proposes a 2 px solid `brand-500` focus outline (`:focus-visible`, offset 2 px) on every control. For the input border, see Q13.
- **Status never by colour alone:** every alert carries an icon and text. A ticked rule says "(fait)" to screen readers. An invalid field has a red border plus `aria-invalid="true"` and a text message.
- **Error summary:** after a server-rendered error the page shows a summary box at the top of the form (`role="alert"`, `tabindex="-1"`, focused on load by a tiny inline script). It holds links to each invalid field (`href="#password-new"`). Single-message errors like invalid credentials are one alert without links. Each field error has an id referenced by the input's `aria-describedby` (with the help text id).
- **Keyboard order:**
  - Login: language switch → e-mail → password → show/hide → "Mot de passe oublié ?" → "Se connecter". The forgot link sits under the password field, **after** it in DOM order, so typing users are not interrupted between e-mail and password.
  - Every other page follows reading order: fields → primary → secondary links.
  - `Enter` submits.
- **Focus on load:**
  - Form pages without errors: the first empty field.
  - Pages with an error: the summary.
  - Info, error and expired pages: the `<h1>` (`tabindex="-1"`).
  - No dialogs exist on these pages.
- **Show/hide password:** a real `<button type="button">` with `aria-pressed` and `aria-controls`, and an `aria-label` that switches between "Afficher…" and "Masquer…". Focus stays on the button. It is rendered only with JS (hidden by default, revealed by the script).
- **Touch targets:** inputs and buttons are 44 px tall. The show/hide button is 44 × 44. Language switch items are at least 44 px tall on mobile. Text links ("Mot de passe oublié ?", "Retour…") get 44 px tall padded hit areas.
- **Mobile input size:** inputs use **16 px** text on every auth page (ADR-0012 iOS zoom note), since teachers and parents use phones.
- **Labels:** every input has a visible `<label for>`. The read-only e-mail uses `readonly` (not `disabled`), so it stays focusable and readable.
- **Language:**
  - `<html lang dir>` comes from the Keycloak locale.
  - The language switch labels carry their own `lang`.
  - Panel B renders the FR and AR welcome lines with `lang`/`dir` each.
  - Arabic body text is 15 px with line height 1.7 (as in the app).
  - Names use `dir="auto"`.
  - E-mail and password inputs stay `dir="ltr"` inside RTL pages (e-mail addresses and passwords are Latin), with `text-align: end` in RTL pages (the end of an LTR input is its right edge), so they line up with the rest of the right-aligned form.
- **Reduced motion:** the button spinner respects `prefers-reduced-motion`.
- **Zoom:** the layout reflows at 320 px and 200 % zoom (B drops the panel under 900 px).

## 7. Implementation notes for the theme

- **Theme `myschool`**, type `login` (plus `email`). It lives in `docker/keycloak/themes/myschool/` (mounted, as F-004 §8 already foresees for email messages), with the realm settings `loginTheme: myschool` and `emailTheme: myschool`.
- `theme.properties`: `parent=keycloak.v2` (inherits templates and messages we do not override) **[VERIFY]** whether `parent=base` is cleaner when `template.ftl` is fully replaced. Also `locales=fr,ar`, our CSS only (`styles=css/myschool.css`), and `kcHtmlClass` etc. as needed.
- **CSS:** one hand-written `myschool.css` with the TailAdmin tokens copied as CSS variables (as in the prototype), logical properties only, `@font-face` for the three woff2 files (copied from `frontend/src/fonts/`, OFL). There is no Tailwind build inside Keycloak. Keep the token values in sync with `globals.css`. The prototype's `:root` block is the starting point.
- **RTL:** `template.ftl` sets `<html lang="${locale.currentLanguageTag}" dir="${(locale.rtl)?then('rtl','ltr')}">` **[VERIFY]** whether `locale.rtl` exists in 26, else derive it from the language tag.
- **Templates** (override = our markup; **[VERIFY]** every name against Keycloak 26 `themes/base/login`):

| Page | Template |
|---|---|
| shared layout (A or B) | `template.ftl` |
| Login | `login.ftl` |
| Forgot password | `login-reset-password.ftl` |
| Actions intro, Info | `info.ftl` |
| Your information | `login-update-profile.ftl` (and `update-user-profile.ftl` if 26 still routes there), with `user-profile-commons.ftl` for the fields |
| Choose password | `login-update-password.ftl` (and `password-commons.ftl` for `logout-sessions`) |
| Page expired | `login-page-expired.ftl` |
| Error | `error.ftl` |
| Logout confirm | `logout-confirm.ftl` |
| Field macros (label, input, error, show/hide) | `field.ftl` / `buttons.ftl` in v2 **[VERIFY]** |
| E-mails | `email/html/password-reset.ftl`, `email/html/executeActions.ftl`, `email/text/*.ftl`, `email/html/template.ftl`, `email/messages/messages_{fr,ar}.properties` |

- **Not designed** (not reachable with our realm settings): `register.ftl`, `login-otp.ftl`, `login-config-totp.ftl`, `login-verify-email.ftl`, `login-idp-link-*`, `webauthn-*`, `terms.ftl`, `login-username.ftl`/`login-password.ftl` (no identity-first flow), `select-authenticator.ftl`. Keep the inherited look for them, so they render in our layout through `template.ftl` with the default inner markup.
- **Messages:** `messages/messages_fr.properties` and `messages_ar.properties` override the keys in §4 and add the `ms.*` keys. Keycloak's built-in AR messages are the fallback for anything we do not override.
- **Locale continuity:** the app already sends `ui_locales`. A language switch on the Keycloak page sets the `KEYCLOAK_LOCALE` cookie and the user `locale` attribute **[VERIFY]**. See Q5 for carrying it back into the app.
- **Alternative tooling:** Keycloakify (React components compiled to a theme jar) would let frontend developers use JSX and Storybook. The cost is a Java/Maven build step in the frontend toolchain. The design works with either. The architect decides (ADR), and our recommendation is plain FreeMarker for 8 small templates.
- **Testing hooks:** keep stable `id`s on the form elements:
  - `#kc-form-login`, `#username`, `#password`, `#kc-login`
  - `#kc-reset-password-form`
  - `#password-new`, `#password-confirm`
  - `#firstName`, `#lastName`, `#email`

  Existing full-stack specs (`e2e/fullstack/*.spec.ts`) select these Keycloak defaults **[VERIFY]**, so changing them breaks tests.

## 8. Questions for the user

| # | Question | Recommendation |
|---|---|---|
| Q1 | **Direction A (centered card) or B (split with bilingual welcome panel)?** | **B** on desktop: it follows TailAdmin's sign-in page and shows the bilingual promise immediately. It collapses to a slim band on phones, so teachers and parents get a compact page. A is the safe fallback if you prefer sobriety. |
| Q2 | **Wordmark placeholder:** a blue "M" rounded square plus "MySchool". Keep the name in Latin script in Arabic too (no "ماي سكول")? | Yes to both, until a real logo exists. The logo can replace one SVG/CSS block later. |
| Q3 | **Lockout message:** identical to "wrong e-mail or password" (with the always-present hint "après plusieurs essais… bloquée quelques minutes"), or a distinct "connexion momentanément bloquée" message? A distinct message shows only for existing accounts, so it reveals that the e-mail exists. | **Identical**, the strict no-enumeration option. The hint tells real users what is happening. |
| Q4 | **Login field label:** "Adresse e-mail" now, renamed "E-mail ou numéro de téléphone" when phone login arrives (R3)? | Yes. The field is already `type="text"` with `autocomplete="username"`, so only the label changes. |
| Q5 | **Language chosen on the login page carried into the app?** Today the app returns to `returnTo` (for example `/fr/...`) even if the user switched to Arabic on the Keycloak page. | Yes: the BFF reads the `locale` claim at `/auth/callback` and swaps the locale segment of `returnTo`. This is a small F-007 spec item, and the architect confirms the claim mapper. |
| Q6 | **Theme the e-mails in this feature?** F-004 open question 2 had settled on "default template, MySchool name only". | Yes: same theme folder, two e-mails, low cost, and the Arabic/RTL rendering of the default template is untested anyway. |
| Q7 | **E-mail language:** one language (the user's Keycloak `locale`), or both languages in every e-mail? | One language, consistent with the invitation e-mail. **[VERIFY]** that a reset requested from the Arabic page sends an Arabic e-mail to a user whose `locale` is still `fr`. |
| Q8 | **Show "Les comptes MySchool sont créés sur invitation."** under the login button? It answers "where do I sign up?" with no sign-up link. | Yes. |
| Q9 | **"Me déconnecter de mes autres appareils"** on the password page: shown in both flows and checked by default (Keycloak default)? | Yes. It is harmless for invitees and safer after a reset. |
| Q10 | **Support contact** (phone, WhatsApp or e-mail) on the login and error pages? No channel is defined anywhere yet. | Add it when a support channel exists. Nothing in this design until then. |
| Q11 | **Names on "Vos informations":** first and last name in any script only, or also Arabic name fields (custom Keycloak attributes)? | First and last name only. Bilingual staff names that print on official documents belong in our app (staff management, F-107), not in Keycloak. |
| Q12 | **Expired activation link:** the invitee can use "Mot de passe oublié ?", but then the profile step is skipped and their Keycloak names stay empty. | The error page tells invitees to reopen their invitation link (which resends the activation e-mail, F-004 §6.4). The app must cope with empty names (show the e-mail). To be confirmed in the spec. |
| Q13 | **Input border contrast:** the app's `gray-300` border is about 1.5:1, below WCAG 1.4.11's 3:1. Use `gray-500` borders on auth pages (and later app-wide), or keep the app look? | Keep `gray-300` for consistency now, add the strong 2 px focus outline, and raise it app-wide as a separate design-system item. The prototype uses `gray-300`. |
| Q14 | **Per-school branding** (school logo/name) on the login page? | Out of scope. With one realm the school is unknown before login. Realm-level options (Keycloak 26 Organizations, or a subdomain per school feeding a theme variable) are possible later. Revisit when a school asks for it. Note that the invitation page in the app already shows the organization name. |
| Q15 | **"Session expired" message:** when the app session ends, the user lands on a plain login page. Keycloak cannot show an app-specific message without custom work. Acceptable? | Accept. The app already handles expiry with a redirect. Keycloak's own "attempt expired" message covers the case of a login page left open too long. |

### Decisions (Gate 1b, 2026-12-19)
The user approved the design: **direction B (split screen)** and every recommendation above (Q1–Q15), i.e. "M" wordmark placeholder with "MySchool" in Latin script; lockout message identical to invalid credentials with the permanent hint; "Adresse e-mail" label; language chosen on the login page carried into the app; e-mails themed in F-007, one language per user; invitation-only line shown; "log me out of other devices" shown and checked; first/last name only; error page sends invitees back to their invitation link; strong focus outline now, app-wide border contrast fix separately; no per-school branding; plain login page after session expiry; no support contact until a channel exists.

## 9. Spec gaps the design revealed (for the product owner)

1. Locale continuity between the Keycloak page and the app (Q5).
2. E-mail language when the page language differs from the user's stored locale (Q7).
3. The expired activation link loses the profile step (Q12).
4. A step indicator for invitation setup cannot be built reliably in Keycloak templates. The intro page lists the steps instead.
5. After logout there is no "you are logged out" confirmation on the login page (normal path). Only the fallback path shows one.
6. Several Keycloak behaviours to confirm in a full-stack spike before the spec freezes:
   - which message brute-force lockout shows
   - when `accountDisabledMessage` appears
   - whether the required-actions intro page exists in 26
   - template names (`login-update-profile` vs `update-user-profile`)
   - `locale.rtl`
