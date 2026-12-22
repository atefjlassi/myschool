# F-109 — Excel import (UX design)

> **Version 2 (approved, 2026-12-22):** [`index-v2.html`](index-v2.html), eight screens redrawn from a real school file. They replace the screens below. Names are invented.

- **Status:** design kept by the product owner, 2026-12-22 ("keep this design"). Not built. Spec: `docs/features/F-109-excel-import.md` (approved).
- **Screens:** open [`index.html`](index.html) in a browser (flow plus 13 screens: French, two in Arabic, one on a phone). The flow diagram is `screens/Parcours.html`.
- **Blocked by F-103** (enrollment), still `idea`: AC-9 enrolls students into classes.
- These screens were drawn before the new sidebar. Build them inside the shell of [`../ui-redesign/`](../ui-redesign/README.md), not the menu they show.

## Flow

```mermaid
flowchart LR
  S["Élèves: Importer depuis Excel"] --> F["1. Fichier"]
  F -- "format, size, rows" --> R["Fichier refusé"] --> F
  F --> C{"Columns recognized?"}
  C -- no --> M["2. Colonnes: map by hand"] --> V["3. Vérification: errors, warnings, families"]
  C -- yes --> V
  V --> E{"Errors left?"}
  E -- "exclude rows" --> V
  E -- "fixed file sent again" --> F
  E -- no --> K["4. Confirmation: all or nothing"] --> P["5. Rapport"] --> H["6. Historique"]
  H -- "nothing changed since" --> U["Annuler l'import"]
```

## Open questions

1. **Fix an error on screen?** The spec (AC-7) only allows excluding the row or sending a corrected file. Recommendation: allow editing the cell; needs a spec change.
2. **Real Excel files** from one or two schools are still needed before development (spec, open question 1), with the children's personal data removed or replaced.
3. Arabic texts **[VERIFY]** by a native speaker.
