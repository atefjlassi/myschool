# Architecture diagrams

UML-style diagrams of MySchool as built up to F-106 (2026-12-30). They are written in [Mermaid](https://mermaid.js.org/), so GitHub and most IDEs render them; edit the text, not an image. When a feature changes a relationship shown here, update the diagram in the same PR.

| # | Diagram | Answers |
|---|---|---|
| 1 | [System context and containers](01-system-context.md) | What runs where, who talks to whom |
| 2 | [Backend modules (component diagram)](02-backend-modules.md) | Spring Modulith modules, allowed dependencies, public APIs |
| 3 | [Use cases](03-use-cases.md) | Who can do what (by role) |
| 4 | [Domain model (class diagram)](04-domain-model.md) | Entities, multiplicities, tenant/global split |
| 5 | [Sequence diagrams](05-sequences.md) | Login, one API request through RLS, owner invitation, setup wizard step, payment and receipt, one click in the payment table |
| 6 | [State machines](06-state-machines.md) | Organization, invitation, membership, setup progress, student, enrollment, cheque, months to verify |

Sources of truth stay where they are: decisions in `docs/adr/`, behaviour in `docs/features/`, the API in `docs/api/openapi.yaml`, the schema in `backend/src/main/resources/db/migration/`. These diagrams summarise them.
