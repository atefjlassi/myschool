# F-101 — Establishments & academic structure: setup wizard

- **Release:** R1
- **Status:** approved (2026-12-03)
- **Modules:** `platform` (catalog), `academic`
- **Roles:** `OWNER` (all establishments), `DIRECTOR` (own establishment, steps 3–6)

## Why
A new customer must go from "account created" to "ready to import students" in under an hour, without typing the whole Tunisian curriculum. The structure set here (establishments, year, levels, classes, services) is the skeleton every other feature hangs on.

## User stories
- As an owner, I'm guided through setup the first time I log in, and can stop and resume later.
- As an owner, I describe my organization and establishments once, so receipts and documents carry the right header.
- As an owner/director, I pick the levels and sections I offer from the national template instead of typing them.
- As an owner/director, I create my classes in bulk ("7ème année: 3 classes").
- As an owner/director, I declare the services I sell (cantine, transport, garderie…), priced later in F-104.

## Wizard steps
1. **Organization** — legal name FR/AR, tax ID, logo, address, phones (prefilled from F-004).
2. **Establishments** — one or more: name FR/AR, cycles offered, address, phone, director name, authorization number (optional), document header preview.
3. **Academic year** — per establishment: label (2026-2027), start/end dates, 3 trimesters with dates. "Copy from establishment X".
4. **Levels & sections** — catalog levels of the chosen cycles pre-ticked; untick what's not offered; sections for 2ème–4ème secondaire.
5. **Classes** — per offered level: count + naming pattern (default `{level}{section}{n}`, e.g. `7B1`, `4M2`), optional capacity; editable list after generation.
6. **Services** — pick from suggestions (Cantine, Transport, Garderie, Étude, Club) or custom; name FR/AR.
7. **Done** — checklist with next actions: invite staff (F-107), import students (F-109).

## Acceptance criteria
- **AC-1** Given an owner logs in and setup is incomplete, then they land on the wizard at the first incomplete step; each step is saved on "Next"; they can leave and resume.
- **AC-2** An establishment requires name FR and at least one cycle; name AR is required before any document is printed (warn, don't block).
- **AC-3** Given establishments ≥ 2, step 3 offers "copy academic year from…"; copied dates are editable.
- **AC-4** Academic year: end > start; exactly 3 terms, contiguous or with gaps, non-overlapping, inside the year. Violations return field-level errors.
- **AC-5** Given cycles chosen in step 2, step 4 pre-ticks all catalog levels of those cycles; saving creates `OfferedLevel` copies with a `templateRef` to the catalog entry.
- **AC-6** For 2ème–4ème année secondaire, at least one section must be ticked per offered level.
- **AC-7** Bulk class creation generates names from the pattern, rejects duplicates within the same establishment+year (`409 class.duplicateName`), and allows renaming/deleting each generated class before and after saving.
- **AC-8** A class, offered level or service cannot be deleted once referenced (enrollment, subscription); the UI offers "deactivate" instead.
- **AC-9** After the wizard, every step's data is editable from Settings pages with the same validations.
- **AC-10** A `DIRECTOR` can only see/edit their own establishment(s); only `OWNER` can create establishments or edit organization info.
- **AC-11** Everything (forms, catalog labels) is displayed in FR and AR; switching language keeps the wizard state.
- **AC-12** Tenant isolation: catalog is shared read-only; all copied data is tenant-owned and invisible to other tenants.

## Reference catalog (Tunisia) — accepted as below; labels can be corrected later via a new `catalogVersion`
| Cycle | Levels |
|---|---|
| Préscolaire | Petite section (3 ans), Moyenne section (4 ans), Grande section / Année préparatoire (5 ans) |
| Primaire | 1ère → 6ème année de base |
| Préparatoire (collège) | 7ème → 9ème année de base |
| Secondaire | 1ère année secondaire (tronc commun); 2ème: Lettres, Sciences, Économie et services, Technologies de l'informatique; 3ème/4ème: Lettres, Mathématiques, Sciences expérimentales, Sciences techniques, Sciences de l'informatique, Économie et gestion, Sport |

Subjects and coefficients are part of the catalog but are **used in R2**; F-101 copies only levels and sections.

## Data
Catalog (no tenant): `CatalogCycle`, `CatalogLevel`, `CatalogSection`, `catalogVersion`.
Tenant-owned: `Establishment`, `AcademicYear`, `Term`, `OfferedLevel(levelRef, sectionRef, labelFr, labelAr, active)`, `SchoolClass(name, capacity, active)`, `Service(nameFr, nameAr, type, active)`, `SetupProgress(step, completedAt)`.

## Out of scope
Prices and fee plans (F-104), staff invitations (F-107), subjects & coefficients (R2), yearly rollover (F-108), timetables.

## Decisions
1. Step 2 asks "Same director and receipt book for all cycles?" — yes (default) creates one establishment with several cycles; no creates one establishment per cycle.
2. Preschool-only customers are supported with levels by age only; no preschool-specific features in R1.
