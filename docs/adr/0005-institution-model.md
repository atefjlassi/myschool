# ADR-0005 — Institution model

**Status:** accepted · 2026-12-03

## Decisions
1. **Organization = tenant** (legal entity, pays us). **Establishment = operational unit** with its own director, receipt numbering and document header. A campus is just an address; the owner decides whether a groupe scolaire is one establishment or several.
2. **Platform reference catalog** (no `tenant_id`): Tunisian cycles, levels, sections, subjects, default coefficients. At setup it is **copied** into the tenant (`OfferedLevel`, `Subject`…) with a `template_ref` back-link. Tenants customize freely; catalog updates are proposed, never forced.
3. **Family (foyer) is the billing account**, at organization level. Students and guardians belong to a family; siblings can be in different establishments of the same organization. One payment / one receipt can cover several children.
4. **AcademicYear is per establishment** (preschool calendars differ), with "copy from another establishment".
5. **Numbering:** student matricule unique per organization (configurable prefix); receipts sequential, gap-free, per establishment per academic year. Legal mentions on receipts **[VERIFY with an accountant]**.
6. **Yearly rollover** (F-108) creates the next year's structure from the current one; past years are read-only.

## Model
```
Organization ─┬─ Family ─┬─ Guardian
              │          └─ Student
              ├─ Membership(user, role, establishment|ALL)
              └─ Establishment ─┬─ AcademicYear ─┬─ Term ×3
                                │                ├─ OfferedLevel ── SchoolClass
                                │                └─ Enrollment(student, class)
                                └─ Service ── Subscription(student, service)
```

## Consequences
- Finance module works on families, not students.
- Most queries are scoped by establishment; owner dashboards aggregate across establishments.
- The catalog needs a versioning field (`catalog_version`) so template updates can be diffed.
