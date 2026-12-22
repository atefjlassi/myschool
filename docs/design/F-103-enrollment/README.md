# F-103 — Enrollment into classes (UX design)

- **Status:** approved by the product owner, 2026-12-22. Built on `feature/f-103-enrollment`; the differences are in the [redesign build order](../ui-redesign/README.md), step 5. Spec: [`docs/features/F-103-enrollment.md`](../../features/F-103-enrollment.md) (approved).
- **Screens:** open [`index.html`](index.html) in a browser. They use the shell already built. A **blue dashed frame** marks what is new on a screen that exists; the rest of that screen does not change, even where the mockup shortens it.
- Names and numbers are invented.

## Flow

```mermaid
flowchart LR
  R["Nouvelle inscription"] -- "niveau + classe" --> K["Classe"]
  R -- "niveau seul" --> S["Sans classe"]
  H["Accueil: élèves sans classe"] --> C["Classes"]
  C -- "Les placer" --> P["Placer les élèves: choisir la classe"]
  C -- Ouvrir --> K
  K -- "Ajouter des élèves" --> A["Sans classe / Non inscrits"]
  P --> F{"Class full?"}
  A --> F
  F -- no --> D["Saved, all or none"]
  F -- yes --> W["Warning, confirm anyway"] --> D
  K -- "Changer de classe" --> M["Niveau, classe, date"] --> F
  E["Fiche élève: Scolarité"] -- "Changer de classe" --> M
  S --> P
```

## Screens

| Screen | Acceptance criteria |
|---|---|
| `Classes` (+ AR, phone) | AC-14, AC-20 |
| `Classe` (+ AR, phone) | AC-15 |
| `Placer-sans-classe`, `Ajouter-des-eleves`, `Ajouter-classe-complete` | AC-6, AC-16 |
| `Fiche-scolarite`, `Changer-de-classe` | AC-6, AC-8, AC-9 |
| `Inscription-niveau` | AC-1, AC-2, AC-5 |
| `Eleves-filtres-classe` | AC-18, AC-19 |
| `Accueil-sans-classe` | AC-20 |

## Choices made while drawing

1. "Classes" is in the sidebar for every role that reads students. "Créer ou modifier les classes" shows only for OWNER and DIRECTOR and opens Paramètres.
2. The filter "Classe" holds "Sans classe" and "Non inscrits cette année", so no new tab is needed.
3. "Annuler l'inscription en classe" is inside the dialog "Changer de classe", in red, with its own confirmation.
4. A student enrolled at a level only shows the level with the badge "Sans classe".
5. An ACCOUNTANT sees the same pages without "Ajouter des élèves", "Les placer" and "Changer de classe".

Arabic to confirm by a native speaker **[VERIFY]**.
