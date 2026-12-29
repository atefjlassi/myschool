# F-102 — Families, students & guardians (bilingual)

- **Release:** R1 "Inscriptions & Paiements"
- **Status:** approved (2026-12-19), with every open-question recommendation (Q1–Q11); Q7 (INPDP legal review) stays open as a pre-sales action · screens approved (Gate 1b, 2026-12-20) · **design approved (Gate 2, 2026-12-20)**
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
- **AC-18** Given the search box, when I type at least 2 characters, then it matches: student last/first name in FR or AR (normalized as AC-10, prefix of any word), matricule (prefix, case-insensitive), the names of one guardian of the family (same rule as the student's, 2026-12-29, IMP-007), or guardian phone (at least 4 consecutive digits anywhere in the stored number). Results respect AC-17.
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
Sidebar: the existing placeholder `students` ("Élèves" / "التلاميذ") becomes real; add "Familles" / "العائلات" (or a tab inside Élèves — designer's choice). **Since 2026-12-29 (IMP-007) "Familles" is not in the menu:** a button next to the title "Élèves" opens it, with the number of families "À compléter"; "Élèves" stays the current item, and each student row links to its family. Nav roles: OWNER, DIRECTOR, SECRETARY (+ ACCOUNTANT per Q3).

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

### Amendment: lists and home page (UI redesign step 3, approved 2026-12-22)
Screens approved in `docs/design/ui-redesign/`. Contract drafted in `docs/api/openapi.yaml`; additions only, no migration.

- **AC-19a** The student list has four tabs with counts: Actifs, À compléter, Archivés, Tous. "À compléter" = active students missing a name script, the birth date or the gender. Counts follow the search and the filters.
- **AC-19b** Filters: establishment, age group (under 6, 6–11, 12–14, 15–18, 19 and over), gender. A student without a birth date matches no age group. Level and class filters wait for F-103.
- **AC-19c** A row shows the age, never the birth date, and the primary guardian's name next to the phone.
- **AC-20a** The family list has three tabs with counts: Avec élèves actifs, À compléter (active student, and a guardian name missing in one script), Sans élève actif. It can be filtered by establishment.
- **AC-20b** A family row names its active children in the caller's scope. The search also matches the children's names, in the caller's scope only (AC-28: a search never reveals a child of another establishment).
- **AC-37** Home shows active students, families with active students, classes of the current school year, incomplete files, the latest 5 registrations and the first 3 incomplete files, all within the caller's scope. "Nouvelle inscription" is hidden for an ACCOUNTANT.

## Design

Architect, 2026-12-20. Status: **draft for Gate 2**. Contract changes go into `docs/api/openapi.yaml` after Gate 2 (§9). Two ADR amendments are proposed (Gate 2 Q1, Q2); nothing is written to `docs/adr/` before approval. Every **[VERIFY]** must be proven by its named test or checked by the named person before merge. The approved UX design (`docs/design/F-102-families-students/`) binds §10.

### 1. Module placement and dependencies (ADR-0001)

| Module | Owns in F-102 | Public API added (root package) |
|---|---|---|
| `student` | `family`, `guardian`, `student`, `student_numbering`, `used_matricule`; registration, search, lifecycle, guardians, matricules, Historique endpoints; implementation of `platform.ActiveStudentCounts` | `StudentApi`, `StudentRef`, `FamilyRef`, `GuardianRef`, `PersonNames`, `StudentStatus`, `Gender`, `GuardianRelationship`, `ArchiveReason`, `StudentAuditActions` (action codes, for F-109 undo) |
| `shared` | `audit_event` tenant read path (§7), `PhoneNumbers` (normalization, §4.1), `ReferenceProbe` (§6.9), `Ids.uuidV7()` (extracted from `AuditLog`) | `AuditQuery.forTarget(...)`, `AuditTarget`, `AuditEntry.context(type, id)`; `shared.text.PhoneNumbers`; `shared.persistence.ReferenceProbe` |
| `identity` | display names and current roles of staff for the Historique; accessible establishments in `/me` | `StaffDirectory` (`describe(Collection<UUID> userIds) → Map<UUID, StaffMember(displayName, Set<Role> roles)>`, current tenant only), `StaffMember` |
| `platform` | none (reads only) | unchanged: `EstablishmentApi`, `OrganizationApi.findPlan/findStatus`, SPI `ActiveStudentCounts` |

**Dependencies** (`package-info.java`, `ModularityTest`):
| Module | `allowedDependencies` |
|---|---|
| `student` | `platform`, `identity`, `shared` (new) |
| `identity` | `platform`, `shared` (unchanged) |

No cycle: `identity` never references `student`. F-103 (enrollment, same module), F-104/F-105 (`finance → student`) and F-109 (`student`) build on `StudentApi`.

**Why `student → identity`:** AC-33 shows the staff display name "resolved at display time"; names live in `app_user` (identity). `StaffDirectory.describe` returns only users that have (or had) a membership row in the **current tenant** (any status), so it cannot be used to resolve an arbitrary account; an unknown id gives no entry and the UI shows "Ancien membre du personnel" (design G11). Its native query on `membership` filters `tenant_id` (backend rule). Roles are the **current** ones (Gate 2 Q3).

**SPI implemented:** `student.internal.service.ActiveStudentCountsProvider implements platform.ActiveStudentCounts` (§8). `OrganizationAdminService` already resolves it through `ObjectProvider`, so the console's count stops being 0 without a platform change.

**Events:** none published. Every write is a synchronous user action inside `student`. Deletions are protected by foreign keys and `ReferenceProbe` (§6.9), not by events. `StudentArchived`/`StudentDeleted` are added when a listener exists (F-103/F-104), as F-101 did for `SetupCompleted`.

**`StudentApi` (prose, no code):** for the current tenant only (Hibernate tenant filter + RLS), no scope check (callers check scope themselves, as with `EstablishmentApi`).
- `findStudent(id) → Optional<StudentRef>` (id, familyId, establishmentId, matricule, names, birthDate, gender, status) — F-103, F-105, F-206.
- `findFamily(id) → Optional<FamilyRef>` (id, studentIds, primary `GuardianRef` with names FR/AR + phone) — F-104 sibling discount, F-105 receipt payer.
- `lockStudentForUpdate(id)` — F-103 enrollment serialization.
- F-109 entry points: `normalizePhone`, `findFamilyByGuardianPhone(phone)`, `findPossibleDuplicates(List<DuplicateProbe>)` (batch), `register(ImportRegistration)` (same validation, numbering and audit as the API, inside the caller's transaction), `deleteImported(Set<UUID> studentIds, Set<UUID> familyIds, Set<UUID> guardianIds)` (undo, §12). These exist only when F-109 is built; F-102 ships the first three because they back its own endpoints.

### 2. Establishment scope for students and families (ADR-0014 amendment, Gate 2 Q1)

**The tension.** ADR-0014 §1 nests establishment-scoped operations under `/establishments/{establishmentId}/…`, checks the path with `@establishmentAccess.can(#establishmentId, …)` and answers `403` for another establishment. F-102 differs in three ways:
1. A student's establishment is a **mutable attribute** (AC-24); a path containing it would change, and search results across establishments (OWNER) would need the establishment in every link.
2. A family has **no establishment**: its visibility is **derived** from its students (spec "Family visibility").
3. AC-28 requires `404 student.notFound` for another establishment's student (no existence oracle), where ADR-0014's path check gives `403`.

**Resolution: record-scoped resources (proposed ADR-0014 §1b).**
- Students and families use **flat paths** (`/api/v1/students/{studentId}`, `/api/v1/families/{familyId}/…`). The scope is applied **in the query** that loads the record, never after it: `StudentAccess.loadReadable(id)` runs `… WHERE s.id = :id AND (:all OR s.establishment_id IN (:scope))`. Out of scope, or another tenant, or nonexistent → `404 <entity>.notFound` (one code path, so no timing or code difference).
- **Read scope** = `establishmentAccess.scope('OWNER','DIRECTOR','SECRETARY','ACCOUNTANT')`; **write scope** = `scope(<the operation's write roles>)`. Writes load with the read scope (404 if invisible), then check the write scope on the same record (`403 auth.forbidden` if visible but not writable, e.g. an ACCOUNTANT or a user who is SECRETARY of E1 and ACCOUNTANT of E2 writing an E2 student).
- **Family scope (derived):** a family is visible when `scope = ALL` **or** `EXISTS (student s WHERE s.tenant_id = f.tenant_id AND s.family_id = f.id AND s.establishment_id IN (:scope))`, archived students included (a family whose only child is archived must stay reachable for billing). A family with **no student** is therefore visible only to organization-wide roles (Gate 2 Q5). Family-level writes (address, guardians) need the same rule with the write scope (rule 11).
- **Projection of out-of-scope students** (AC-28, design Q5): wherever a student outside the caller's read scope appears next to a visible one (siblings, family children, phone lookup, duplicate matches), the API returns `RelatedStudent { inScope: false, names (4 fields), establishment }` and **no** id, matricule, birth date, gender, status or notes. The projection is built in one place (`StudentProjection`), unit-tested.
- **Establishment in a request body** (registration `student.establishmentId`, sibling creation, establishment change): checked in the service with `establishmentAccess.can(id, <write roles>)`; out of scope → `403 auth.forbidden`; unknown in the tenant → `400` field error `…establishmentId` / `validation.invalid`.
- **Filter by establishment** (student list): the query parameter is named `establishment` (not `establishmentId`, which `EstablishmentScopedEndpointArchTest` reserves for path-scoped checks). The effective filter is `scope ∩ {establishment}`: an out-of-scope value returns an **empty page**, not an error (nothing leaks, nothing to audit).
- **Contract marker:** each record-scoped operation carries `x-record-scope: STUDENT` or `x-record-scope: FAMILY`. `RecordScopeSecurityIT` (§11) is driven by that marker, like `EstablishmentScopeSecurityIT` is by `x-establishment-scoped`. One deliberate exception, documented in the contract: `POST /families/{familyId}/students` (add a sibling) requires the family to **exist in the tenant**, not to be visible, because AC-8 lets a secretary attach a child to a family found by phone whose children are all in another establishment (Gate 2 Q6). Its scope gate is the target establishment in the body.
- RLS stays tenant-only (ADR-0014 §1). Composite FKs (§3) keep references inside the tenant.

### 3. Schema (module `student`; all tenant-owned)

Conventions (F-002 §3, F-101 §3): ids UUIDv7 (`DEFAULT uuidv7()`; Hibernate `@UuidGenerator(VERSION_7)`); `TIMESTAMPTZ`; enums `VARCHAR` + `CHECK`; every table has `tenant_id`, audit columns, `version`, extends `TenantAwareEntity`, RLS `ENABLE` + `FORCE` with the ADR-0009 `tenant_isolation` policy (`RlsCoverageIT` picks them up automatically); every FK between tenant tables is composite with `tenant_id` (`CompositeTenantFkIT`). No money, no marks. **No `establishment_id` on `family` and `guardian`**: they are organization-level (ADR-0005 §3); this is the documented exception to "usually `establishment_id`".

#### 3.1 `family`
| Column | Type | Null | Notes |
|---|---|---|---|
| `id`, `tenant_id` | UUID | no | `tenant_id` FK → `organization(id)` |
| `address_text` | VARCHAR(300) | yes | household address, free text; **PII**; trimmed, empty → null |
| audit + `version` | | | `version` is bumped by every family-level write, including guardian writes (§6.8) |

- `UNIQUE (tenant_id, id)` (target of composite FKs; F-104/F-105 will reference it).
- No status (rule 9: "active" is derived from students), no name (shown as "Famille {primary guardian last name}"), no family code (Q8).

#### 3.2 `guardian`
| Column | Type | Null | Notes |
|---|---|---|---|
| `id`, `tenant_id`, `family_id` | UUID | no | FK `(tenant_id, family_id)` → `family (tenant_id, id)` **`ON DELETE CASCADE`** (guardians belong to the family aggregate) |
| `last_name_fr`, `first_name_fr`, `last_name_ar`, `first_name_ar` | VARCHAR(100) | yes | **PII (adult)**; stored as normalized for display (§4.2) |
| `relationship` | VARCHAR(20) | no | `CHECK IN ('FATHER','MOTHER','LEGAL_GUARDIAN','GRANDPARENT','OTHER')` |
| `phone` | VARCHAR(16) | yes | E.164, `CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')` (same as `organization.phone`); **PII** |
| `email` | VARCHAR(254) | yes | lowercase, `CHECK (email = lower(email))`; **PII** |
| `is_primary` | BOOLEAN | no | default false |
| `search_text` | VARCHAR(600) | no | normalized words of the four names (§4.3) |
| `sort_key_fr`, `sort_key_ar` | VARCHAR(210) | yes | normalized "last first" per script (§4.3) |
| `name_norm_version` | SMALLINT | no | version of the normalization rules that produced the three columns above (§4.4) |
| audit + `version` | | | |

Constraints:
- `CHECK ((last_name_fr IS NULL) = (first_name_fr IS NULL))`, same for AR, and `CHECK (last_name_fr IS NOT NULL OR last_name_ar IS NOT NULL)` (AC-5: complete script(s), at least one).
- `CHECK (NOT is_primary OR phone IS NOT NULL)` (AC-3/AC-14, row-level, no trigger needed).
- `UNIQUE (tenant_id, id)`.
- Unique index `uq_guardian_tenant_phone ON guardian (tenant_id, phone)` (nulls not distinct = false, so many guardians may have no phone) → `409 guardian.phoneInUse` (Q4, AC-9, AC-16).
- Partial unique index `uq_guardian_family_primary ON guardian (tenant_id, family_id) WHERE is_primary` (at most one primary).
- Index `(tenant_id, family_id)`.

**Family invariants at commit** (constraint trigger, `DEFERRABLE INITIALLY DEFERRED`, function `student_family_invariants()` owned by `myschool_owner`, `SECURITY INVOKER` so it sees only the tenant's rows under RLS):
- fires `AFTER INSERT OR UPDATE OR DELETE ON guardian` and `AFTER INSERT ON family`, for the affected family;
- if the family still exists: 1 ≤ guardians ≤ 4 and exactly one `is_primary` → otherwise raises SQLSTATE `23514` with constraint name `ck_family_guardians` (mapped to `500 server.error`: the service checks first, the trigger is the backstop for bugs and races);
- a family deleted in the same transaction is skipped (cascade).
Why a trigger and not `family.primary_guardian_id`: the spec's Data table lists both a family pointer and a guardian flag; one source of truth is enough. A `NOT NULL` pointer from `family` to `guardian` plus `guardian.family_id NOT NULL` is a cycle that Hibernate cannot insert without deferrable FKs and pre-assigned ids (**[VERIFY]**-heavy); the flag + partial index + deferred check gives "exactly one" with plain inserts. The API still exposes `primary` per guardian and `primaryGuardianId` is derivable.

#### 3.3 `student`
| Column | Type | Null | Notes |
|---|---|---|---|
| `id`, `tenant_id`, `family_id`, `establishment_id` | UUID | no | FK `(tenant_id, family_id)` → `family` `RESTRICT`; FK `(tenant_id, establishment_id)` → `establishment (tenant_id, id)` `RESTRICT` (deleting an establishment with students → existing `409 establishment.inUse`) |
| `matricule` | VARCHAR(20) | no | `CHECK (matricule ~ '^[A-Za-z0-9/-]{1,20}$')`; stored as typed (case kept), unique case-insensitively |
| `last_name_fr`, `first_name_fr`, `last_name_ar`, `first_name_ar` | VARCHAR(100) | yes | **minor PII**; same pair/at-least-one CHECKs as `guardian` |
| `birth_date` | DATE | yes | **minor PII**; range checked in the service (AC-7; the bound moves with today, so no CHECK) |
| `gender` | VARCHAR(6) | yes | `CHECK IN ('MALE','FEMALE')` |
| `notes` | VARCHAR(500) | yes | **minor PII**; no medical data (rule 5) |
| `status` | VARCHAR(10) | no | `CHECK IN ('ACTIVE','ARCHIVED')`, default `ACTIVE` |
| `archived_on` | DATE | yes | |
| `archive_reason` | VARCHAR(12) | yes | `CHECK IN ('LEFT','TRANSFERRED','OTHER')` |
| `name_key_fr`, `name_key_ar` | VARCHAR(200) | yes | duplicate keys (§4.3) |
| `search_text` | VARCHAR(600) | no | §4.3 |
| `sort_key_fr`, `sort_key_ar` | VARCHAR(210) | yes | §4.3 |
| `name_norm_version` | SMALLINT | no | §4.4 |
| audit + `version` | | | |

Constraints and indexes:
- `CHECK ((status = 'ARCHIVED') = (archived_on IS NOT NULL)) AND ((archived_on IS NULL) = (archive_reason IS NULL))`.
- `UNIQUE (tenant_id, id)` and **`UNIQUE (tenant_id, establishment_id, id)`**: later establishment-bound references (F-103 enrollment, F-104 subscriptions, F-105 invoice lines) must use the wide key `FOREIGN KEY (tenant_id, establishment_id, student_id) REFERENCES student (tenant_id, establishment_id, id)` (default `NO ACTION` on update). Changing `student.establishment_id` while such a row exists then fails with `23503` → `409 student.inUse` (AC-24) without any SPI. This is a rule for F-103+ (listed in §12 and the ADR-0014 amendment).
- Unique index `uq_student_tenant_matricule ON student (tenant_id, upper(matricule))` (race backstop; the registry of §3.4 is the real rule).
- `INDEX (tenant_id, family_id)`; `INDEX (tenant_id, status, establishment_id)` (lists, counts); `INDEX (tenant_id, birth_date)` (duplicate probe).
- Search (`search_text LIKE`) and sort run on the tenant's rows after the `tenant_id` index: a tenant has hundreds to a few thousand students, so no trigram index in R1 (`pg_trgm` later if `StudentSearchPerfIT` with 5 000 rows exceeds 100 ms p95; **[VERIFY]** in that IT).

#### 3.4 `student_numbering` and `used_matricule`
**`student_numbering`** (one row per tenant, created lazily with `INSERT … ON CONFLICT DO NOTHING`):
- `tenant_id UUID PK` FK → `organization(id)`, `prefix VARCHAR(6) NOT NULL DEFAULT ''` `CHECK (prefix ~ '^[A-Z0-9-]{0,6}$')`, `width SMALLINT NOT NULL DEFAULT 5` `CHECK (width BETWEEN 4 AND 8)`, `next_number BIGINT NOT NULL DEFAULT 1` `CHECK (next_number >= 1)`, audit + `version`.
- The entity has no surrogate id: `@Id` is the tenant id column, mapped read-only from `@TenantId`. **[VERIFY]** Hibernate 7 accepts `@TenantId` and `@Id` on the same column; fallback: a surrogate `id` + `UNIQUE (tenant_id)`.

**`used_matricule`** (registry; "never reissued", AC-23/AC-25, rule 7 "deleted ones included"):
- `tenant_id UUID`, `matricule_key VARCHAR(20)` (= `upper(matricule)`), `student_id UUID NULL` (the student that holds or held it; **no FK**: kept after the student is deleted), `created_at`, `created_by`. `PRIMARY KEY (tenant_id, matricule_key)`. FK `tenant_id` → `organization(id)`.
- Rows are inserted, never deleted; when a matricule is changed (AC-26) the old key stays reserved for that student (`student_id` unchanged), so it can be given back to **the same** student but never to another.
- No `updated_*`/`version` (insert-only, documented exception like `audit_event`). RLS as usual.
- PII: a matricule is a minor's identifier → never in logs or audit (AC-31).

#### 3.5 `audit_event` changes (module `shared`; ADR-0010 amendment, Gate 2 Q2)
- New nullable columns `context_type VARCHAR(40)`, `context_id UUID`: the aggregate an event belongs to when the target is a part of it. F-102 sets `context = FAMILY/<familyId>` on `guardian.*` events (and on `family.*` events, for one simple query). Guardians are hard-deleted (AC-15), so without it a family's Historique could not find the events of a removed guardian (design Q13). `CHECK ((context_type IS NULL) = (context_id IS NULL))`, `CHECK (context_type ~ '^[A-Z][A-Z_]*$')`. Ids and codes only, as before.
- New SELECT policy (permissive, ORed with the platform-only `tenant_isolation`):
  ```sql
  CREATE POLICY audit_tenant_read ON audit_event FOR SELECT
    USING (NOT platform_scope
           AND tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  ```
  Platform-scope events (support access through `runAsPlatformInTenant`, `platform.access`) stay invisible to tenants. `RlsCoverageIT`'s expectation map for `audit_event` becomes `tenant_isolation` (SELECT, platform), `audit_tenant_read` (SELECT), `audit_append` (INSERT).
- Indexes: `ix_audit_event_tenant_target ON (tenant_id, target_id, occurred_at DESC, id DESC)`; `ix_audit_event_tenant_context ON (tenant_id, context_id, occurred_at DESC, id DESC) WHERE context_id IS NOT NULL`.
- `ALTER TABLE … ADD COLUMN` (nullable, no default) rewrites nothing and fires no row trigger; the append-only trigger is untouched.
- **Read path rule:** the only tenant-scope reader is `AuditQuery.forTarget(AuditTarget, Set<AuditOutcome>, page, size)`, which always binds `tenant_id = :currentTenant` explicitly as well (defense in depth) and a target or context id. `AuditReadArchTest`: no production class other than `shared.audit.AuditQuery` contains the string `audit_event` in a SELECT, and `AuditQuery`'s only tenant method requires a target. This is how "through the history endpoint only" is enforced; RLS alone cannot know the endpoint.

#### 3.6 Migrations (in order; timestamps fixed at implementation, after `V202612171160`)
| File | Content |
|---|---|
| `V202612211000__student_family_guardian_student.sql` | `family`, `guardian`, `student` + RLS + indexes + `student_family_invariants()` and its two constraint triggers |
| `V202612211010__student_numbering.sql` | `student_numbering`, `used_matricule` + RLS |
| `V202612211020__shared_audit_event_tenant_read.sql` | `context_type`/`context_id` + CHECKs, `audit_tenant_read` policy, two indexes |
| `db/seed/local/R__local_seed.sql` (edited) | org A "Les Oliviers": the prototype's sample (2 families with 2 guardians, one family with a child in a second establishment if the seed has one, 12 students, matricules `00001`…`00012`, `next_number = 13`, two archived); invented names and phones in the `+216 2x xxx xxx` range **[VERIFY]** not real numbers. Org B: nothing. No Keycloak change, no `docker compose down -v` (Gate 2 Q9). |

### 4. Normalization (phones, names, search, duplicates)

#### 4.1 Phones (`shared.text.PhoneNumbers`, AC-4, rule 6)
- Strip spaces, dots, dashes, parentheses. Then:
  - `^[0-9]{8}$` → `+216` + digits;
  - `^(\+|00)216[0-9]{8}$` → `+216` + 8 digits;
  - `^(\+|00)([1-9][0-9]{7,14})$` with a country code other than 216 → `+` + digits (foreign, Q9 display as stored);
  - anything else (7 digits, `+216` with ≠ 8 digits, letters, empty after strip) → `phone.invalid`.
- No Tunisian prefix validation (rule 6 **[VERIFY]**), no phone library (design Q9).
- `PhonesTest`: the AC-4 matrix plus `0033612345678`, `+216 9812345` (invalid), `216 98 123 456` (invalid: no `+`/`00`, 11 digits — the user must type `+216`; flagged as a spec point, §Spec issues).

#### 4.2 Names: validation and storage (AC-5, design G13)
- Both scripts: Unicode NFC, trim, collapse internal whitespace to one space; empty → null.
- **French** fields: `^[\p{IsLatin}' -]+$` after replacing `’`/`‘` by `'`; must contain a letter; ≤ 100. Capitalization: lowercase (`Locale.ROOT`), then uppercase the first letter after start, space, hyphen or apostrophe (`ben salah` → `Ben Salah`, `el-amri` → `El-Amri`, `o'neil` → `O'Neil`).
- **Arabic** fields: `^[[\p{IsArabic}&&[\p{L}\p{M}]] -]+$` (Arabic letters and diacritics, tatweel allowed; no Arabic digits or punctuation); ≤ 100; kept as typed after NFC/trim/collapse.
- Pair rule: a script with one of last/first filled → `person.lastNameMissing` / `person.firstNameMissing` on the empty one; no complete script → `person.nameMissing` on `lastNameFr`. Wrong script → `person.latinOnly` / `person.arabicOnly`. Over 100 → `validation.tooLong`.
- `documentGaps` (computed, never stored): student `NAME_FR`, `NAME_AR`, `BIRTH_DATE`, `GENDER`; guardian `NAME_FR`, `NAME_AR` (AC-6, list marker AC-19).

#### 4.3 Normalized columns (`student.internal.domain.NameNormalizer`, one implementation, used by entities on persist/update and by search queries)
`fold(s)`:
- **Latin:** NFD, remove combining marks (`\p{M}`), lowercase `Locale.ROOT`, `œ`→`oe`, `æ`→`ae`, `ß`→`ss`.
- **Arabic [VERIFY with an Arabic-speaking reviewer]:** remove harakat and Quranic marks (U+064B–U+065F, U+0670, U+06D6–U+06ED) and tatweel (U+0640); `أ إ آ ٱ` → `ا`; `ة` → `ه`; `ى` → `ي`; `ؤ` → `و`; `ئ` → `ي`; Persian-keyboard `ی` (U+06CC) → `ي`, `ک` (U+06A9) → `ك`. Not folded: `ء` alone, the article `ال`, `بن`/`ابن` (a reviewer may ask for these; each is a one-line rule + `name_norm_version` bump).
- **Both:** `'` removed; hyphens → space; whitespace collapsed.

Columns:
- `search_text` = `' ' || fold(all non-null name fields, FR then AR) || ' '`; word-prefix search is `search_text LIKE '% ' || fold(token) || '%'` for every query token (AND).
- `name_key_fr` = `fold(last_fr) || '|' || fold(first_fr)` with spaces removed (`Ben Salah` and `Bensalah` collide, AC-10 "spaces and hyphens ignored"); `name_key_ar` likewise.
- `sort_key_fr` = `fold(last_fr) || ' ' || fold(first_fr)`; `sort_key_ar` likewise. List order (AC-17): `ORDER BY coalesce(sort_key_<lang>, sort_key_<other>), id`. Records with only the other script sort by that script (Latin before Arabic code points: in the AR UI, FR-only names come first). Byte order of folded keys is good enough for both scripts; no ICU collation dependency.

**Duplicate rule (AC-10):** same `birth_date` (both non-null) **and** (`name_key_fr` equal or `name_key_ar` equal, each non-null), in the whole organization, statuses `ACTIVE` and `ARCHIVED`. Checked on create only (registration, sibling, import), not on update. A student without a birth date is never a duplicate (AC-10 requires the same birth date).

#### 4.4 Normalization version
`name_norm_version` (currently 1) is stored per row. When the Arabic folding changes after review, the constant is bumped and a Flyway **Java** migration (`V…__student_name_norm_v2.java`, run by `myschool_owner`) recomputes the derived columns for rows with an older version. Because RLS is `FORCE`d, that migration first runs `set_config('app.platform', 'on', true)` in its transaction. Only the derived columns change; the display names are stored separately, so nothing is lost.

#### 4.5 Search query (AC-18, design G9)
`q` (2–100 chars) is classified on the server:
- `digits = q` without spaces, dots, dashes, `+`. If `digits` matches `^[0-9]+$`:
  - matricule prefix: `upper(matricule) LIKE upper(q_compact) || '%'` (always, from 2 chars);
  - guardian phone (≥ 4 digits): `EXISTS (guardian g … g.family_id = s.family_id AND g.phone LIKE '%' || digits || '%')` (any guardian of the family);
- otherwise: matricule prefix (case-insensitive, `q` without spaces) **or** all `fold(q)` tokens are word prefixes in `search_text`.
- `%`, `_` and `\` in user input are escaped (F-004 rule). Families (AC-20): guardian `search_text` tokens or guardian phone digits, any guardian of the family.
- Search terms are never logged (AC-34): the BFF and the backend log neither query strings nor request bodies; `ProblemExceptionHandler` already masks paths.

### 5. Matricule generation (AC-25…AC-27)

`MatriculeSequencer.assign(Optional<String> manual, UUID studentId)`, called inside the creating transaction:
1. `INSERT INTO student_numbering (tenant_id) VALUES (:t) ON CONFLICT DO NOTHING`, then `SELECT … FROM student_numbering WHERE tenant_id = :t FOR UPDATE` (Hibernate `PESSIMISTIC_WRITE`). This serializes automatic numbering per organization; other tenants are unaffected.
2. **Manual** (OWNER/DIRECTOR, or F-109): validate the format (`student.matriculeFormat`), then `INSERT INTO used_matricule … ON CONFLICT DO NOTHING`; 0 rows inserted and the existing row's `student_id` is not this student → `409 student.matriculeInUse` (field `…matricule`). `next_number` is unchanged.
3. **Automatic:** `n = next_number`; candidates `format(n), format(n+1), …` probed **500 at a time** (`SELECT matricule_key FROM used_matricule WHERE tenant_id = :t AND matricule_key IN (:batch)`); the first free one is inserted into `used_matricule`; `next_number = chosen + 1`.
4. `format(n) = prefix || lpad(n, width, '0')` when `n` has fewer than `width` digits, else `prefix || n` (**width is a minimum**, Gate 1b). A result longer than 20 characters is impossible below `n = 10^14`.
- **Concurrency:** two registrations in the same organization wait on the numbering row (milliseconds); the `used_matricule` primary key closes the race between an automatic and a manual assignment of the same value; `uq_student_tenant_matricule` is a third backstop. A rolled-back creation rolls `next_number` back too (no gap; gaps remain allowed, rule 8). A deleted student's matricule stays in `used_matricule` (never reissued).
- **Lock order** (deadlock avoidance): numbering row first, then any family row (§6). F-109 holds the numbering lock for its whole commit (3 000 rows): other registrations of that organization wait until it commits (**accepted**, documented in §12).
- **Change of matricule** (PATCH by OWNER/DIRECTOR): step 2 with the new value; the old key stays reserved for the same student.
- **Settings (AC-27):** `PUT /student-numbering {prefix, width, version}` (OWNER) changes only prefix and width; `next_number` continues (it is not reset by a prefix change). `GET` returns `prefix, width, nextNumber, nextMatricule, version`; `nextMatricule` is the first free candidate computed by step 3 without locking (a preview, may be overtaken).

### 6. Business operations and validation

#### 6.1 Common rules
- Every write runs through `AuditLog.guard(template, () -> tx(...))` (§7): `record` in the transaction on success; `denied`/`error` independently on failure.
- Optimistic locking: each write request carries the `version` of the record it changes (student, family or guardian); stale → `409 resource.conflict` (AC-21). Delete operations take `?version=`.
- Organization `SUSPENDED` → writes `403 organization.suspended` by the existing `TenantResolutionFilter` (no new code); `allowedActions` returns only read actions (§9.3).
- Field errors: `400 request.invalid` with indexed paths as in the design (`guardians[0].phone`, `student.lastNameFr`); the codes are listed in §9.4.
- Dates: "today" is `LocalDate.now(clock.withZone(Africa/Tunis))`.

#### 6.2 Registration — `POST /api/v1/families` (AC-1…AC-10)
Order inside one transaction:
1. Shape: 1–4 guardians (else `400 validation.invalid` on `guardians`), exactly one `primary: true` (else `family.primaryGuardianRequired` on `guardians`), each guardian valid (§4.1, §4.2, relationship required → `validation.required`, email format → `email.invalid`, primary without phone → `guardian.phoneRequiredForPrimary` on `guardians[i].phone`), the same phone twice in the request → `409 guardian.phoneInUse` on the second index; `addressText` ≤ 300 (`family.addressTooLong`); student fields (§6.3).
2. Scope: `student.establishmentId` in the write scope (§2).
3. Matricule field present and caller is SECRETARY → `403 auth.forbidden`.
4. Phones already used in the organization: one query `SELECT phone FROM guardian WHERE tenant_id = :t AND phone IN (:phones)` → `409 guardian.phoneInUse` with `errors[{field: "guardians[i].phone"}]` for each hit (AC-9; the code says nothing about the other family).
5. Duplicates (§4.3) unless `confirmDuplicate = true` → `409 student.possibleDuplicate` with `duplicates[]` (projection of §2: in-scope match = id, matricule, names, birth date, establishment; out-of-scope = names + establishment only, design Q5).
6. Insert family, guardians, matricule (§5), student; audit rows (§7). The unique index `uq_guardian_tenant_phone` maps to the same 409 without an index (race, field `guardians`).
7. `201` `StudentCreated {studentId, familyId, matricule}`, `Location: /api/v1/students/{id}`.

#### 6.3 Student fields (create and update)
| Rule | Field / code |
|---|---|
| names §4.2 | `…lastNameFr` etc. / `person.*`, `validation.tooLong` |
| `birthDate` ≤ today and ≥ today − `myschool.student.birth-date-max-age-years` (default 30, **[VERIFY]** with a school) | `…birthDate` / `student.birthDateOutOfRange` (AC-7) |
| `gender` ∈ `MALE`,`FEMALE` or null | schema validation |
| `notes` ≤ 500 (trimmed, empty → null) | `…notes` / `student.notesTooLong` |
| `matricule` format | `…matricule` / `student.matriculeFormat`; `409 student.matriculeInUse` |
| `establishmentId` required on create | `…establishmentId` / `validation.required`, `validation.invalid` |

#### 6.4 Phone lookup — `POST /api/v1/family-lookups` (AC-8, design §5.4, Q18)
- Body `{phone}` (raw). **POST, not GET**, so a phone never appears in a URL or an access log.
- Normalizes (§4.1) → `400 phone.invalid` if invalid (the UI only calls it with a valid-looking number). Finds the guardian with that phone in the tenant.
- `200 {found: false}` or `200 {found: true, family}` where `family` = `{id, visible, guardians[], children[]}`:
  - `visible` = the family scope rule of §2 for the caller;
  - `guardians[]`: names (4 fields), relationship, primary flag; **phone and email only when `visible`** (Gate 2 Q6: a secretary who knows one phone of a family that is only in another establishment learns the parents' names, not their other phone numbers);
  - `children[]`: `RelatedStudent` projection (§2).
- Writes nothing and no audit (AC-32). **Rate limit:** 60 lookups per user per minute (in-memory, single instance in R1, same mechanism as `PublicInvitationRateLimiter`) → `429 request.rateLimited`. It is a lightweight brake: staff can already search phones in the student list.

#### 6.5 Add a student to an existing family — `POST /api/v1/families/{familyId}/students` (AC-8 sibling mode, AC-11)
- Family must exist in the tenant (`404 family.notFound` otherwise); visibility not required (§2 exception, Gate 2 Q6). Target establishment in the write scope (`403`). Same student rules, duplicate check and numbering as §6.2. Locks the family row `FOR SHARE`-equivalent through the FK insert (a concurrent family delete fails one of the two). The family's `version` is **not** bumped (adding a child is not a family edit).
- Audit `student.created` (target STUDENT). `201 StudentCreated`.

#### 6.6 Student update, archive, restore (AC-21, AC-22, design Q6, Q7)
- `PATCH /students/{id}` merge semantics (`PresentFieldsAdvice`: absent = unchanged, `null` clears), `version` required. The final state is validated (a PATCH clearing the only complete script → `person.nameMissing`). `matricule` present from a SECRETARY → `403 auth.forbidden`. Editing an archived student is allowed (Q7). Audit `student.updated`.
- `POST /students/{id}/archive {archivedOn, reason, version}`: status `ACTIVE` required (else `409 student.invalidStatus`); `archivedOn` required (`validation.required`), ≤ today (`student.archiveDateInFuture`), no lower bound; reason required (`validation.required`). Roles OWNER, DIRECTOR, SECRETARY. Audit `student.archived`.
- `POST /students/{id}/restore {version}`: status `ARCHIVED` required (else `409 student.invalidStatus`); clears `archived_on`/`archive_reason`. Roles OWNER, DIRECTOR. Audit `student.restored`.

#### 6.7 Move to another family, change establishment (AC-12, AC-24, design G7)
- `POST /students/{id}/move-family {targetFamilyId, version}` (OWNER, DIRECTOR): target must be **visible** to the caller (`404 family.notFound` otherwise; G7) and different from the current family (`400 validation.invalid`). The source family keeps its other students; an emptied family remains (AC-12). Audit `student.movedFamily` (target STUDENT; `reason` = null; the family ids are not needed in the row, the student's history shows the move).
- `POST /students/{id}/change-establishment {establishmentId, version}` (OWNER): new establishment exists and differs; update fails with `23503` when an establishment-bound row references the wide key (§3.3) → `409 student.inUse` (AC-24). In F-102 nothing references students, so it always succeeds; `StudentReferenceIT` proves the mechanism with a test-only referencing table. Audit `student.establishmentChanged`.

#### 6.8 Guardians and family edits (AC-13…AC-16, rule 11)
All take a `PESSIMISTIC_WRITE` lock on the family row and bump `family.version` (`OPTIMISTIC_FORCE_INCREMENT`), which serializes the guardian count and primary rules:
- `POST /families/{fid}/guardians` (no `version`; the lock serializes): 5th → `409 family.guardianLimit`; phone in use → `409 guardian.phoneInUse` (field `phone`; no family name revealed, design §3.7); new guardians are never primary. Audit `guardian.created` (context FAMILY).
- `PATCH /families/{fid}/guardians/{gid}` (guardian `version`): merge; the primary's phone cannot be cleared (`guardian.phoneRequiredForPrimary`); `primary` is not editable here. Audit `guardian.updated`.
- `PUT /families/{fid}/primary-guardian {guardianId, version}` (family `version`): target has a phone (else `400 guardian.phoneRequiredForPrimary` on `guardianId`); two statements in order: clear the old flag, flush, set the new flag (the partial unique index is not deferrable). Audit `family.updated` with `reason = "primaryGuardian"`.
- `DELETE /families/{fid}/guardians/{gid}?version=`: primary or only guardian → `409 guardian.cannotRemovePrimary`. Hard delete (AC-15). Audit `guardian.deleted` (context FAMILY).
- `PATCH /families/{fid} {addressText, version}`. Audit `family.updated` with `reason = "address"`.
- Guardian ids are loaded by `(id, familyId)` after the family scope check; a mismatch is `404 guardian.notFound`.

#### 6.9 Delete (AC-23, Gate 1b)
**`ReferenceProbe`** (`shared.persistence`): at startup it reads `pg_constraint` for every FK whose referenced table is `student` or `family` and whose referencing table is not part of the aggregate (`guardian → family` and `student → family` are excluded by configuration). `isReferenced(table, id)` runs one `SELECT EXISTS` per referencing table, with `tenant_id = :t` (RLS too). It gives the nice `409` before trying, and it automatically covers tables added by F-103+ (no SPI to forget). The FK `RESTRICT` stays the backstop: a race ends as `23503` → the same `409`. Import batch history (F-109 `ImportRow`, jsonb ids, no FK) and audit rows are not FKs, hence not references (AC-23).
- `DELETE /students/{id}?version=` (OWNER, DIRECTOR): lock the family row; `isReferenced(student)` → `409 student.inUse`; delete the student; if the family now has **no** student and `isReferenced(family)` is false → delete the family (guardians cascade) and audit `family.deleted` + `guardian.deleted` ×n; otherwise keep it. Response `200 {familyDeleted: boolean}`. Audit `student.deleted`. The matricule stays in `used_matricule`.
- `DELETE /families/{id}?version=` (**OWNER only**, Gate 1b): family must have no student (`409 family.inUse` otherwise, same code as a referenced family) and no reference. Audit `family.deleted`, `guardian.deleted` ×n.

### 7. Audit and Historique (AC-31…AC-34; ADR-0010)

#### 7.1 Events (constants in `student.StudentAuditActions`)
| Action | Target | Context | Written |
|---|---|---|---|
| `student.created` / `updated` / `archived` / `restored` / `deleted` / `movedFamily` / `establishmentChanged` | `STUDENT` | — | same tx (`record`) |
| `student.viewed` | `STUDENT` | — | same tx as the detail read (§7.2) |
| `family.created` / `updated` (`reason` `address` \| `primaryGuardian`) / `deleted` / `viewed` | `FAMILY` | `FAMILY` (same id) | same tx |
| `guardian.created` / `updated` / `deleted` | `GUARDIAN` | `FAMILY` | same tx |
| `studentNumbering.updated` | `ORGANIZATION` (tenant id) | — | same tx |
| failures of any write above | as above | as above | `recordIndependently` through `guard`: `denied` for `403`, `error` + problem code otherwise (incl. `404` and `409`) |

- `tenant_id` = current tenant; `platform_scope` = false (tenant users only).
- **No PII** (AC-31): `AuditEntry` cannot carry text other than codes; `StudentAuditIT` scans every audit row written by the F-102 ITs for the test names (FR and AR), phones, emails, birth dates and matricules.
- `403` from `@PreAuthorize` is not audited (existing convention); service-level `403` (scope, matricule by SECRETARY) is, through `guard`.
- F-109 writes the same `*.created` events with the importing user and the commit's request id (§12).

#### 7.2 `viewed` events
- `GET /students/{id}` and `GET /families/{id}` run in a **read-write** transaction (`@Transactional`, not `readOnly`: a read-only PostgreSQL transaction rejects the INSERT), load with scope, then `record(viewed)`. A `404` writes nothing (the record is not shown).
- Lists, searches, lookups, history reads and `StudentApi` reads write nothing (AC-32).
- One event per call, no de-duplication (Q2). The BFF re-renders the detail after each action (`revalidatePath`), which writes another `viewed`: accepted (Gate 2 Q8); detail links use `prefetch={false}` so a hover never writes one.

#### 7.3 Historique — `GET /students/{id}/history-events`, `GET /families/{id}/history-events` (AC-33, design Q12–Q14, G11)
- Roles OWNER (all), DIRECTOR (record in scope: student of their establishment; family visible to them). Other roles `403`. Out of scope `404`.
- Student: `target_type = 'STUDENT' AND target_id = :id`. Family: `(target_type = 'FAMILY' AND target_id = :id) OR (context_type = 'FAMILY' AND context_id = :id)` → family and guardian events, **not** the children's events (a DIRECTOR must not learn who viewed an E2 sibling).
- Outcomes `ok` and `denied` only (Q12). Newest first (`occurred_at DESC, id DESC`), `page`/`size` (default 20).
- Actor: `StaffDirectory.describe(actorIds of the page)` → `{userId, displayName, roles[]}`; unknown (no membership row in this tenant, or `SYSTEM`) → `displayName = null`, `former = true` (UI: "Ancien membre du personnel"). Roles are current, not at the time of the event (Gate 2 Q3).
- The history read itself writes nothing.

### 8. Plan limit (AC-36) and `ActiveStudentCounts`
- `ActiveStudentCountsProvider.countActive(orgIds)`: JdbcClient `SELECT tenant_id, count(*) FROM student WHERE status = 'ACTIVE' AND tenant_id = ANY(:ids) GROUP BY tenant_id` (explicit tenant filter; called by platform inside `runAsPlatform`, so RLS is bypassed on purpose). Uses `ix (tenant_id, status, establishment_id)`.
- Student list for an **OWNER**: the page carries `planUsage {activeStudents, maxStudents, exceeded}` (`maxStudents` from `OrganizationApi.findPlan(tenant)`; `activeStudents` = tenant count of `ACTIVE`). Absent for other roles. Design G12 is answered: `/me.activeTenantPlan.maxStudents` already exists for owners, but the count lives in `student`, which `identity` (`/me`) must not depend on, so it rides on the list response. Creation is never blocked.

### 9. API (to add to `openapi.yaml` after Gate 2)

#### 9.1 Operations
New tags `students`, `families`, `student-numbering`. All tenant-required. `R` = OWNER, DIRECTOR, SECRETARY, ACCOUNTANT; `W` = OWNER, DIRECTOR, SECRETARY.

| Method | Path | operationId | `x-roles` | Scope |
|---|---|---|---|---|
| GET | `/api/v1/students` (`q`, `status` = `ACTIVE`\|`ARCHIVED`\|`ALL` default `ACTIVE`, `establishment`, `page`, `size` default **25**, `sort` ∈ `lastNameFr`\|`lastNameAr`\|`matricule`\|`createdAt`, default `lastNameFr,asc`) | `listStudents` | R | read scope; `establishment` ∩ scope |
| GET | `/api/v1/students/{studentId}` | `getStudent` | R | `x-record-scope: STUDENT`; writes `student.viewed` |
| PATCH | `/api/v1/students/{studentId}` | `updateStudent` | W | STUDENT; `matricule` OWNER/DIRECTOR |
| DELETE | `/api/v1/students/{studentId}?version=` | `deleteStudent` | OWNER, DIRECTOR | STUDENT; `200 StudentDeletion` |
| POST | `/api/v1/students/{studentId}/archive` | `archiveStudent` | W | STUDENT |
| POST | `/api/v1/students/{studentId}/restore` | `restoreStudent` | OWNER, DIRECTOR | STUDENT |
| POST | `/api/v1/students/{studentId}/move-family` | `moveStudentToFamily` | OWNER, DIRECTOR | STUDENT; target family visible |
| POST | `/api/v1/students/{studentId}/change-establishment` | `changeStudentEstablishment` | OWNER | STUDENT |
| GET | `/api/v1/students/{studentId}/history-events` (`page`, `size`) | `listStudentHistory` | OWNER, DIRECTOR | STUDENT |
| GET | `/api/v1/families` (`q`, `page`, `size` default 25, `sort` ∈ `nameFr`\|`nameAr`, default `nameFr,asc` = primary guardian's sort key) | `listFamilies` | R | derived family scope |
| POST | `/api/v1/families` | `registerFamily` | W | body establishment |
| POST | `/api/v1/family-lookups` | `lookupFamilyByPhone` | W | tenant; projection |
| GET | `/api/v1/families/{familyId}` | `getFamily` | R | `x-record-scope: FAMILY`; writes `family.viewed` |
| PATCH | `/api/v1/families/{familyId}` | `updateFamily` | W | FAMILY |
| DELETE | `/api/v1/families/{familyId}?version=` | `deleteFamily` | OWNER | FAMILY |
| POST | `/api/v1/families/{familyId}/students` | `addStudentToFamily` | W | family exists in tenant (documented exception) + body establishment |
| PUT | `/api/v1/families/{familyId}/primary-guardian` | `setPrimaryGuardian` | W | FAMILY |
| POST | `/api/v1/families/{familyId}/guardians` | `addGuardian` | W | FAMILY |
| PATCH | `/api/v1/families/{familyId}/guardians/{guardianId}` | `updateGuardian` | W | FAMILY |
| DELETE | `/api/v1/families/{familyId}/guardians/{guardianId}?version=` | `removeGuardian` | W | FAMILY |
| GET | `/api/v1/families/{familyId}/history-events` | `listFamilyHistory` | OWNER, DIRECTOR | FAMILY |
| GET | `/api/v1/student-numbering` | `getStudentNumbering` | OWNER, DIRECTOR | tenant singleton (like `/organization`) |
| PUT | `/api/v1/student-numbering` | `updateStudentNumbering` | OWNER | tenant singleton |
| GET | `/api/v1/me` (changed) | `getCurrentUser` | AUTHENTICATED | + `establishments` |

- Path conventions: plural kebab-case; command sub-resources (`/archive`, `/restore`, `/move-family`, `/change-establishment`) follow the existing `/invitations/{id}/resend|revoke` style; `/student-numbering` is a singleton like `/organization`; `/family-lookups` is a POST "query" resource (no PII in URLs).
- Registration is `POST /families` because a family is always created with its first student (spec "Concepts"); the response is the created student (the UI lands on it, AC-1).
- `info.description` documents `x-record-scope` next to `x-establishment-scoped`; `OpenApiRolesTest` asserts every `{studentId}`/`{familyId}` path is marked (except `addStudentToFamily`, listed by operationId) and uses membership roles only.

#### 9.2 Schemas (ids `uuid`, dates `date`, instants `date-time`)
- Enums: `StudentStatus` (`ACTIVE`, `ARCHIVED`), `StudentStatusFilter` (+ `ALL`), `Gender`, `GuardianRelationship`, `ArchiveReason`, `DocumentGap` (`NAME_FR`, `NAME_AR`, `BIRTH_DATE`, `GENDER`), `StudentAction`, `FamilyAction` (§9.3), `HistoryOutcome` (`ok`, `denied`).
- `EstablishmentRef {id, nameFr, nameAr?}` — embedded everywhere an establishment shows, because SECRETARY and ACCOUNTANT cannot call `GET /establishments` (OWNER, DIRECTOR) and out-of-scope siblings need a name.
- `PersonNames {lastNameFr?, firstNameFr?, lastNameAr?, firstNameAr?}` (each `maxLength: 100`, nullable), composed with `allOf`.
- `StudentListItem {id, matricule, …PersonNames, status, establishment, primaryGuardianPhone?, documentGaps[]}`; `PlanUsage {activeStudents, maxStudents, exceeded}`; `StudentPage {content, page: PageMetadata, planUsage?}`.
- `RelatedStudent {inScope, id?, matricule?, status?, …PersonNames, establishment}` (single schema with nullable fields rather than `oneOf`, simpler for both generators; `inScope = false` ⇒ id/matricule/status null).
- `Guardian {id, version, …PersonNames, relationship, phone?, email?, primary, documentGaps[]}`.
- `StudentDetail {id, version, matricule, …PersonNames, birthDate?, gender?, notes?, status, archivedOn?, archiveReason?, establishment, documentGaps[], family: {id, version, addressText?, guardians: Guardian[], siblings: RelatedStudent[]}, allowedActions: StudentAction[], createdAt, updatedAt}`.
- `FamilyListItem {id, primaryGuardian: {…PersonNames, relationship, phone?}, activeStudentCount, studentCount}`; `FamilyPage`.
- `FamilyDetail {id, version, addressText?, guardians: Guardian[], children: RelatedStudent[], activeStudentCount, studentCount, allowedActions: FamilyAction[]}`.
- Requests: `GuardianInput {…PersonNames, relationship, phone?, email?, primary}`; `StudentInput {…PersonNames, birthDate?, gender?, notes?, establishmentId, matricule?}`; `FamilyRegistrationRequest {guardians[1..4], addressText?, student: StudentInput, confirmDuplicate?: false}`; `StudentInFamilyRequest {student: StudentInput, confirmDuplicate?}`; `StudentCreated {studentId, familyId, matricule}`; `StudentUpdateRequest` (merge; `version` required; names, birthDate, gender, notes, matricule); `StudentArchiveRequest {version, archivedOn, reason}`; `VersionRequest {version}`; `StudentMoveRequest {version, targetFamilyId}`; `StudentEstablishmentChangeRequest {version, establishmentId}`; `StudentDeletion {familyDeleted}`; `FamilyUpdateRequest {version, addressText?}`; `PrimaryGuardianRequest {version, guardianId}`; `GuardianCreateRequest {…PersonNames, relationship, phone?, email?}`; `GuardianUpdateRequest` (merge + `version`).
- `FamilyLookupRequest {phone}` (`maxLength: 30`); `FamilyLookupResult {found, family?: {id, visible, guardians: [{…PersonNames, relationship, primary, phone?, email?}], children: RelatedStudent[]}}`.
- `StudentDuplicateProblem` = `allOf ProblemDetail` + `duplicates: [{inScope, id?, matricule?, birthDate?, …PersonNames, establishment}]` (the `409` response of `registerFamily` and `addStudentToFamily` uses it; `duplicates` is present only for `student.possibleDuplicate`).
- `HistoryEvent {occurredAt, action, outcome: HistoryOutcome, targetType, actor: {userId?, displayName?, roles: MembershipRole[], former}}`; `HistoryEventPage`.
- `StudentNumbering {prefix, width, nextNumber, nextMatricule, version}`; `StudentNumberingUpdateRequest {prefix (pattern `^[A-Z0-9-]{0,6}$`), width (4–8), version}`.
- `CurrentUser.establishments: EstablishmentRef[]` (required, may be empty): establishments covered by the caller's **staff** grants in the active tenant (all of them for an organization-wide grant), oldest first. Used for the establishment select of the registration, the "2+ establishments" column/filter rule (AC-19) and the list filter.

#### 9.3 `allowedActions` (Gate 1b, design G14)
Computed by one policy class (`StudentPermissions`) from: roles and their scopes, record state, organization status (`SUSPENDED` → none of the write actions).
- `StudentAction`: `EDIT` (W in write scope), `EDIT_MATRICULE` (OWNER/DIRECTOR), `ARCHIVE` (W, `ACTIVE`), `RESTORE` (OWNER/DIRECTOR, `ARCHIVED`), `MOVE_FAMILY` (OWNER/DIRECTOR), `CHANGE_ESTABLISHMENT` (OWNER, ≥ 2 establishments), `DELETE` (OWNER/DIRECTOR; shown even when referenced: the `409` path opens the "Suppression impossible" dialog, design §3.5), `ADD_SIBLING` (W with ≥ 1 establishment in write scope), `VIEW_HISTORY` (OWNER/DIRECTOR).
- `FamilyAction`: `EDIT_ADDRESS`, `ADD_GUARDIAN` (also when 4 guardians: the UI shows the disabled button with its reason, design §3.7), `EDIT_GUARDIAN`, `SET_PRIMARY_GUARDIAN`, `REMOVE_GUARDIAN`, `ADD_SIBLING` (W), `DELETE` (OWNER and `studentCount = 0`), `VIEW_HISTORY` (OWNER/DIRECTOR).
- The server is still the gate; `StudentPermissionsTest` is a role × scope × state × suspended matrix, and each IT asserts that an action absent from `allowedActions` is refused.

#### 9.4 Problem codes
- **404:** `student.notFound`, `family.notFound`, `guardian.notFound`.
- **409:** `guardian.phoneInUse`, `guardian.cannotRemovePrimary`, `family.guardianLimit`, `family.inUse`, `student.possibleDuplicate`, `student.matriculeInUse`, `student.inUse`, `student.invalidStatus`, plus `resource.conflict`.
- **400 field codes:** `person.nameMissing`, `person.firstNameMissing`, `person.lastNameMissing`, `person.latinOnly`, `person.arabicOnly`, `phone.invalid`, `email.invalid`, `guardian.phoneRequiredForPrimary`, `family.primaryGuardianRequired`, `family.addressTooLong`, `student.birthDateOutOfRange`, `student.matriculeFormat`, `student.notesTooLong`, `student.archiveDateInFuture`, `studentNumbering.prefixFormat`, existing `validation.required|invalid|tooLong`. (`phone.invalid` is also a top-level code for the lookup.)
- **429:** `request.rateLimited` (lookup).
- Design copy keys `guardian.relationshipRequired`, `student.archiveDateRequired`, `student.archiveReasonRequired` map to `validation.required` on their field (frontend keeps its field-specific text keyed by field + code).

### 10. Frontend (Next.js BFF) — builds to the approved prototype

#### 10.1 Routes and files
```
src/app/[locale]/(app)/
├── students/
│   ├── page.tsx                 # list: searchParams q, status, establishment, page → listStudents; plan notice (OWNER)
│   ├── loading.tsx              # 6 skeleton rows
│   ├── new/page.tsx             # registration; ?familyId= → sibling mode (see "Sibling mode" below)
│   └── [studentId]/
│       ├── page.tsx             # ?tab=history (OWNER/DIRECTOR per allowedActions VIEW_HISTORY, else falls back to Fiche)
│       └── not-found.tsx        # "Élève introuvable" (also other establishment / tenant)
├── families/
│   ├── page.tsx, loading.tsx
│   └── [familyId]/page.tsx, not-found.tsx
└── settings/matricules/page.tsx # OWNER (forbidden() otherwise); settings layout gains the tab for OWNER
src/app/bff/
├── family-lookups/route.ts      # POST {phone} → backend lookup (session + same-origin check, rate-limited)
└── families/route.ts            # POST {q} → listFamilies (move dialog search, debounced; POST so a typed phone never lands in the browser URL)
src/features/students/
├── data.ts        # server-only: listStudents, getStudent, getFamily, listFamilies, history pages, getStudentNumbering
├── actions.ts     # Server Actions: registerFamily, addStudentToFamily, updateStudent, archive, restore, moveFamily,
│                  #   changeEstablishment, deleteStudent, updateFamily, deleteFamily, add/update/remove guardian,
│                  #   setPrimaryGuardian, updateStudentNumbering
├── schemas.ts     # zod mirrors of §4.1/§4.2/§6 (UX only; the server is the judge)
├── phone.ts       # display formatting (+216 98 123 456) and "looks valid" trigger for the lookup
├── names.ts       # displayName(record, locale) with fallback tag; natural vs list order (design Q10)
├── problem-map.ts # ProblemDetail → field errors (indexed paths), duplicates, inUse
└── components/    # StudentList, StudentFilters, FamilyList, RegistrationForm, GuardianCard, KnownPhoneCallout,
                   #   SiblingFamilyCard, IncompleteCallout, DuplicateDialog, StudentDetail, FamilyCard, MoreActionsMenu,
                   #   EditStudentDialog, ArchiveDialog, RestoreDialog, MoveFamilyDialog, ChangeEstablishmentDialog,
                   #   DeleteStudentDialog, GuardianDialog, AddressDialog, PrimaryGuardianDialog, RemoveGuardianDialog,
                   #   DeleteFamilyDialog, HistoryTable, MatriculeSettingsForm, NameTag, ReadOnlyBadge
messages/fr.json, ar.json        # copy table of design §4 (same keys), errors.codes.* and errors.fields.* of §9.4
```
- `nav-items.ts`: `students` becomes real for `OWNER, DIRECTOR, SECRETARY, ACCOUNTANT`; new `families` item below it, same roles. `aria-current` on the active item (design new pattern 4) is optional.
- **Shared components:** `FieldText`, `FormFeedback`, `WarningCallout`, `InUseDialog`, `SubNav`, `use-form-draft` move from `features/setup/` to `src/components/` (pure moves, imports updated, no behaviour change); `InUseDialog` texts become props. New `FieldTextarea`, `FieldSelect` in the same shape. `dropdown-menu` is used as is. No new dependency.
- **Server data:** every read in a Server Component; the detail page and the family page read `allowedActions` from the response and render only those buttons. Role checks in layouts/pages are cosmetic (`requireSession`, roles from `/me`).
- **Sibling mode (`/students/new?familyId=`):** needs the family's guardians and children without writing `family.viewed` on every form render. The page calls `getFamily` only when the family is visible (it writes `family.viewed`, which is true: the user sees the family); when arriving from the phone lookup of an invisible family, the client keeps the lookup result in the form state and does not navigate (design: the callout switches the form in place).
- **Live calls from client components:** only the phone lookup and the move-dialog family search, through the two `bff/` route handlers (frontend rule: no `fetch` to Spring from the client). Debounce 400–500 ms (lookup) and 300 ms (search). They return only what the UI shows.
- **Forms:** `useActionState` + zod on the server; `ProblemDetail` → `errors.fields.*` by indexed path; `student.possibleDuplicate` → `DuplicateDialog` with `duplicates[]`, "Ce n'est pas le même enfant" resubmits with `confirmDuplicate=true` from the kept values; `resource.conflict` → conflict alert + "Recharger"; `*.inUse` → `InUseDialog`. The registration draft uses `use-form-draft` (sessionStorage, keyed per user + tenant, cleared on success and logout); it holds minors' data in the tab's session only (design §9).
- **Revalidation:** `revalidatePath` of the detail and the lists after each action; success statuses via a `?done=<key>` search param rendered as `role="status"` (no flash store).
- **Privacy in the browser:** no search term, name or phone is logged by the BFF (route handlers log only status and request id); URLs carry `q` because the design requires Back to restore the search (accepted: the URL stays in the user's own history; the BFF does not log URLs).
- **RTL/i18n:** logical utilities only; names carry their own `lang`/`dir`; phones/matricules `dir="ltr"` with `<bdi>`; dates via `formatPlainDate`/`formatDateTime`.

#### 10.2 Stub backend (`e2e/stub/students.mjs`, wired into `api.mjs`)
In-memory implementation of §6 rules the UI relies on: phone normalization, lookup (known / unknown / family with only out-of-scope children / `visible=false` without phones), registration with `409 guardian.phoneInUse` (indexed), `409 student.possibleDuplicate` with in/out-of-scope matches, `confirmDuplicate`, matricule sequencing and `student.matriculeInUse`, scope (E1/E2; stub users OWNER, DIRECTOR_E1, SECRETARY_E1, ACCOUNTANT_E1), `404` for E2 ids as E1 users, `allowedActions`, archive/restore/move/establishment change, delete with one seeded "referenced" student → `409 student.inUse`, guardian limit, primary rules, `resource.conflict` on stale versions, history pages with a former staff actor and a `denied` row, plan usage over the limit for the OWNER, suspended organization. The seed mirrors the prototype's sample data.

#### 10.3 Frontend tests
- Vitest: `schemas.test.ts` (AC-4 matrix, AC-5 scripts, AC-7, notes/address limits, archive date), `phone.test.ts`, `names.test.ts` (fallback tag, order), `problem-map.test.ts` (indexed paths, duplicates, inUse), `actions.test.ts` (each action: zod, API call, error mapping, revalidation), route handler tests (`bff/family-lookups`: no session → 401, cross-origin → 403, passes only `phone`), components in `fr` and `ar`: `RegistrationForm` (tab order, primary radio, 4-guardian limit, incomplete callout), `KnownPhoneCallout` (out-of-scope child shows name + establishment only), `DuplicateDialog` (default focus), `StudentDetail` (buttons from `allowedActions`, read-only badge), `FamilyCard`, `HistoryTable` (former staff, `Refusé`), `MatriculeSettingsForm` (preview, width minimum), `nav-items.test.ts`, messages parity, `no-physical-css`.
- Playwright (stub): `students-registration.spec.ts` (fr + ar: register with 2 guardians → detail with matricule; phone known → sibling mode; duplicate → confirm), `students-detail.spec.ts` (edit + conflict reload, archive/restore, move, delete → inUse → archive), `families.spec.ts` (guardian add/limit/primary/remove, address, delete empty family as OWNER), `students-scope.spec.ts` (SECRETARY_E1 sees only E1, E2 id → 404 page, sibling in E2 as name + establishment; ACCOUNTANT read-only, `/students/new` → 403), `matricules.spec.ts` (OWNER sets prefix → next registration uses it; DIRECTOR has no tab).
- Full stack (local): `fullstack/students.spec.ts` — owner registers a family, searches it in AR, opens the Historique and sees "A créé" + "A consulté" by their own display name.

### 11. Backend tests (harness `@TenantIsolationTest`, `TenantFixture` with `DIRECTOR_A1`; adds `SECRETARY_A1`, `ACCOUNTANT_A1`, `TEACHER_A`)

| AC | Tests |
|---|---|
| 1–3, 5–7 | `FamilyRegistrationIT` (atomic create; 2 guardians; primary without phone → field error; non-primary without phone ok; script/pair errors with indexed paths; incomplete accepted with `documentGaps`; birth-date bounds incl. today and 30 years; rollback leaves no row and `next_number` unchanged) |
| 4 | `PhoneNumbersTest` (matrix of §4.1) |
| 5, 10 | `NameNormalizerTest` (capitalization; FR folding; AR folding table with each rule **[VERIFY]**; keys ignore spaces/hyphens); `PersonNameValidatorTest` |
| 8–9 | `FamilyLookupIT` (found/unknown/invalid; out-of-scope children projection; `visible=false` hides phones; other tenant's phone → `found:false`; no audit row; 61st call → 429); `FamilyRegistrationIT` (known phone → 409 with index, nothing created) |
| 10 | `StudentDuplicateIT` (FR match, AR match, spaces/hyphens/hamza variants, no birth date → none, out-of-scope projection, `confirmDuplicate` creates) |
| 11–12 | `StudentInFamilyIT` (sibling in an invisible family allowed for an in-scope establishment; establishment out of scope → 403); `StudentMoveIT` (target invisible → 404; emptied family remains) |
| 13–16 | `GuardianIT` (limit 4 → 409; set primary swaps in one tx; new primary without phone → 400; remove primary/only → 409; phone in use on add/update → 409; concurrent adds of a 4th and 5th guardian → one 409); `FamilyInvariantsIT` (raw SQL as owner: 2 primaries, 0 guardians, 5 guardians, primary without phone → rejected at commit) |
| 17–20 | `StudentSearchIT` (scope filter, `establishment` ∩ scope → empty, FR/AR word prefixes, matricule prefix, phone ≥ 4 digits with spaces, `%`/`_` escaping, status filter, sort per language with fallback, default size 25); `FamilySearchIT`; `StudentSearchPerfIT` (5 000 students, p95 < 100 ms, **[VERIFY]**) |
| 21 | `StudentUpdateIT` (merge PATCH, stale version → 409, SECRETARY matricule → 403, archived edit allowed) |
| 22 | `StudentArchiveIT` (archive date rules; invalid status → 409; restore roles; counts) |
| 23 | `StudentDeleteIT` (unreferenced → deleted, family deleted when last, kept when referenced; referenced student → 409 via a **test-only table** with a wide-key FK created in the IT; matricule not reissued); `FamilyDeleteIT` (OWNER only; with student → 409) ; `ReferenceProbeIT` |
| 24 | `StudentEstablishmentChangeIT` (OWNER only; test-only referencing table → 409 `student.inUse`) |
| 25–27 | `MatriculeSequencerIT` (default `00001`; width minimum `12345` at width 4; manual value skipped by auto; case-insensitive collision; changed matricule reserved; deleted never reissued; prefix change keeps number; **20 parallel registrations** → 20 distinct consecutive matricules, no deadlock); `StudentNumberingIT` (OWNER PUT, DIRECTOR GET only, invalid prefix, version conflict) |
| 28 | `RecordScopeSecurityIT`: parameterized over every operation with `x-record-scope` parsed from `openapi.yaml` → as `DIRECTOR_A1`, an E2 student / a family with only E2 children → **404**; an E1 record → not 404; family with E1+E2 children → E2 child projected |
| 29 | `StudentTenantIsolationIT` (owner B: by id 404, list/search empty, lookup `found:false`, history 404, sibling into A's family 404); `StudentRlsIT` (native `SELECT *` on the 5 tables as A returns only A; insert into B from A fails `WITH CHECK`); `CompositeTenantFkIT` (automatic) + cross-tenant `student.family_id` / `guardian.family_id` inserts fail `23503`; `RlsCoverageIT` (automatic + `audit_event` map) |
| 30 | `StudentRoleSecurityIT` (ACCOUNTANT: reads ok in scope, every write 403; TEACHER/PARENT/STUDENT: every F-102 operation 403, driven by `x-roles`); `StudentPermissionsTest` (allowedActions matrix incl. suspended) |
| 31, 34 | `StudentAuditIT` (each action's row: action, target, context, outcome; failures `denied`/`error` survive the rollback; **no PII** scan of all rows); `StudentLogNoPiiIT` (OutputCapture over the F-102 ITs: no test name FR/AR, phone, email, birth date, matricule or search term in logs; also Hibernate SQL warnings) |
| 32 | `StudentViewAuditIT` (detail → one `viewed`; 404 → none; list/search/lookup/history → none) |
| 33 | `StudentHistoryIT` (OWNER all; DIRECTOR own establishment only, 404 otherwise; SECRETARY/ACCOUNTANT 403; newest first; `error` hidden, `denied` shown; family history includes removed guardian's events via context and excludes children's events; former staff actor); `AuditTenantReadIT` (tenant sees own non-platform rows only; platform-scope rows invisible; `AuditReadArchTest`) |
| 35 | frontend tests (§10.3) |
| 36 | `ActiveStudentCountsIT` (two tenants, archived excluded, explicit tenant filter); `PlatformOrganizationQueryIT` updated to the real bean; `StudentSearchIT` (`planUsage` for OWNER only, `exceeded` flag) |

Also: `ModularityTest` (new dependencies), `OpenApiRolesTest` (`x-record-scope`), `EstablishmentScopedEndpointArchTest` unchanged count (no new `establishmentId` parameters), `MeControllerIT` (`establishments` for scoped and organization-wide grants), `LocalSeedIT` updated.

### 12. F-109 impact (design changes F-109 will need)
F-109 was approved before F-102; its design must start with a "Constraints from F-102" pass that applies the twelve corrections of "Alignment with F-109" above and these design points:
1. **Writes through `StudentApi.register(ImportRegistration)`** in F-109's commit transaction: same validation (§4, §6.3), same duplicate rule, same numbering (§5), same audit events (actor = importing user, `request_id` of the commit). No direct inserts into `student`/`guardian`/`family`.
2. **Numbering lock** is held for the whole commit; 3 000 rows block other registrations of that organization for the commit's duration (seconds). Manual matricules from the file go through `used_matricule` (in-file duplicates and organization duplicates are preview errors, mismatch 5).
3. **Phones:** use `shared.text.PhoneNumbers` (foreign numbers, mismatch 3). Grouping and matching must consider **every** guardian phone in the file and in the organization (mismatch 4); a phone that matches an existing guardian links to that family and **never overwrites** its data (F-109 rule), and the preview shows the family through the `RelatedStudent` projection (mismatch 12).
4. **Duplicates:** `StudentApi.findPossibleDuplicates` (batch), plus in-file duplicates with the same keys (§4.3).
5. **Template:** guardian names split and bilingual (mismatch 1); relationship and gender mapped to the F-102 enums (mismatches 6, 7); notes ≤ 500 (8); birth-date range (9); name rules in both directions (2).
6. **Undo (F-109 AC-11):** `StudentApi.deleteImported(...)` deletes only records created by the batch: students not referenced (`ReferenceProbe`) **and** not edited since (`version` equal to the version at commit, stored in `ImportRow.createdEntityIds`); families/guardians created by the batch only when they have no other student and no reference; families that existed before the import are never deleted, guardians it added to them are deleted. `viewed` events and history are not references (mismatch 11). Undo writes `*.deleted` events.
7. **Tables:** `import_batch` carries `establishment_id` with a composite FK to `establishment`; `import_row` holds PII in jsonb → 30-day purge (F-109 AC-13) and no PII in logs; `createdEntityIds` must hold ids and versions only.
8. **Establishment scope:** the chosen establishment is checked with `x-establishment-scoped` paths (`/establishments/{establishmentId}/imports/…`), consistent with ADR-0014 §1 (an import batch *is* establishment-bound, unlike students).
9. **Enrollment** (F-109 AC-9) needs F-103; its enrollment FK must use the wide student key (§3.3).
10. **`Code famille`** stays in-file only (Q8).
11. **Normalization version:** F-109 calls the same `NameNormalizer`; no own folding rules.

### 13. Contract summary
- **Additive:** 23 operations, the schemas of §9.2, the codes of §9.4, the extension `x-record-scope` (documented in `info`), `CurrentUser.establishments` (new required property in a response: additive for clients; the stub and `/me` tests are updated).
- **Not breaking:** no existing path, parameter, request property or response property changes or disappears. `PageMetadata` is reused.
- **Behavioural changes:** deleting an establishment that has students → `409 establishment.inUse` (existing code); the platform console's active-student counts become real; `audit_event` gains two nullable columns (the platform audit page is unaffected).
- **Code-level:** `AuditEntry` gains an optional context; `AuditLog.uuidV7` moves to `shared.persistence.Ids`; frontend shared components move out of `features/setup`.

### 14. Risks and [VERIFY]
1. **Record scope is new** (§2): a forgotten scoped query leaks another establishment's child. Mitigation: one `StudentAccess` loader used by every service method, the contract-driven `RecordScopeSecurityIT`, and an ArchUnit rule that `StudentRepository`/`FamilyRepository` `findById` are not called from `student.internal.service` (only the scoped loaders).
2. **Arabic folding rules** (§4.3) and Latin script regex need an Arabic-speaking reviewer before merge **[VERIFY]**; later changes cost a `name_norm_version` bump and a Java migration, not data loss.
3. **Hibernate 7 `@TenantId` on the `@Id` column** of `student_numbering` **[VERIFY]** (fallback: surrogate id).
4. **Constraint trigger under RLS** (`SECURITY INVOKER`): it sees the tenant's rows only, which is what it needs; `FamilyInvariantsIT` runs as `myschool_app` **[VERIFY]**.
5. **Numbering lock contention** during an F-109 commit (seconds). Accepted for R1.
6. **`viewed` volume and re-renders** (§7.2): roughly one row per detail render; at 50 views per secretary per day this is ~10 k rows per school per year. Fine for PostgreSQL; retention is F-005.
7. **Search without trigram index:** fine up to a few thousand students per tenant **[VERIFY]** in `StudentSearchPerfIT`.
8. **Phone lookup enumeration** inside a tenant: rate-limited, no cross-tenant answer, phones hidden for invisible families. In-memory limiter is per instance (single instance in R1).
9. **`StaffDirectory` resolves names through `membership`** rows of the tenant: a user removed by deleting the membership row (not just `REVOKED`) shows as former staff. Memberships are revoked, not deleted, today.
10. **Birth-date window 30 years**, Tunisian mobile prefixes, the legal points of rule 12 (Q7) and the AR copy flagged in the design remain **[VERIFY]** with a school, counsel and a native speaker.
11. **Grant cache 60 s** (ADR-0014): a re-scoped secretary keeps the old establishment for up to 60 s on another instance.

### Gate 2 questions (recommendation first)
1. **ADR-0014 amendment "record-scoped resources" (§2).** **Recommend:** amend ADR-0014 with §1b. Draft decision: *(a) Resources whose establishment is a mutable attribute (students) or derived from children (families) use flat paths; the scope is part of the query that loads the record, and out-of-scope, unknown and other-tenant ids all answer `404 <entity>.notFound`. (b) Writes check the write-role scope on the loaded record (`403` if visible but not writable). (c) Families are visible to organization-wide grants and to grants covering the establishment of at least one of their students (archived included); out-of-scope students next to visible ones are projected as names + establishment. (d) An establishment in a request body is checked in the service (`403` out of scope). (e) Operations are marked `x-record-scope: STUDENT|FAMILY` and covered by a contract-driven IT. (f) Establishment-bound references to students use the wide key `(tenant_id, establishment_id, student_id)`, so moving a referenced student between establishments fails at the database.* *Alternative:* nest students under `/establishments/{establishmentId}/students/{id}` (ADR-0014 as is): establishment changes move the URL, OWNER search results need the establishment in each link, out-of-scope answers `403` instead of AC-28's `404`, and families still need a separate rule.
2. **ADR-0010 amendment: tenant read of the audit log (§3.5, §7.3).** **Recommend:** amend ADR-0010 §2: *policy `audit_tenant_read` (own tenant, `NOT platform_scope`); typed nullable columns `context_type`/`context_id` (the aggregate of the target; still ids only); the only tenant-scope reader is `AuditQuery.forTarget`, which requires a target or context and binds the tenant explicitly (ArchUnit).* *Alternatives:* write guardian events with target `FAMILY` (no context column, but the guardian id is lost), or write two rows per guardian event (doubles volume).
3. **Historique actor.** **Recommend:** `student → identity` dependency through a new `identity.StaffDirectory`; show the staff member's **current** roles and "Ancien membre du personnel" when they have no membership row in the tenant. *Alternative:* add `actor_role` to `audit_event` (role at the time of the event); more exact, but a user often holds several roles and every writer would need to choose one.
4. **`/me.establishments`.** **Recommend:** add the caller's accessible establishments (`EstablishmentRef[]`) to `CurrentUser`: SECRETARY and ACCOUNTANT cannot call `GET /establishments`, and the shell needs the "2+ establishments" rule everywhere. Additive, non-breaking. *Alternative:* a student-specific `GET /students/establishment-options`.
5. **Families with no student (G6 follow-up).** **Recommend:** visible to every **organization-wide** grant (in practice the OWNER; also a DIRECTOR without establishment, which F-002 allows), deletable by the OWNER only (Gate 1b). This is the natural result of "scope ALL sees everything". *Alternative:* strictly OWNER-only visibility, which needs a role special case in the scope rule.
6. **Phone lookup disclosure and sibling into an invisible family (§6.4, §6.5).** **Recommend:** when the family has no child in the caller's scope, the lookup returns guardian names, relationship and primary flag **without phones/emails**, children as names + establishment, and the secretary may still add the new child to it (`POST /families/{id}/students` requires only that the family exists in the tenant). *Alternative:* refuse sibling mode for such families (the secretary asks the OWNER), which contradicts the approved flow for siblings in another establishment.
7. **No separate duplicate-check endpoint.** **Recommend:** drop the spec's "Duplicate check for AC-10" API row: the UI only uses the `409` on save (design Q17) and F-109 uses `StudentApi.findPossibleDuplicates` in-process. *Alternative:* add `POST /student-duplicate-checks` now for a future "check while typing".
8. **`viewed` events after an action's re-render.** **Recommend:** accept them (each is a real display of the file; no de-duplication per Q2); detail links disable prefetch. *Alternative:* the BFF marks post-action renders so the backend skips the event; this lets the BFF suppress audit rows, which weakens the trail.
9. **Local seed.** **Recommend:** add the prototype's sample families and students to org A in `R__local_seed.sql` (invented data, no Keycloak change, no `down -v`). *Alternative:* no seed, data entered by hand for manual tests.

### Spec issues found while designing
- The Data table has both `Family.primaryGuardianId` and `Guardian.primary`; the design keeps only the guardian flag (one source of truth, §3.2).
- AC-23/rule 10 say OWNER or DIRECTOR delete a family; Gate 1b made it OWNER only. The spec text still shows the old rule.
- AC-28 (`404` for another establishment) contradicts ADR-0014's path check (`403`); resolved by Gate 2 Q1.
- AC-4 does not list `216 98 123 456` (no `+`/`00`); the design rejects it as `phone.invalid`. Confirm with the product owner if secretaries type it.
- "Archive an already archived student" and "restore an active one" have no code in the spec or the copy table: the design adds `409 student.invalidStatus` (frontend shows the generic conflict text).
- AC-33 says "staff display name"; the role shown under it (design §3.6) is the current role, not the role at the time (Gate 2 Q3).
- Design G12: `/me.activeTenantPlan.maxStudents` already exists for owners; the active count comes with the student list (§8).
- The spec API table's "Duplicate check" row is dropped (Gate 2 Q7).
- `docs/architecture/02-backend-modules.md` (student → identity), `04-domain-model.md` (Family, Guardian, Student, StudentNumbering, UsedMatricule) and `06-state-machines.md` (student ACTIVE ⇄ ARCHIVED) must be updated in the implementation PR, with `MT-F102-nn` scenarios in `docs/testing/manual-test-scenarios.md` and the glossary additions of design G15.

### Gate 2 decisions (2026-12-20)
The user approved the design and all nine recommendations: ADR-0014 amended with §1b "record-scoped resources" (Q1); ADR-0010 amended for the tenant read of the audit log (Q2); Historique shows current roles via `identity.StaffDirectory` (Q3); `/me.establishments` (Q4); families with no student visible to organization-wide grants, deleted by the OWNER only (Q5); phone lookup without phones for families outside scope, sibling add allowed (Q6); no separate duplicate-check endpoint (Q7); extra `viewed` events accepted (Q8); org A seeded with the prototype data (Q9). The "Spec issues found while designing" are accepted as corrections: guardian `is_primary` flag only (no `Family.primaryGuardianId`); AC-23 / rule 10 read "OWNER only"; AC-28 `404` holds (ADR-0014 §1b); `216…` without `+`/`00` is `phone.invalid`; new code `409 student.invalidStatus`; AC-33 shows the current role.

### Review follow-ups (2026-12-21)
- `/bff/families` is `POST {q}` (above). **Accepted risk:** the BFF then calls `GET /api/v1/families?q=…`, and the list pages keep `q` (which may be phone digits) in their URL so searches can be shared and bookmarked (approved design). Phone digits can therefore appear in browser history and in backend request lines; production access logs must drop query strings (deployment feature).
- `/me.establishments[]` carries the caller's roles per establishment, so write selects (registration, change of establishment) offer only establishments where the user holds OWNER, DIRECTOR or SECRETARY.
- `planUsage` is omitted when the organization has no plan limit.
- A concurrently taken automatic matricule is retried once, then answers `409 resource.conflict`.
