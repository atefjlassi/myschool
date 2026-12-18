# MySchool — Multi-tenant School Management SaaS (Tunisia)

SaaS for **private school owners in Tunisia**. One platform, many schools. UI in **French and Arabic (RTL)**.

## Repo map
- `backend/` — Spring Boot 4.2, Java 21, Maven, PostgreSQL, Flyway. See `backend/CLAUDE.md`.
- `frontend/` — Next.js 16 (App Router, React 19, TypeScript) as BFF, next-intl, Tailwind + shadcn/ui. See `frontend/CLAUDE.md` and ADR-0007.
- `docs/product/` — vision, roadmap, glossary (FR/AR/EN). **Read the glossary before naming anything.**
- `docs/features/` — one spec per feature. Code is written only from an approved spec.
- `docs/adr/` — architecture decisions. Don't contradict an ADR; propose a new one.
- `docs/api/openapi.yaml` — the API contract. Source of truth between backend and frontend.
- `docs/testing/manual-test-scenarios.md` — hand-run scenarios per feature (IDs `MT-Fxxx-nn`). Each feature PR adds or updates its scenarios.
- `docs/architecture/` — UML-style diagrams (Mermaid). Update them when a feature changes what they show.

## Non-negotiables
1. **Tenant isolation.** Every tenant-owned table has `tenant_id`. Every query is tenant-scoped (Hibernate `@TenantId`). A cross-tenant leak is a P0 bug. See ADR-0002.
2. **Contract-first.** API changes start in `docs/api/openapi.yaml`, then backend, then frontend client regeneration.
3. **Money** is `BigDecimal`, currency TND, **scale 3** (millimes). DB: `NUMERIC(12,3)`.
4. **Bilingual data.** Person names and labels that print on official documents have FR + AR variants (`firstNameFr`, `firstNameAr`).
5. **Grading rules are configurable data**, not hardcoded (coefficients, term weights, scales).
6. **Personal data of minors.** Minimal collection, audit log on access/changes, no PII in logs. (Tunisian law 2004-63 / INPDP.)

## Workflow
`/feature <name>` drives: spec (product-owner) → **user approval** → contract + ADR if needed (architect) → backend-dev → frontend-dev → reviewer.
Use `/release` to update the roadmap. One feature = one branch = one PR.

## Communication
Direct and technical. Show diffs, not full rewrites. Ask before deleting any file.
