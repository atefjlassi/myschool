---
name: api-contract
description: Change the OpenAPI contract in docs/api/openapi.yaml safely, regenerate backend interfaces and the frontend TypeScript types, and detect breaking changes. Use whenever an endpoint or API schema is added or modified.
argument-hint: <short description of the change>
---

# API contract change: $ARGUMENTS

Source of truth: `docs/api/openapi.yaml` (OpenAPI 3.0.3 — see ADR-0006).

## Conventions
- Paths: `/api/v1/<plural-kebab>`; ids are `format: uuid`.
- Lists: `page`, `size`, `sort` query params; response `{ content, totalElements, page, size }`.
- Money: `type: string, pattern: '^-?\d+\.\d{3}$'` (e.g. `"450.000"`), mapped to `BigDecimal`.
- Errors: `application/problem+json` with `code` (i18n key) and optional `errors[]` for field validation.
- Each operation has `operationId`, `tags: [<module>]`, and `x-roles: [ROLE, ...]`.
- Bilingual fields: `nameFr` (required), `nameAr` (optional unless printed officially).

## Steps
1. Edit the YAML.
2. Validate: `npx @redocly/cli lint docs/api/openapi.yaml`.
3. Breaking-change check against main: `git show main:docs/api/openapi.yaml > %TEMP%/base.yaml` then `npx oasdiff breaking %TEMP%/base.yaml docs/api/openapi.yaml` (or compare manually if oasdiff is unavailable). Report breaking changes explicitly; they need user approval.
4. Regenerate: backend `mvn -f backend/pom.xml generate-sources`; frontend `npm --prefix frontend run api:generate`.
5. Fix compile errors caused by the regeneration (do not hand-edit generated code).
