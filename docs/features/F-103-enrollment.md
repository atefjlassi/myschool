# F-103 — Enrollment into classes

- **Release:** R1
- **Status:** approved with its screens (2026-12-22), implemented on `feature/f-103-enrollment`
- **Modules:** `student` (enrollment), `academic` (levels, classes, students per class)
- **Roles:** OWNER, DIRECTOR, SECRETARY (write); ACCOUNTANT (read); TEACHER, PARENT, STUDENT none in R1
- **Depends on:** F-101 (school years, levels, classes), F-102 (students)
- **Feeds:** F-109 (import enrolls students), F-104 (fees depend on the level), F-108 (rollover), F-202 to F-206 (attendance, marks, certificates)

## Why
A school works by class: "who is in 7B1?", "how many places are left in 5A?", "which pupils have no class yet?". Today MySchool knows the students and the classes but not the link between them, so none of these questions has an answer, and fees (F-104) and the Excel import (F-109) are blocked. The class is also missing from screens already approved in the UI redesign.

## User stories
- As a **secretary**, I register a new pupil with a level, and a class when it is known, so that registration takes one form.
- As a **secretary**, I see the pupils without a class and put several of them in a class at once, so that a mid-year onboarding or a September start does not take days.
- As a **director**, I open a class and see its pupils and the places left, so that I can balance the classes.
- As a **director**, I move a pupil to another class during the year, and the earlier class stays known, so that later absences and marks are read correctly.
- As an **owner**, I filter pupils by level and class across my establishments.

## Terms
| Term | French | Arabic | Meaning |
|---|---|---|---|
| Enrollment | Inscription en classe | الترسيم | A student in a school year, at a level, and in a class once it is known |
| Not enrolled | Non inscrit cette année | غير مرسّم هذه السنة | No enrollment for the school year |
| Without a class | Sans classe | دون قسم | Enrolled at a level, class not chosen yet |
| Change class | Changer de classe | تغيير القسم | Same year, same enrollment, another class |

Arabic **[VERIFY]** with a native speaker. "Nouvelle inscription" stays the name of the registration of a new student (F-102).

## Acceptance criteria

### Enroll
- **AC-1** Given an active student and a school year of their establishment, when a user with write access chooses a level offered that year, then the student is enrolled in that year. The class is optional. A level offered by section (2ème to 4ème secondaire) is chosen with its section.
- **AC-2** Given a class is chosen, then it is an active class of that year, establishment and level; otherwise a field error. Choosing a class first fills the level.
- **AC-3** A student has at most one enrollment per school year (`409 enrollment.alreadyEnrolled`), also when two users save at the same time. School years belong to an establishment, so a pupil who moves during the year (AC-12) has an ended enrollment in the old one and a new one in the other.
- **AC-4** The school year proposed is the current one (F-101 AC-13). When a later year exists, it can be chosen, so that next year is prepared before the summer. A year that has ended is read-only (`409 academicYear.closed`).
- **AC-5** The registration form and "Ajouter un frère / une sœur" have the optional fields Niveau and Classe, for the current year. The student and the enrollment are saved together or not at all.

### Places in a class
- **AC-6** Given a class with a number of places, when a pupil would go over it, then the user is warned ("7B1 : 30 places, 31 élèves") and can confirm. It is never blocked. A class without a number of places gives no warning.
- **AC-7** The number of pupils of a class counts active students enrolled in it, archived ones excluded.

### Change, remove, archive
- **AC-8** Given a student enrolled in 7B1, when their class or level is changed with an effective date (today by default, within the year, not in the future), then the enrollment shows the new class, and the earlier class with its dates stays visible on the student's page.
- **AC-9** "Annuler l'inscription en classe" cancels an enrollment made by mistake, after a confirmation. It is refused once something depends on it (`409 enrollment.inUse`: marks, absences, fees, later features).
- **AC-10** When a student is archived, their enrollment of the current year ends on the archive date. They leave the class's list and count. Enrollments of later years are cancelled.
- **AC-11** When an archived student is restored in the same school year, they return to their class if it is still active; otherwise they are without a class.
- **AC-12** When an OWNER moves a student to another establishment of the organization (F-102 AC-24), then the enrollment of the current year ends in the old one, a new level and class can be chosen in the new one, and past years stay where they took place. This replaces the refusal planned in F-102.
- **AC-13** A student with an enrollment cannot be deleted (`409 student.inUse`, F-102 AC-23). A registration made by mistake is deleted after its enrollment is cancelled (AC-9).

