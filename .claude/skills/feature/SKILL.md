---
name: feature
description: End-to-end workflow to deliver one roadmap feature (spec → design/contract → backend → frontend → review). Use when the user types /feature or asks to build a roadmap feature like F-105.
argument-hint: <feature id or name, e.g. F-105>
disable-model-invocation: true
---

# /feature $ARGUMENTS

Deliver one feature through gated phases. **Stop at every gate and wait for the user.**

## Phase 1 — Spec
- If `docs/features/<id>-*.md` doesn't exist or is not `approved`: run the **product-owner** agent to write/refine it.
- Show the user: stories, ACs, open questions.
- **GATE 1:** user answers open questions and says "approved". Set spec status `approved`, roadmap status `approved`.

## Phase 1b — Screens & flow (optional)
- Run when the user asks for mockups ("with mockups") or the feature adds new screens; otherwise ask once whether they want it.
- Run the **ux-designer** agent: `docs/design/<id>/README.md` (flow, screens and states, FR/AR copy, questions) and `prototype.html`.
- Publish the prototype as a private artifact so the user can click through it (FR/AR, desktop/mobile), and show the open questions.
- **GATE 1b:** user approves the screens (or asks for changes: re-run the agent with their notes). The approved design binds frontend-dev and the reviewer.

## Phase 2 — Design & contract
- Create branch `feature/<id>-<slug>` (ask first if the working tree is dirty).
- Run the **architect** agent: `## Design` section in the spec, `docs/api/openapi.yaml` changes, ADR if needed. If the spec was approved before features it depends on were built, it first adds a "Constraints from …" section. If `docs/design/<id>/` exists, the API serves those screens.
- Show the user the entity list and the endpoint table (method, path, roles).
- **GATE 2:** user approves the design. Roadmap status → `in-progress`.

## Phase 3 — Backend
- Run the **backend-dev** agent. It must finish with `scripts/verify-backend.sh` green; report its summary line. Large features: split into checkpoints (schema + domain, then API).

## Phase 4 — Frontend
- Run the **frontend-dev** agent (it builds to `docs/design/<id>/` when present). It must finish with `scripts/verify-frontend.sh` green.
- Update `docs/testing/manual-test-scenarios.md` and, when relationships change, `docs/architecture/`.

## Phase 5 — Review
- Run the **reviewer** agent. If BLOCKER/MAJOR findings: send them back to the relevant dev agent, then re-review (max 2 loops, then ask the user).
- **GATE 3:** summarize to the user: what was built, ACs ↔ tests, review verdict, anything skipped. Commit/PR only if the user asks.
- On merge, roadmap status → `done` and add a line to `CHANGELOG.md` (via `/release`).
