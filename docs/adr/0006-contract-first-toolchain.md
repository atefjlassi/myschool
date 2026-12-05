# ADR-0006 — Contract-first toolchain

**Status:** accepted · 2026-12-03 · frontend generator amended by ADR-0007 (openapi-typescript + openapi-fetch replace `typescript-angular`)

## Context
`docs/api/openapi.yaml` is the contract between backend and frontend (and between agents working in parallel). Generators must handle it reliably on both sides.

## Decision
- **OpenAPI 3.0.3**, not 3.1: generator support for 3.1 is still partial. Revisit when openapi-generator marks 3.1 stable.
- **openapi-generator** on both sides, same version: `spring` (interfaces only, Jakarta, `openApiNullable=false` because Boot 4 uses Jackson 3) and `typescript-angular` *(frontend part superseded by ADR-0007: openapi-typescript + openapi-fetch)*.
- Generated code is never committed and never edited; it is regenerated at build time.
- Lint with Redocly CLI (`redocly.yaml`) in CI.
- Extensions: `x-roles` lists allowed roles per operation (`PUBLIC` for unauthenticated, with `security: []`).

## Consequences
+ Backend fails to compile when it drifts from the contract; frontend client always matches.
− ~~Java is needed to generate the frontend client~~ *(superseded by ADR-0007: the frontend toolchain no longer needs Java)*.