### Classes
- **AC-14** The page "Classes" lists the active classes of a school year by level, with pupils, places and places left, and the number of pupils without a class per level.
- **AC-15** A class page lists its pupils (name in both languages, matricule, age, gender, guardian's phone), with the number of girls and boys. Lists show the age, never the birth date (F-102 AC-19c).
- **AC-16** From a class, "Ajouter des élèves" shows the establishment's active students of that level without a class, then those not enrolled that year. Up to 100 are added at once, all or none, with the warning of AC-6.
- **AC-17** A class or level with active pupils cannot be deactivated (`409 class.hasStudents`, with their number): they are moved first. This completes F-101 AC-8a. A class with any enrollment, past ones included, cannot be deleted (`409 class.inUse`).

### Shown everywhere
- **AC-18** The class of the current year appears where the approved screens show it: student list (column, filters Niveau and Classe, "Sans classe", "Non inscrit"), student page, siblings, children of a family (list and page), registration summary, pupils per class in Paramètres → Classes.
- **AC-19** The tab totals of the student list (F-102 AC-19a) follow the level and class filters.
- **AC-20** A missing class does not make a file "À compléter", which stays about official documents. Home shows "Élèves sans classe" with its own link.

### Access, isolation, audit
- **AC-21** A DIRECTOR or SECRETARY enrolls only students of their establishments. An ACCOUNTANT reads. TEACHER, PARENT and STUDENT get `403`.
- **AC-22** A sibling in an establishment outside the user's scope shows name and establishment only, never the level or class (F-102 AC-28).
- **AC-23** Tenant isolation: every new table is tenant-owned with RLS. Another organization can read or change nothing by id, class, filter or bulk action.
- **AC-24** Enrolling, changing class, cancelling and ending write an audit event in the same transaction and appear in the student's Historique. Bulk actions write one event per student. No name in logs or audit rows.
- **AC-25** Every screen works in French and Arabic (RTL) and on a phone.

## Business rules
1. **Level first, class later.** Families register for "7ème année" before the classes are formed, and fees (F-104) depend on the level. **[VERIFY with a school]**
2. **Same establishment.** A student is enrolled only in the establishment that holds their file. A pupil who goes from the group's primary school to its collège is moved by the OWNER in the summer (AC-12), one by one in R1; doing it for a whole level belongs to F-108.
3. **No check of age or previous year.** Repeating a year, skipping one or a late start are allowed without a warning.
4. **Effective date.** From one class to the next there is no gap and no overlap.
5. **School years.** Past years are read-only (ADR-0005 §6). The year is never chosen automatically without being shown.
6. **Plan limit** (F-004) still counts active students, enrolled or not.
7. Ministry declarations and official enrollment numbers are not covered **[VERIFY what a private school must declare]**.

## Data
All tenant-owned, RLS `ENABLE` + `FORCE`, `version`, audit columns, module `student`. The architect designs types and indexes.

| Entity | Fields | PII |
|---|---|---|
| `Enrollment` | student, establishment, school year, offered level, class (optional), `enrolledOn`, `endedOn?`, `endReason?` (`ARCHIVED`, `ESTABLISHMENT_CHANGED`) | link between a minor and a class |
| `EnrollmentPlacement` | enrollment, offered level, class (optional), `fromDate`, `toDate?` | same |

- Audit actions: `enrollment.created`, `enrollment.placementChanged`, `enrollment.ended`, `enrollment.cancelled`, `enrollment.reopened`; target `STUDENT`.
- **For the architect, AC-12:** ADR-0014 §1b (f) makes such a table reference the student by `(tenant_id, establishment_id, student_id)`. With it, a student who has any past enrollment could never change establishment. The establishment of an enrollment is a fact of that year, not the student's current one, so the rule needs an amendment.
- **For the architect, modules:** `student` will use `AcademicStructureApi` (new dependency `student → academic`). `academic` needs the number of pupils per class without depending on `student`: an SPI, like `ActiveStudentCounts`.

## API (needs; the architect designs paths and schemas in `openapi.yaml`)
| Need | Roles |
|---|---|
| Enroll a student; change level or class with a date; cancel | OWNER, DIRECTOR, SECRETARY |
| Enrollments of a student with their placements | + ACCOUNTANT |
| Classes of a year with pupils, places, pupils without a class per level | + ACCOUNTANT |
| Pupils of a class; candidates for a class; add several at once | read: + ACCOUNTANT |
| Student list: filters level, class, without a class, not enrolled; class in each row and its counts | existing roles |
| Class of the current year in student, sibling and family responses; level and class in the registration | existing roles |
| Levels and classes readable by SECRETARY and ACCOUNTANT (today OWNER and DIRECTOR only) | + SECRETARY, ACCOUNTANT |
| Internal: enroll from the import (F-109), cancel for its undo | — |

## UI
| Screen | State |
|---|---|
| Student list, student page, family list and page, registration, Paramètres → Classes | **Approved** in `docs/design/ui-redesign/`; the class is added where it was left out. The registration form gets Niveau next to Classe (small change, to show) |
| "Classes" (sidebar, Administration) and the class page | **New: mockups to approve before code** |
| Dialogs "Changer de classe" and "Ajouter des élèves"; card "Élèves sans classe" on home | **New: mockups to approve before code** |

Empty and error states: no class yet (link to Paramètres), class full (warning), nobody without a class, class changed by someone else in the meantime.

## Design (Gate 2, approved 2026-12-22)

### Tables (migration, module `student`)
`enrollment`: `student_id`, `establishment_id`, `academic_year_id`, `enrolled_on`, `ended_on?`, `end_reason?`.
- `UNIQUE (tenant_id, student_id, academic_year_id)` (AC-3).
- Student by `(tenant_id, student_id)`; year by `(tenant_id, establishment_id, academic_year_id)`.
- `CHECK`: `ended_on` and `end_reason` together, `ended_on >= enrolled_on`.

`enrollment_placement`: `enrollment_id`, `academic_year_id`, `offered_level_id`, `school_class_id?`, `from_date`, `to_date?`.
- Enrollment by `(tenant_id, academic_year_id, enrollment_id)`, level by `(tenant_id, academic_year_id, offered_level_id)`, class by `(tenant_id, academic_year_id, offered_level_id, school_class_id)`: the database refuses a class of another year or level (AC-2). `school_class` gets the matching unique key.
- One open placement per enrollment (partial unique index on `to_date IS NULL`).
- Indexes on `(tenant_id, school_class_id)` and `(tenant_id, offered_level_id)` for open placements.

No existing row changes: today's students are simply "not enrolled".

### Move to another establishment (ADR-0014 amendment, §1b (g))
> An enrollment is a fact of its school year. It references the student by `(tenant_id, student_id)` and carries its own establishment through the year. The wide key of (f) stays for records bound to the student's *current* establishment. Scope: an enrollment is read with its student; writes also need the write role in the enrollment's establishment.

`changeEstablishment` ends the current enrollment the day before (or removes it when it started that day), cancels later ones, then moves the student, in one transaction.

### Modules
- New dependency `student → academic`. No cycle: `academic` keeps `platform` and `shared` only.
- `AcademicStructureApi` gains `findYear`, `findOfferedLevel` and `lockClass(id)`.
- New SPI in `academic`: `ClassStudents.activeInClass(id)` and `activeAtLevel(id)`, implemented by `student`. Used for AC-17 (`409 class.hasStudents`) when a class or a level is deactivated.
- The student list joins only `student` tables. Level and class names come from `AcademicStructureApi`.

### Concurrency
Lock order: classes by id, then the matricule numbering, then students by id. Adding students and deactivating a class both lock the class row, so the capacity warning and AC-17 hold when two people save together.

### Restore (AC-11)
Same enrollment reopened, with a new placement from today in the last class if it is still active, otherwise at the level without a class.

### Choices to know
1. **The capacity warning comes from the server** (`409 class.overCapacity`, then `confirmOverCapacity`), like the possible duplicate of F-102.
2. **The students of a class use the student list** (`listStudents?schoolClass=`): one search, one paging, one scope rule.
3. **Classes of a past year** list the students still in the reader's scope. A student who moved to another school of the group is not in them.
4. `listAcademicYears` opens to SECRETARY and ACCOUNTANT (read only), for the year choice.

### Build in four parts, one branch
A. Tables, enroll, change, cancel, registration. B. Archive, restore, move, deactivation rules. C. Class overview, add several, list filters and counts. D. Screens. Each part is tested before the next.

### Tests
Every AC has a test. Beyond them: tenant isolation of each new operation, a DIRECTOR of another establishment on each one, two concurrent enrollments, two concurrent additions to a class with one place left, and the list with 5,000 enrolled students under its current time budget.

## Out of scope
- Automatic balancing of classes, waiting lists, online pre-registration.
- Printed class lists and certificates (F-206), any export.
- Moving everyone to the next year (F-108).
- Fees by level (F-104), absences and marks (R2), teachers of a class (F-201).

## Impact on other specs
- **F-101 AC-8a:** a level or class with active pupils is no longer deactivated (AC-17).
- **F-102 AC-24:** a move to another establishment becomes possible with an enrollment (AC-12).
- **F-109:** its "Niveau", "Section" and "Classe" columns follow AC-1 and AC-2; a missing class is a warning, an unknown one an error; "class over capacity" stays a warning (AC-6).

## Decisions (Gate 1, 2026-12-22)
The product owner approved the spec and every recommendation below.

1. **Level without a class.** **Recommend:** the level is enough, the class comes later. *Alternative:* a class is always required (simpler, but pupils registered before September stay "not enrolled").
2. **Full class.** **Recommend:** warn and let the user confirm. *Alternative:* block, or let only the OWNER or DIRECTOR confirm.
3. **Changing class during the year.** **Recommend:** keep the earlier class with its dates. *Alternative:* overwrite (simpler, but marks and absences of R2 would lose their class).
4. **Who enrolls and changes class.** **Recommend:** OWNER, DIRECTOR and SECRETARY. *Alternative:* the SECRETARY enrolls, only OWNER and DIRECTOR change a class.
5. **Class with pupils.** **Recommend:** it cannot be deactivated until they are moved. *Alternative:* deactivate it and leave them without a class.
6. **Move to another establishment of the group.** **Recommend:** allowed, past years stay in the old one. *Alternative:* cancel the enrollment by hand first (loses the history).
7. **Pupils without a class.** **Recommend:** their own filter and card on home, not in "À compléter". *Alternative:* count them in "À compléter".
8. **"Classes" in the sidebar.** **Recommend:** a page for daily work (pupils, places), while Paramètres creates classes. *Alternative:* everything in Paramètres, which secretaries cannot open.
