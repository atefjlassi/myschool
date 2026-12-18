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
`/feature <name>` drives: spec (product-owner) → **user approval** → *optional* screens & flow (ux-designer) → **user approval** → contract + ADR if needed (architect) → **user approval** → backend-dev → frontend-dev → reviewer.
- The UX step runs when the user asks for it ("with mockups") or the feature adds new screens; its output in `docs/design/<feature-id>/` binds frontend-dev and the reviewer.
- An approved spec older than the features it builds on gets a short "Constraints from …" pass by the architect before design.
- Split large implementations into checkpoints (e.g. schema + domain, then API, then UI) so a usage limit never stops a half-done change.
Use `/release` to update the roadmap. One feature = one branch = one PR.

## Local environment for agents (Windows dev box)
- **Never stop or reuse the user's processes:** backend on `:8080` and Next on `:3000` belong to the user. Agents run the backend on **`:8081`** and Next on **`:3001`** (both registered in the dev Keycloak realm); set `BACKEND_URL=http://localhost:8081`, `APP_URL=http://localhost:3001`, `FULLSTACK_APP_URL=http://localhost:3001` for full-stack runs. Never run `docker compose down -v` or recreate containers without the user's OK (Testcontainers is fine).
- **Checks:** `scripts/verify-backend.sh` and `scripts/verify-frontend.sh` run everything and print one summary line (logs under `backend/target/` and `frontend/.verify-logs/`). Report that line.
- **Java:** JDK 21 (`JAVA_HOME="/c/Program Files/Java/jdk-21"`); Maven on Windows needs `-DargLine=-Djdk.net.unixdomain.tmpdir=C:/Users/Public` (the script adds it).
- **Node:** only the fnm Node 24 works: `PATH="$(cygpath -u "$APPDATA")/fnm/node-versions/v24.23.0/installation:$PATH"` (the frontend script sets it). Other installs hang.
- **Do not touch:** `.env` (never read it), `.claude/`, committed Flyway migrations, `frontend/package-lock.json` unless a dependency change was approved, generated `schema.d.ts`.
- Git on this box sometimes fails with "unable to write new index file": retry once.

## Communication
Direct and technical. Show diffs, not full rewrites. Ask before deleting any file.
