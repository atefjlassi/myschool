# ADR-0016 — Excel import: stateless preview, fastexcel-reader

**Status:** accepted · 2026-12-22 · F-109

## Context
Schools send their own working sheet. Its names must be corrected by a person before anything is saved, and it holds personal data of minors.

## Decision
- **No server-side draft.** `preview` parses and answers; the browser keeps the corrections; `create` revalidates everything and saves in one transaction. Rejected: draft tables with row edits and a purge job, which keep children's data that was never confirmed and need five more operations.
- **`org.dhatim:fastexcel-reader` 0.20.4** (Apache 2.0) to read `.xlsx`; it brings `aalto-xml` and `commons-compress`. Rejected: Apache POI (much larger, reads and writes formats we do not need) and our own parser (security-sensitive code to maintain).
- The file is untrusted: size, unzipped size, rows and columns are limited before and while reading.

## Consequences
+ No personal data at rest before the user's decision; no scheduled job.
+ F-110 reuses the reader with other columns.
− Corrections are lost when the tab is closed.
− The rules that group rows into families run in the browser and are checked again by the server.
