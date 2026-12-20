# F-102 — Families, students & guardians (bilingual)

- **Release:** R1 "Inscriptions & Paiements"
- **Status:** approved (2026-12-19), with every open-question recommendation (Q1–Q11); Q7 (INPDP legal review) stays open as a pre-sales action
- **Modules:** `student` (new: families, guardians, students, matricule numbering); `shared` (audit actions, read-audit helper); `platform` (implements the `ActiveStudentCounts` SPI of F-004 from `student`); frontend: Élèves / Familles pages, Settings "Matricules"
- **Builds on:** F-002 (tenancy, roles), F-004 (audit log, plan limit `planMaxStudents`), F-006 (staff vs family accounts), F-101 (establishments) — ADR-0002, ADR-0005, ADR-0010, ADR-0013, ADR-0014
- **Feeds:** F-109 (import writes exactly these records and rules, see "Alignment with F-109"), F-103 (enrollment), F-104 (sibling discount works on families), F-105 (receipts print the family's primary guardian), F-301 (parent accounts will be linked to guardian records)
- **Folds in from F-005:** the audit of access and changes to **student, guardian and family** data (writing the events + a per-record history). Payment-data audit, the organization-wide audit page and retention stay in F-005.
- **Roles:** `OWNER` (all establishments), `DIRECTOR` and `SECRETARY` (their establishment(s)), `ACCOUNTANT` (read-only, see Open question 3). `TEACHER`, `PARENT`, `STUDENT`: no access in F-102.
- **Mockups:** requested. The UI section below lists needs and states only; layouts come from the ux-designer in `docs/design/F-102-families-students/` after this spec is approved.

## Why
An owner who signs up mid-year has to get every child and every parent phone number into MySchool before anything else works: enrollment (F-103), fees (F-104), payments and receipts (F-105), unpaid follow-up (F-106). The secretary types new registrations every day and answers "is my child registered?" calls. She needs one place to find a child by name (French or Arabic), matricule or a parent's phone, see the siblings and the parents, and register a new child in under two minutes without creating duplicates. The family is the billing account: one parent pays for all the children, so siblings must be linked from day one. These are data of minors, so every access to a child's file is traced.

## User stories
- As a **secretary**, I register a new child with their parents in one form, so the family exists and can be billed.
- As a **secretary**, when I type a parent's phone that is already known, I am offered to add the child to that family, so siblings are linked and no duplicate family is created.
- As a **secretary**, I find a student by name in French or Arabic, by matricule or by a parent's phone, so I answer a phone call in seconds.
- As a **secretary**, I correct a name, a birth date or a phone number, and I archive a child who left the school, so the lists stay right.
- As a **director**, I see only the students of my establishment, and I can see that a child has siblings in another establishment of the organization.
- As an **owner**, I see all students of all my establishments, I choose how matricules look, and I can see who opened or changed a child's file.
- As an **accountant**, I look up a family and its guardians' phones to follow up payments, without changing them.
- As an **owner**, I want names in French **and** Arabic stored once, so every later document (receipts, certificates, bulletins) prints them correctly.

## Concepts and decisions taken in this spec
| Topic | Decision | Why |
|---|---|---|
| Family | Organization-level billing account (ADR-0005). It has no name of its own: it is shown as "Famille {last name of the primary guardian}". A family is always created **with its first student**. | Fewer fields; no empty families to clean up; matches F-109 (one row = one student). |
| Guardian | A **record**, not an account (parent logins are F-301). Belongs to one family. 1 to 4 guardians per family, exactly one **primary** guardian. | The primary guardian is the payer printed on receipts and the SMS target in R3. |
| Relationship | Stored on the guardian, for the whole family (Père, Mère, Tuteur légal, Grand-parent, Autre). | Blended families (stepfather of one child, father of another) are rare; per-child relationships are out of scope. |
| Guardian phone | E.164, **unique per organization** across all guardians (Open question 4). The primary guardian must have one. | A phone identifies a family for the secretary, for F-109 grouping, for SMS (F-302) and for parent login by phone (ADR-0003, R3). |
| Student scope | Each student has one **establishment** (where the file is kept, set at creation). Scoped roles see only students of their establishment(s). Enrollment (F-103) happens in that establishment. | ADR-0014 needs an establishment to scope DIRECTOR/SECRETARY before enrollment exists. |
| Family visibility | A scoped user sees a family when at least one of its students is in their scope. Siblings in another establishment show as **name + establishment only**, no link to their file (Open question 5). | Billing and sibling discounts need to know siblings exist; minimal disclosure otherwise. |
| Guardian who is also staff | Just a guardian record (with their phone). No link to their staff account in F-102. | ADR-0013 allows one account to be staff and parent in the same organization; linking accounts to guardian records is F-301. A staff discount flag belongs to F-104. |
| Identifiers | Student: matricule only. Guardian: no CIN. Student: no birth-certificate number, no ministry id, no birth place, no photo (Open question 6). | Minimal collection of minors' data (law 2004-63); same choice as F-109 Decision 1. |
| Deletion | **Archive** is the normal end of life. Hard delete only for records created by mistake and not referenced by anything else. | Keep history for billing and certificates; still allow removing a wrong entry. |
| Read audit | Opening a student or a family **detail** writes a `viewed` event. Lists and searches do not (Open question 2). | Traces who looked at a child's file without flooding the log. |

## Acceptance criteria

### Registration (family + guardians + first student)
- **AC-1** Given a SECRETARY of establishment E1, when she submits a new registration with one guardian (names, relationship, phone) and one student (names, optionally birth date and gender), then a family, the guardian (primary) and the student (establishment E1, status `ACTIVE`, matricule generated) are created **atomically**, and she lands on the student's detail.
- **AC-2** Given a registration with 2 guardians, when it is saved, then both are stored in the same family, the one marked primary is the primary guardian, and exactly one guardian is primary.
- **AC-3** Given a registration, when the primary guardian has no phone, then it is refused with a field error on that phone; a non-primary guardian may have no phone.
- **AC-4** Given a phone typed as `98 123 456`, `0021698123456`, `+216 98 123 456` or `98123456`, when saved, then it is stored as `+21698123456`. Given a foreign number with its country code (`+33 6 12 34 56 78`), then it is stored as `+33612345678`. Given anything else (7 digits, letters), then a field error `phone.invalid`.
- **AC-5** Given a person name (student or guardian), when saved, then each provided script must be complete (last **and** first name), at least one script must be provided, French fields accept Latin letters (accents, apostrophe, hyphen, space) and Arabic fields accept Arabic letters (hyphen, space); otherwise field errors. French names are trimmed, spaces collapsed and capitalized (`ben salah` → `Ben Salah`); Arabic text is trimmed and kept as typed.
- **AC-6** Given a student or guardian with only one script filled, when saved, then it is accepted and the record shows the warning "Nom arabe manquant" (or "Nom français manquant"), which says it is needed for official documents. Same for a missing birth date or gender on a student.
- **AC-7** Given a birth date in the future or more than 30 years ago, when saved, then a field error `student.birthDateOutOfRange` **[VERIFY range with a school]**.

### Duplicates and sibling linking
- **AC-8** Given a guardian phone already used by a guardian of family F in the organization, when the secretary types it in a new registration, then before saving she sees "Ce numéro appartient à la Famille X" with the children of F visible to her, and the action "Ajouter l'élève à cette famille". Choosing it switches the form to "new student in family F" (guardian fields become read-only, taken from F).
- **AC-9** Given the same situation, when she saves anyway as a new family, then it is refused with `409 guardian.phoneInUse` and no record is created (phones are unique, Open question 4).
- **AC-10** Given an existing student in the organization with the same normalized last + first name (in either script) and the same birth date, when a new student is saved, then the response is `409 student.possibleDuplicate` listing the matching students (matricule, names, establishment), and the student is created only if the request is repeated with `confirmDuplicate = true`. Name normalization: case, accents, spaces and hyphens ignored; Arabic alef/hamza variants, final ta marbuta/ha and alef maqsura/ya folded **[VERIFY rule with an Arabic-speaking reviewer]**.
- **AC-11** Given a family F with at least one student in my scope, when I use "Ajouter un frère / une sœur", then a new student is created in F, in an establishment I have access to (default: the sibling's establishment when it is in my scope), with a new matricule.
- **AC-12** Given a student S in family F1, when an OWNER or DIRECTOR moves S to family F2 (correction of a wrong grouping), then S belongs to F2, F1 keeps its other students, and a family left with no student remains (it may carry billing history later) and can be deleted under AC-23.

### Guardians
- **AC-13** Given a family, when a user with write access adds a guardian, then it is created in the family; a 5th guardian is refused with `409 family.guardianLimit`.
- **AC-14** Given a family, when another guardian is made primary, then the previous primary loses the flag in the same transaction; the new primary must have a phone.
- **AC-15** Given a guardian who is the only guardian, or the primary guardian, when someone tries to remove them, then it is refused (`409 guardian.cannotRemovePrimary`); otherwise the guardian is deleted (guardians are not archived) and the removal is audited.
- **AC-16** Given a guardian's phone is changed to a phone used by another guardian of the organization, then `409 guardian.phoneInUse`.

### Search and lists
- **AC-17** Given students in E1 and E2, when a DIRECTOR or SECRETARY of E1 opens the student list, then only E1 students appear; an OWNER sees both with an establishment filter. The list is paginated (default 25 per page), sorted by last name in the current UI language.
- **AC-18** Given the search box, when I type at least 2 characters, then it matches: student last/first name in FR or AR (normalized as AC-10, prefix of any word), matricule (prefix, case-insensitive), or guardian phone (at least 4 consecutive digits anywhere in the stored number). Results respect AC-17.
- **AC-19** The list shows active students by default; a status filter shows archived or all. Each row shows matricule, name in the UI language (falls back to the other script, visibly marked), the other-script name, establishment (OWNER only, or users with ≥ 2 establishments), primary guardian phone, and a warning marker when the record is incomplete for documents (AC-6).
- **AC-20** Given the family list (Familles), when I search by guardian name (FR/AR) or phone, then I see families visible to me (scope rule above) with the primary guardian, phone and number of active children.

### Edit, archive, delete
- **AC-21** Given a student or guardian, when a user with write access edits it, then validations AC-3…AC-7 apply and optimistic locking returns `409 resource.conflict` on a stale `version` ("Les données ont changé, rechargez").
- **AC-22** Given an active student, when a SECRETARY, DIRECTOR or OWNER archives it with a date and a reason (`LEFT`, `TRANSFERRED`, `OTHER`), then status becomes `ARCHIVED`, the student disappears from the default list, stays searchable with the archived filter, keeps its matricule, and is no longer counted as an active student. An OWNER or DIRECTOR can restore it to `ACTIVE`.
- **AC-23** Given a student (or a family with no student) not referenced by any other record (enrollment, subscription, payment, import batch history is not a reference), when an OWNER or DIRECTOR deletes it, then it is removed with its family when that family has no other student; otherwise `409 student.inUse` (or `family.inUse`) and the UI offers "Archiver". The matricule of a deleted student is never reissued.
- **AC-24** Given an OWNER, when they change a student's establishment (transfer inside the organization), then the student is visible in the new establishment only; F-103 decides what happens to an existing enrollment (blocked in F-102 if the student has a reference that ties it to the old establishment: `409 student.inUse`).

### Matricule
- **AC-25** Given a new student without a matricule, when saved, then the next matricule of the organization is assigned: `{prefix}{number}` with the number zero-padded to the configured width (default: no prefix, width 5 → `00001`), unique per organization, never reused; numbers already taken by manually entered matricules are skipped.
- **AC-26** Given a matricule typed by the user (or imported by F-109), when saved, then it is accepted if it matches `^[A-Za-z0-9/-]{1,20}$` and is unique per organization (case-insensitive), otherwise `409 student.matriculeInUse` or a field error. Only OWNER and DIRECTOR can change an existing matricule.
- **AC-27** Given an OWNER in Settings → Matricules, when they set the prefix (0–6 characters `[A-Z0-9-]`) and the width (4–8), then the next generated matricule uses it and the page shows a preview of the next value; existing matricules are not changed.

### Scope and isolation
- **AC-28** Given a DIRECTOR or SECRETARY of E1, when they request a student of E2 (detail, edit, archive, history) by id, then `404 student.notFound`, as for an id of another tenant. When they open a family that has children in E1 and E2, then they see the E2 children as name + establishment only (no matricule, birth date or link).
- **AC-29** Tenant isolation: every new table is tenant-owned with RLS; owner B can read or write nothing of A by id, by search or by phone lookup (AC-8 never reveals a family of another organization).
- **AC-30** Given an ACCOUNTANT (if Open question 3 is accepted), when they open students, families or guardians, then they can read lists and details in their scope and every write returns `403 auth.forbidden`; the UI shows no write action. Given a TEACHER, PARENT or STUDENT, every F-102 endpoint returns `403`.

### Audit of minors' data (folded in from F-005)
- **AC-31** Every create, update, archive, restore, delete, move to another family and establishment change of a student, and every create, update and delete of a guardian or family, writes an audit event in the same transaction (ADR-0010): actor, tenant, action, target type and id, outcome. Failed writes write `error`/`denied` events that survive the rollback. **No names, phones, birth dates or matricules in audit rows** (ids and codes only).
- **AC-32** Opening a student detail writes `student.viewed`; opening a family detail writes `family.viewed`. Lists, searches and the duplicate/phone checks write nothing (Open question 2).
- **AC-33** Given an OWNER (or a DIRECTOR for a student of their establishment), when they open the "Historique" of a student or family, then they see its events newest first: date and time, who (staff display name, resolved at display time), what (action label in FR/AR); paginated. SECRETARY and ACCOUNTANT do not see it.
- **AC-34** Logs contain no student or guardian personal data (names, phones, birth dates, matricules, notes, search terms); a test scans the log output of the feature's ITs.

### Language and display
- **AC-35** Every screen works in FR and AR (RTL). Name fields of each script keep their own direction (`dir="ltr"` for French, `dir="rtl"` for Arabic) whatever the UI language; phone and matricule display left-to-right. Dates follow the app's existing locale convention.
- **AC-36** Given the organization has more active students than `planMaxStudents`, when an OWNER opens the student list, then a non-blocking notice says the plan limit is exceeded; creation is never blocked (F-004: soft limit). The `ActiveStudentCounts` SPI returns the number of `ACTIVE` students.

## Business rules
1. **Required on a student:** a complete name in at least one script (AC-5), the family, the establishment. Optional with "incomplete" warning: the other script, birth date, gender. Optional, no warning: notes.
2. **Required on a guardian:** a complete name in at least one script, relationship. Phone required for the primary guardian. Optional: email (lowercased, format checked), the other script.
3. **Family:** 1–4 guardians, exactly one primary; 0..n students (0 only after moves/archives). Optional household address (one free-text field, ≤ 300 chars). No family name field.
4. **Gender:** `MALE` / `FEMALE`. Kept because Arabic documents agree with it ("التلميذ / التلميذة", "né / née") and F-109 imports it.
5. **Notes:** ≤ 500 characters on a student. The form says "Pas d'informations médicales" because health data is sensitive data under law 2004-63 **[VERIFY with counsel]**; medical/allergy fields are out of scope.
6. **Phones:** stored E.164. Tunisian input: 8 digits, optionally prefixed by `+216`/`00216`, spaces/dots/dashes ignored. Which leading digits are valid mobiles/landlines in Tunisia is **[VERIFY]** and not enforced (any 8 digits accepted). Foreign numbers accepted only with an explicit country code (parents abroad).
7. **Uniqueness:** matricule per organization (case-insensitive, deleted ones included); guardian phone per organization (all guardians, whatever their children's status). No uniqueness on names.
8. **Matricule format:** organization setting (prefix + width), one sequence per organization (ADR-0005). Gaps are allowed (a failed or deleted creation consumes a number). Official ministry student identifiers are not matricules **[VERIFY whether private schools must record the ministry's unique student id; if yes, a separate optional field later]**.
9. **Archiving** a student does not archive the family or its guardians (the family may still owe money). A family has no status of its own in F-102: it is "active" when it has at least one active student (derived, for lists).
10. **Write access:** OWNER (all), DIRECTOR and SECRETARY (their establishments). Matricule change, restore, move to another family, delete: OWNER and DIRECTOR. Establishment change: OWNER only. Settings → Matricules: OWNER only.
11. **Family-level edits** (guardians, address) by a scoped user are allowed when the family has at least one student in their scope, even if it also has children elsewhere (one billing account, one set of parents).
12. **Retention and erasure (law 2004-63, INPDP):** F-102 keeps archived records indefinitely and offers deletion only for unreferenced records. The school is the data controller; MySchool processes on its behalf. The required consent of the guardian for processing a minor's data, the retention period of student files after they leave, and the right to erasure vs. schools' archive obligations are **[VERIFY with counsel]** before the first customer goes live; anonymization of old archived records is out of scope (F-005 retention). Open question 7.
13. **No export** of students or guardians in F-102 (no CSV/Excel/PDF). Lists are not printable as documents.
14. **Plan limit:** soft (F-004). Counted: `ACTIVE` students of the organization.

## Data
All tables are tenant-owned (`tenant_id`, Hibernate `@TenantId`, RLS `ENABLE` + `FORCE`), with audit columns and `version`, and composite tenant foreign keys (ADR-0014). Module `student`. The architect designs types, indexes and the search/normalization columns.

| Entity | Fields | PII |
|---|---|---|
| `Family` | id, `addressText?`, `primaryGuardianId` | address: yes |
| `Guardian` | id, familyId, `lastNameFr?`, `firstNameFr?`, `lastNameAr?`, `firstNameAr?`, `relationship` (`FATHER`, `MOTHER`, `LEGAL_GUARDIAN`, `GRANDPARENT`, `OTHER`), `phone?` (E.164, unique per tenant), `email?`, `primary` | names, phone, email: yes (adult) |
| `Student` | id, familyId, establishmentId, `matricule` (unique per tenant), `lastNameFr?`, `firstNameFr?`, `lastNameAr?`, `firstNameAr?`, `birthDate?`, `gender?`, `notes?`, `status` (`ACTIVE`, `ARCHIVED`), `archivedOn?`, `archiveReason?` (`LEFT`, `TRANSFERRED`, `OTHER`) | **minor**: all except ids/status |
| `StudentNumbering` | one per tenant: `prefix`, `width`, `nextNumber` | no |

- Bilingual: person names FR + AR (non-negotiable 4), each script optional individually, at least one complete.
- Audit actions (owned by `student`): `student.created|updated|archived|restored|deleted|movedFamily|establishmentChanged|viewed`, `guardian.created|updated|deleted`, `family.created|updated|deleted|viewed`, `studentNumbering.updated`. Target types `STUDENT`, `GUARDIAN`, `FAMILY`, `ORGANIZATION`.
- F-005 tenant read policy on `audit_event`: F-102 needs the tenant to read events **of its own tenant, for one target**, through the history endpoint only (ADR-0010 §2 anticipated this policy). Architect: ADR-0010 amendment if needed.
- No change to `app_user` or `membership`. Glossary updated with the new terms.

## API (needs; the architect designs paths, schemas and codes in `openapi.yaml`)
| Need | Roles |
|---|---|
| Create a registration (family + 1–4 guardians + first student), atomic; supports `confirmDuplicate` | OWNER, DIRECTOR, SECRETARY (scope = target establishment) |
| Phone lookup for AC-8: phone → family id + children visible to the caller (no data from outside the caller's scope beyond "name + establishment") | same |
| Duplicate check for AC-10 (also returned as `409` on create) | same |
| List/search students (`q`, `establishmentId`, `status`, page, sort) | OWNER, DIRECTOR, SECRETARY, ACCOUNTANT* |
| Student detail (writes `student.viewed`), update, archive, restore, delete, move to family, change establishment | read: + ACCOUNTANT*; writes per rule 10 |
| List/search families; family detail (writes `family.viewed`); update address | read: + ACCOUNTANT*; write: OWNER, DIRECTOR, SECRETARY |
| Add a student to an existing family (sibling) | OWNER, DIRECTOR, SECRETARY |
| Guardians: add, update, set primary, remove | OWNER, DIRECTOR, SECRETARY |
| History of a student / family (audit events for that target) | OWNER, DIRECTOR (own establishment) |
| Matricule settings: read, update | read: OWNER, DIRECTOR; update: OWNER |
| Internal: `StudentApi` for F-103/F-104/F-105/F-109 (find student/family refs, create from import, delete for import undo), `ActiveStudentCounts` implementation | — |

\* ACCOUNTANT per Open question 3.

Points for the architect: students are establishment-scoped but families are organization-level, while ADR-0014 nests establishment-scoped operations under `/establishments/{establishmentId}/…`; decide the path layout and how family endpoints apply the "visible if one child in scope" rule. New problem codes expected: `student.notFound`, `family.notFound`, `guardian.notFound`, `guardian.phoneInUse`, `guardian.cannotRemovePrimary`, `family.guardianLimit`, `student.possibleDuplicate`, `student.matriculeInUse`, `student.inUse`, `family.inUse`, `student.birthDateOutOfRange`, `phone.invalid`.

## UI (needs and states; layouts by the ux-designer)
Sidebar: the existing placeholder `students` ("Élèves" / "التلاميذ") becomes real; add "Familles" / "العائلات" (or a tab inside Élèves — designer's choice). Nav roles: OWNER, DIRECTOR, SECRETARY (+ ACCOUNTANT per Q3).

| Screen | Must allow | States to design |
|---|---|---|
| **Student list** | search (name FR/AR, matricule, phone), filters status + establishment, open a student, "Nouvelle inscription"; columns of AC-19 | first use: no student at all → two calls to action "Nouvelle inscription" and "Importer depuis Excel" (F-109; disabled until built); no result for a search; loading; error with retry; archived filter on; plan-limit notice (AC-36); incomplete-record marker |
| **New registration** | guardians (1–4, primary, relationship, phone, email), student (names FR/AR side by side, birth date, gender, notes, establishment when the user has several, matricule auto or manual for OWNER/DIRECTOR) | phone already known (AC-8) with "add to this family"; possible duplicate student (AC-10) with confirm; field errors (script mismatch, phone); missing-script warnings (AC-6) that do not block; save in progress; conflict/error; fast keyboard entry for the secretary (tab order FR → AR) |
| **Student detail** | identity in both scripts, matricule, establishment, status; family block (guardians with phones, siblings; out-of-scope siblings as name + establishment); actions per role: edit, archive, restore, add sibling, move to another family, change establishment, delete; "Historique" for OWNER/DIRECTOR | active; archived (banner with date and reason, restore); incomplete for documents; read-only (ACCOUNTANT); delete refused → offer archive; not found (404 page, also for other establishments) |
| **Family detail** | guardians (add, edit, make primary, remove), children list, household address, add a sibling, "Historique" | family with no active child; guardian limit reached; cannot remove primary |
| **Family list** | search by guardian name/phone, open family | empty, no result |
| **Archive dialog** | date (default today), reason | validation |
| **Move to family dialog** | search target family by phone/name, confirm | no match |
| **History panel** | events newest first, who/what/when, pagination | no events; loading |
| **Settings → Matricules** (OWNER) | prefix, width, preview of next matricule | saved; invalid input |

Key labels (FR / AR): Élève / التلميذ · Famille / العائلة · Tuteur / الولي · Tuteur principal / الولي الرئيسي · Lien de parenté / صلة القرابة · Matricule / المعرف · Nouvelle inscription / ترسيم جديد **[VERIFY: ترسيم is used for enrollment in the glossary; designer may prefer تسجيل جديد]** · Archiver / أرشفة · Doublon possible / تكرار محتمل · Historique / السجل.

PDF output: none in F-102.

## Alignment with F-109 (approved) — mismatches to resolve
F-109 imports into F-102's records, so F-102's rules win and F-109 must follow. Proposed corrections to F-109 (to apply when F-109 reaches design):
1. **Guardian names are not bilingual or split in the F-109 template** (`Tuteur 1: nom`). F-102 stores last/first name in FR and AR. Proposal: template columns `Tuteur 1 : Nom`, `Prénom`, `اللقب`, `الاسم`, `Lien`, `Téléphone`, `Email` (same for Tuteur 2); a single full-name column is accepted and split on the first space with a warning.
2. **Name requirement wording.** F-109 AC-4 says "Error: missing last name or first name (FR or AR); Warning: missing AR name". F-102: error only if no complete name in any script; warning for the missing script **in either direction** (also missing FR). F-109 AC-4 needs that wording; F-109 also needs the script check of AC-5 (Arabic in a French column is an error).
3. **Foreign phone numbers.** F-109 AC-5 normalizes only to `+216XXXXXXXX`. F-102 accepts foreign numbers given with a country code (`+33…`, `0033…`). F-109 must accept them too.
4. **Phone uniqueness across all guardians.** F-109 groups by guardian-1 phone and matches existing families by phone. With unique phones (Q4), F-109 must also check **guardian 2's** phone against existing guardians and against guardian 1 of other rows, and flag a conflict (same phone, different family code) as an error.
5. **Matricule errors.** F-109 does not list an invalid or duplicate matricule (within the file or against the organization) as an error. Add both to AC-4 with F-102's format (AC-26).
6. **Relationship values.** F-109's free-text `lien` must map to F-102's enum (Père/أب → FATHER, Mère/أم → MOTHER, Tuteur/وصي → LEGAL_GUARDIAN, Grand-père/Grand-mère/جد/جدة → GRANDPARENT, else OTHER with a warning).
7. **Gender values** must map to `MALE`/`FEMALE` (M, G, Garçon, ذكر / F, Fille, أنثى); unknown → warning, left empty.
8. **Notes** (`Remarques`) ≤ 500 characters: longer → error (or truncate with warning; F-109 design decides). No medical data hint in the template.
9. **Birth-date range** (AC-7) is an error in F-109 too.
10. **`Code famille`** stays a grouping key inside the file only: F-102 stores no family code (Open question 8). If the user wants a stored family number, F-109 must match on it as well.
11. **Audit.** Records created by an import write the same `*.created` events (actor = the importing user, `request_id` of the commit); undo writes `*.deleted`. F-102 `viewed` events and history are not "references" that block F-109 undo (AC-11 there).
12. **Establishment.** F-109 imports into one chosen establishment → that is the student's establishment (consistent). A sibling matched by phone may sit in another establishment: the preview must show it as name + establishment only (AC-28).

## Out of scope
- Enrollment into classes and academic years (F-103); class lists and filters by level/class come with it.
- Fee plans, sibling and staff discounts (F-104); payments, receipts, balances (F-105, F-110); a "balance must be zero" rule before archiving.
- Excel import (F-109) and its undo.
- Parent accounts, linking a guardian to a login, parent portal (F-301); SMS (F-302).
- Merging two families in one action (moving students covers it); per-child relationships; custody / pick-up authorizations.
- Photos, CIN, birth place, nationality, ministry student id, medical/allergy data, documents upload.
- Exports and printable lists; registration form PDF ("fiche de renseignements"); certificates (F-206).
- Organization-wide audit page, payment-data audit, audit retention and anonymization (F-005).
- Yearly rollover (F-108).

## Open questions (recommendation first)
1. **Required student fields.** **Recommend:** complete name in one script required; other script, birth date and gender optional with an "incomplete for documents" warning (as F-109). *Alternative:* birth date and gender required in the manual form (better data, but a mid-year onboarding with missing data stalls).
2. **Read-audit granularity.** **Recommend:** audit detail views (`student.viewed`, `family.viewed`), not lists/searches; one event per opening, no de-duplication. *Alternatives:* also audit searches (count only, never the search text) — more noise; or de-duplicate views per user/record per 10 minutes — less volume, less precision.
3. **ACCOUNTANT access.** **Recommend:** read-only on students, families and guardians in their scope (they chase unpaid fees by phone). *Alternative:* families and guardians only, no student detail (stricter minimization, but receipts name the children anyway).
4. **Guardian phone uniqueness.** **Recommend:** unique per organization (one phone = one guardian). Supports F-109 matching, SMS and parent login by phone in R3; two parents sharing one phone enter it on one guardian only. *Alternative:* allow duplicates with a warning — friendlier at entry, but ambiguous for import grouping, SMS and future login.
5. **Siblings in another establishment.** **Recommend:** a scoped user sees their name and establishment only. *Alternatives:* full read of the sibling (simpler, more disclosure) or nothing at all (the secretary cannot explain a family bill).
6. **Identifiers.** **Recommend:** no guardian CIN, no birth-certificate number, no ministry id, no birth place in F-102; add each later only with the feature that needs it (e.g. birth place for certificates F-206) **[VERIFY what an attestation d'inscription must show]**. *Alternative:* collect birth place now to avoid asking families twice.
7. **INPDP before go-live.** **Recommend:** have a Tunisian lawyer confirm, before the first paying school, (a) whether the guardian's consent must be recorded (and if so we add a "consent collected on" date to the family in a small follow-up), (b) the retention period after a student leaves, (c) how erasure requests interact with school archive duties. F-102 ships archive + delete-if-unreferenced only. *Alternative:* add a consent checkbox now without legal confirmation.
8. **Family number.** **Recommend:** no stored family code; families are found by guardian phone/name and children's matricules. *Alternative:* a generated family number (e.g. `F-00042`) shown on receipts and usable by F-109's `Code famille` to match existing families.
9. **Matricule default format.** **Recommend:** no prefix, 5 digits (`00001`), owner may set a prefix such as `OL-` or a year `26`. *Alternative:* year-based by default (`{YY}{NNNN}`, `260001`) with the sequence restarting each year — familiar to some schools, but the year is per establishment (ADR-0005) while the matricule is per organization.
10. **Who can archive.** **Recommend:** SECRETARY can archive (daily task), only OWNER/DIRECTOR can restore and delete. *Alternative:* archive restricted to OWNER/DIRECTOR.
11. **History visibility.** **Recommend:** OWNER for all, DIRECTOR for their establishment's students. *Alternative:* OWNER only.

### Decisions (Gate 1, 2026-12-19)
The user approved the spec and every recommendation above: name in one script required, other script / birth date / gender warn (Q1); detail views audited, lists and searches not (Q2); ACCOUNTANT read-only in scope (Q3); guardian phone unique per organization (Q4); siblings in another establishment show name and establishment only (Q5); no identifier beyond the matricule (Q6); no stored family number (Q8); matricule default no prefix, 5 digits (Q9); SECRETARY archives, OWNER/DIRECTOR restore or delete (Q10); Historique for OWNER (all) and DIRECTOR (own establishments) (Q11). **Q7 stays open:** a Tunisian lawyer reviews consent, retention and erasure (INPDP) before the first paying school.

### Screens approved (Gate 1b, 2026-12-20)
The design in `docs/design/F-102-families-students/` (README + prototype) is approved and binding for frontend-dev and the reviewer, with Q1–Q19 as recommended. Spec additions from its §8: only the OWNER deletes a family with no student (amends AC-23 and rule 10); ACCOUNTANT is establishment-scoped; names ≤ 100 characters; phone search ignores spaces; matricule width is a minimum; the API exposes `allowedActions` per record.
