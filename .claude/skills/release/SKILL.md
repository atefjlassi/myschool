---
name: release
description: Manage releases and roadmap — move features between releases, update statuses, show release progress, and write CHANGELOG entries. Use when the user types /release or asks about release scope or progress.
argument-hint: [status | plan <R?> | move <F-id> <R?> | close <R?>]
disable-model-invocation: true
---

# /release $ARGUMENTS

Files: `docs/product/roadmap.md`, `docs/features/`, `CHANGELOG.md` (Keep a Changelog format).

- **status** (default): per release, count features by status, list what's `in-progress`, flag specs older than their release or features `in-progress` without a branch.
- **plan R?**: with the product-owner mindset, propose what's in/out for the release with a one-line reason each, and the riskiest item. Ask the user to confirm before editing the roadmap.
- **move F-id R?**: move the row, keep the ID, note the reason in the feature spec.
- **close R?**: check all features are `done` (else list blockers), write a `CHANGELOG.md` section `## [R?] - <date>` grouped by Added/Changed/Fixed in user-facing language (FR summary line + EN details), and suggest a git tag. Do not tag or push unless asked.
