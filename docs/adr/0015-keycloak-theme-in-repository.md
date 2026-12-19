# ADR-0015 — MySchool Keycloak theme in the repository

**Status:** accepted · 2026-12-19 · F-007; builds on ADR-0003 (Keycloak), ADR-0004 (i18n/RTL), ADR-0008 (BFF login), ADR-0012 (design system); design detail in `docs/features/F-007-branded-login-pages.md` §1–§3

## Context
Users meet Keycloak's pages before they ever see the app: login, password reset, account activation and the e-mails behind them. F-007 brands them (approved design: `docs/design/F-007-login-pages/`, direction B) in French and Arabic. That makes a third UI codebase next to `frontend/` and `backend/`.

## Decision
- The login and e-mail theme `myschool` lives in `docker/keycloak/themes/myschool/`. It is **plain FreeMarker**, `parent=base`, `import=common/keycloak`: no build step, no new dependency. Keycloakify was rejected: its pages need JavaScript on every page (the spec requires every page to work without JS) and it adds a Maven/Vite build to the frontend.
- Design tokens and fonts are **copied** from the app and guarded by a sync test (colours vs `frontend/src/app/globals.css`, font files byte-equal). Logical CSS only; text direction comes from the message bundles (`ms.lang`, `ms.dir`), not from Keycloak's `locale.rtl`.
- Templates keep Keycloak's form ids and the `base` `registrationLayout` macro, so pages we did not design still render in our layout.
- The theme is mounted read-only in the dev compose stack and in **every** Testcontainers Keycloak (shared `MySchoolKeycloak` factory), and is baked into a derived Keycloak image in production (deployment feature).
- Ownership: frontend-dev owns templates, CSS and messages; backend-dev owns the realm settings and the Keycloak ITs.

## Consequences
+ The first screens users see match the app in both languages and work without JavaScript.
+ Theme regressions are caught in CI (`KeycloakThemeIT`) and in full-stack tests.
− Every Keycloak upgrade needs a theme IT run; error/info variants are matched on message text, which a new Keycloak version may change.
− Tokens exist twice; the sync test is the only guard against drift.
