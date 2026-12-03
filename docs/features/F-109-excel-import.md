# F-109 — Excel import: families & students

- **Release:** R1
- **Status:** approved (2026-12-03)
- **Depends on:** F-101 (classes), F-102 (families/students), F-103 (enrollment)
- **Modules:** `student` (+ import engine in `shared`, reused by F-110 opening balances)
- **Roles:** `OWNER`, `DIRECTOR`, `SECRETARY`

## Why
Schools arrive with hundreds of students in Excel. Typing them is the #1 onboarding blocker. The import must be forgiving (messy data, mixed FR/AR) but never silently create bad data.

## User stories
- As a secretary, I download a template in FR/AR, fill it (or paste from my existing file), and upload it.
- As a secretary, I see a preview with every problem per row before anything is saved.
- As a secretary, I check how rows were grouped into families before confirming.
- As a secretary, I get a report of what was created.

## Template (one row per student)
`Matricule` (optional) · `Nom` · `Prénom` · `اللقب` · `الاسم` · `Date de naissance` · `Sexe` · `Niveau` · `Section` · `Classe` · `Code famille` (optional) · `Tuteur 1: nom, lien, téléphone, email` · `Tuteur 2: nom, lien, téléphone, email` · `Remarques`.
Headers in FR and AR; a "Listes" sheet holds valid values for Niveau/Section/Classe of the chosen establishment.

## Acceptance criteria
- **AC-1** The user downloads a template `.xlsx` generated for the chosen establishment and academic year (valid levels/classes included as dropdowns).
- **AC-2** Upload accepts `.xlsx` and `.csv` (UTF-8), up to 3000 rows / 5 MB; otherwise a clear error.
- **AC-3** Columns are matched by header (FR, AR, or close variants); unmatched required columns can be mapped manually in a mapping step.
- **AC-4** Each row is validated and classified **OK / Warning / Error**:
  - Error: missing last name or first name (FR or AR), unknown class, invalid date, no guardian phone.
  - Warning: missing AR name, missing birth date, class over capacity, possible duplicate (same names + birth date already in the organization).
- **AC-5** Normalization: phones to `+216XXXXXXXX` (8 digits, accepts spaces, `00216`, `+216`); dates `dd/MM/yyyy`, `dd-MM-yyyy`, `yyyy-MM-dd` and Excel serial dates; names trimmed, FR names capitalized; Arabic text kept as-is.
- **AC-6** Family grouping: same `Code famille` → same family; otherwise same guardian-1 phone → same family; also matched against existing families of the organization by phone. Preview shows each family with its children and guardians; the user can split/merge before confirming.
- **AC-7** Preview lists errors per row and cell; the user can exclude rows or download the file annotated with errors, fix it and re-upload.
- **AC-8** Confirm is allowed only when no non-excluded row is in error. Import is atomic: all accepted rows are saved or none.
- **AC-9** On confirm, the system creates families, guardians, students (matricule generated if empty, unique per organization) and enrollments into the given classes for the current academic year.
- **AC-10** The result report shows counts (families, students, guardians created/linked, rows excluded) and is kept as an `ImportBatch` in history.
- **AC-11** An import batch can be **undone** while none of its records is referenced by later data (payment, subscription, edit); otherwise undo is disabled with the reason.
- **AC-12** Users only import into establishments they have access to; tenant isolation test on batches and created records.
- **AC-13** Uploaded files are deleted after 30 days; no row content is written to logs.

## Business rules
- Matching an existing guardian by phone links, never overwrites, their stored data (differences shown as warnings).
- Duplicate students (warning) are imported only if the user explicitly ticks them.
- The import engine (parse → map → validate → preview → commit → undo) is generic: F-110 opening balances reuses it with another row definition.

## Data
`ImportBatch(id, tenantId, establishmentId, type, fileName, status[PREVIEW|COMMITTED|UNDONE|EXPIRED], createdBy, counts)`, `ImportRow(batchId, rowNumber, rawData jsonb, normalized jsonb, status, messages jsonb, createdEntityIds)`.

## UI
Stepper: Upload → Column mapping (only if needed) → Preview (tabs: Errors / Warnings / OK / Families) → Confirm → Report. Import history page with undo.

## Out of scope
Importing payments/balances (F-110), staff import, photos, continuous sync with another software.

## Decisions
1. No CIN at import (sensitive PII; collected only when a feature needs it).

## Open questions
1. **Action (owner of the product):** get 1–2 real Excel files from target schools before implementation, to tune header matching (AC-3) and maybe add a column preset for a common existing software.
