# F-109 — Excel import: students and families

- **Release:** R1
- **Status:** version 2, **approved** with its screens and decisions (2026-12-22), rewritten from a real school file; design approved the same day. Implemented on `feature/f-109-excel-import`. Version 1 (approved 2026-12-03) is in the git history.
- **Depends on:** F-102 (families, students), F-103 (enrollment)
- **Modules:** `student`; reading of `.xlsx` in `shared` (reused by F-110)
- **Roles:** `OWNER`, `DIRECTOR`, `SECRETARY`
- **Screens:** `docs/design/F-109-excel-import/index-v2.html`

## Why
Typing hundreds of students is the main obstacle for a new school. Schools already have a list, but it is a working sheet, not a clean table.

## What the real file taught us
One sheet, right to left, in Arabic, about 190 rows. Only counts were taken from it; no personal data is kept in this repository.

| Fact | Consequence |
|---|---|
| 141 students; about 40 other rows are month titles, totals and notes | Rows that are not students are recognized and left out, and the user can see them |
| First and last name in **one** cell: `الاسم و اللقب` | MySchool splits it: first name, father's first name, family name |
| 119 names split safely; 22 are uncertain (4 plain words, or 2) | The user checks those 22 on the screen |
| 36 students without a phone | See decision 2 |
| 44 cells hold two or three phones (`99999999/99999999`) | See decision 3 |
| 81 phones, 24 of them shared by several children, who then have the same father's and family name | Same phone = same family |
| 13 students without a sex, 2 without an address | Imported; "À compléter" |
| No level, no class, no birth date | See AC-9 |
| Monthly payments in the other columns | Ignored, never stored (F-110 is for balances) |

## Acceptance criteria
- **AC-1** The user sends an `.xlsx` (5 MB, 3000 rows at most) for one establishment. Another format, an empty file or one without the name column is refused with a clear message.
- **AC-2** Five columns are read, found by their Arabic header with its spelling variants, wherever they are: `الاسم و اللقب` (required), `العنوان`, `الجنس`, `رقم الهاتف`, and `تاريخ الولادة` (2026-12-29, AC-15). Every other column is ignored and not stored.
- **AC-3** A row is a student when its name cell holds at least two Arabic words and the row is not a title or a total. The others are listed under "Lignes ignorées"; the user can take one back.
- **AC-4** The name is split: last word = family name (with `بن`, `بنت`, `بل`, `عبد`… in front of it), first word = first name (with `عبد`…), between them = father's first name. The original text stays visible.
- **AC-5** A name with four plain words or more, or with two, is "À vérifier". The user edits first name, father and family name on the page. A row without a father's name cannot be saved until it is typed, or the row is left out.
- **AC-6** Sex: `ذكر`, `أنثى` and `أنثي`. Phones follow F-102; an unreadable one is shown to be corrected.
- **AC-7** Rows with the same first phone form a family: father (main guardian) = father's first name + family name, with that phone and the address. The user can separate them. Without a phone, a student with the same father's and family name as another row is proposed for that family, never joined silently.
- **AC-8** A phone already in MySchool: the student joins that family, whose data does not change. A student with the same Arabic name already in that family, or without phone the same full name in the establishment, is a possible duplicate: left out unless the user ticks it.
- **AC-9** The user can choose one level and class for the whole file. Otherwise the students are "non inscrits cette année" and are placed from the class pages (F-103), up to 100 at a time.
- **AC-10** Any row can be left out. "Enregistrer" saves everything or nothing, with the next matricules, and is audited.
- **AC-11** The report shows students, new families, completed families and missing phones. Imports are listed with their date and author.
- **AC-12** An import can be undone while none of its records was changed or used since (class, payment, edit); otherwise the reason is shown.
- **AC-13** Users import only where they may register students; tenant and establishment isolation are tested. Neither the file nor its rows are stored on the server before the user saves. No row content in logs.
- **AC-14** 3000 rows are checked in less than 10 seconds and saved in less than 30.
- **AC-15** (2026-12-29, IMP-008) The birth date is optional, in the file and in the model to download. A date of Excel or a text with the day first (`05/09/2018`) is read; anything else, a day that does not exist, a date in the future or more than 30 years ago is shown to correct or to empty, and blocks the save of its row.

## Decisions (approved 2026-12-22)
1. **Order of the name:** first name, father, family name. Recommended: 16 of the 24 families with a shared phone have both the second and the last word in common.
2. **Student without a phone:** import anyway and show "Téléphone manquant" in "À compléter". Recommended, because a quarter of the school would be left out otherwise. It relaxes, **for imports only**, the rule of F-102 that the main guardian has a phone.
3. **Second phone:** keep it as "2ème téléphone" of the father (new field on every guardian, also found by the search and the known-family check). A third number is shown and not stored.
4. **Errors are corrected on the page**, not by sending the file again: the name has to be split there anyway.

## Out of scope
French names, classes per row, several sheets, `.csv`, payments and balances (F-110), photos.

## Design (Gate 2, approved 2026-12-22)

### Flow
`preview` reads the file and answers with the rows; the corrections stay in the browser tab; `create` checks everything again and saves it in one transaction. No draft of children's data exists on the server. Closing the tab loses the corrections; a refresh does not (`sessionStorage`, as for the registration form, cleared on save and logout).

### Tables (one new migration)
- `student_import`: tenant, establishment, file name, the four counts, `undone_at`, `undone_by`, audit columns. RLS like every tenant table.
- `family.import_id`, `student.import_id`: nullable composite foreign keys, for the undo.
- `guardian.second_phone`: E.164, not unique, indexed for the lookup.
- `ck_guardian_primary_phone` is dropped: the service still requires the phone everywhere except in the import. Editing an imported guardian without a phone stays possible; clearing an existing phone does not.

### API
| Operation | Path under `/establishments/{id}` | Roles |
|---|---|---|
| `previewStudentImport` | `POST /student-import-previews` (multipart) | OWNER, DIRECTOR, SECRETARY |
| `createStudentImport` | `POST /student-imports` | OWNER, DIRECTOR, SECRETARY |
| `listStudentImports` | `GET /student-imports` | OWNER, DIRECTOR, SECRETARY |
| `undoStudentImport` | `POST /student-imports/{id}/undo` | OWNER, DIRECTOR (as for deleting a student) |

`secondPhone` is added to guardians everywhere; `PHONE` to the document gaps, so "À compléter" counts these students.

### Rules worth noting
- The client groups the rows into families and sends the groups; the server refuses the same phone in two new families.
- Separated families cannot share a first phone (F-102 AC-9): the phone stays with the first one, the other becomes "sans téléphone".
- Two people importing the same file: the second one gets `409 import.changed` for the phones and students that now exist.
- Undo locks the students, then refuses if any version changed, if one was placed in a class or has a new brother or sister, or if another table refers to it. An enrollment made by the import itself is removed with it.
- Audit: `studentImport.created` / `undone` plus the usual `student.created`, `family.created`, so that each file has its history.
- Matricules are reserved in one block under the numbering lock.

### Reading the file
`fastexcel-reader` (ADR-0016), in `shared.excel`: first visible sheet, values only, never formulas or links. Limits: 5 MB, 50 MB unzipped, 3000 rows, 100 columns.

### Tests
A generated workbook with the same traits as the real one and invented names; the split rules as a table of cases; wrong files (not a zip, zip bomb, no header, 3001 rows); isolation of each operation; two concurrent imports; undo after each kind of change; 3000 rows within AC-14.
