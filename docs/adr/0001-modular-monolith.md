# ADR-0001 — Modular monolith with Spring Modulith

**Status:** accepted · 2026-12-03

## Context
Solo developer (+1 later), early product, unclear boundaries, low ops budget.

## Decision
Single Spring Boot deployable, split into modules (see `backend/CLAUDE.md`) with boundaries verified by Spring Modulith tests. Cross-module communication via module APIs or application events.

## Consequences
+ One deploy, one DB, simple transactions, cheap hosting.
+ Modules can be extracted later if one really needs to scale independently.
− Discipline required: boundary test must stay green.
