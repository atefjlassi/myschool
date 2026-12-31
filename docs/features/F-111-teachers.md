# F-111 — Teachers and their classes ("Mes classes")

- **Release:** R1
- **Status:** done, merged 2026-12-31 ([#51](https://github.com/atefjlassi/myschool/pull/51)) · approved (Gate 1, 2026-12-31), with the eight decisions at the end · screens drawn on a [Claude Design canvas](https://claude.ai/artifact/KMqGvfz6sJJypLB6hUHZYN), approved (Gate 1b, 2026-12-31) · design approved (Gate 2, 2026-12-31)
- **Modules:** `identity` (accesses, invitations); `academic` (classes, school years); `student` (pupils of a class). new module `teaching` for the link between them (ADR-0029)
- **Roles:** OWNER and DIRECTOR (invite teachers, choose their classes); SECRETARY and ACCOUNTANT (see who teaches a class); TEACHER (sees their classes)
- **Builds on:** F-107 (staff accesses), F-103 (classes and enrollment), F-102 (students), F-101 (school years), F-006 (one staff account per organization)
- **Followed by:** F-201 (subject of each teacher), F-202 (absences), F-203 (marks)

In this document, "school" means an establishment (établissement). "Office role" means OWNER, DIRECTOR, SECRETARY or ACCOUNTANT.

## Why
F-111 prepares absences (F-202) and marks (F-203). Before a teacher can enter them, the school must be able to say who its teachers are and which classes they have, and a teacher must see their own classes and nothing else. **Purpose confirmed by the user on 2026-12-31: preparation only, so the feature is kept small.**

The page "Mes classes" is the first, simple version of the page where absences and marks will be entered. Its pupils are minors: a teacher sees the pupils of their own classes only, and only what a class list needs.

**Success:** when F-202 starts, teachers have an access and their classes, and no rule about who sees which pupil has to be changed.

**It fails if:** a teacher can see a pupil of another class, a parent's phone or an amount of money; or a teacher who left still sees a class; or F-202 has to build the link between teacher and class again.

## User stories
- As an **owner or director**, I invite a teacher for one school, then choose their classes.
- As an **owner or director**, I add or remove a class during the year, for example when a teacher is replaced.
- As a member of the **office**, I see who teaches a class.
- As a **teacher**, I see my classes on my phone, and the pupils of each one.
- As a **secretary who also teaches**, I keep my office pages and I have "Mes classes" too.

## Words
| Term | French | Arabic **[VERIFY]** | Meaning |
|---|---|---|---|
| My classes | Mes classes | أقسامي | Page of a teacher: the classes they have in the current school year |
| Class of a teacher | Classe d'un enseignant | قسم المدرّس | One teacher in one class, from one date to another |

"Current school year" always means the rule of F-101 AC-13: the year that contains today; otherwise the next one to start; otherwise the most recent.

## Who can do what

| Action | OWNER | DIRECTOR (their schools) | SECRETARY, ACCOUNTANT | TEACHER |
|---|---|---|---|---|
| Invite, change or stop a teacher | yes | yes | no | no |
| Choose the classes of a teacher | yes | yes | no | no |
| See the teachers in "Personnel" | yes | yes | no | no |
| See the names of the teachers of a class | yes | yes | yes | no |
| See "Mes classes" | no (see "Out of scope") | with a TEACHER access too | with a TEACHER access too | yes |

### What a teacher sees of a pupil
| Data | Teacher | Why |
|---|---|---|
| Last and first name, in French and Arabic | **yes** | the class list itself |
| Matricule | **yes** | tells apart two pupils with the same name |
| Girl or boy | **yes** | Arabic texts agree with it; count of girls and boys |
| Age, birth date | no | not needed for a class list |
| Phone, e-mail or name of the parents; address | no | the office calls the family |
| Brothers and sisters, family | no | |
| Notes on the file, missing documents | no | free text written for the office |
| Money: fees, payments, late amounts, discounts, services | **never** | |
| Earlier classes, history of the file | no | |

## Acceptance criteria

### Invite and stop a teacher
- **AC-1** Given an OWNER or a DIRECTOR, when they invite someone or add an access, then the role "Enseignant" is offered. Everything in F-107 applies (invitation, list, change, stop, history), with the rights of a secretary's access, except what is written below.
- **AC-2** A TEACHER access is always for **one school**. "Toutes les écoles" is not offered; if it is sent anyway: `403 staff.accessNotAllowed`, for an OWNER too. A teacher who works in two schools has two accesses. With one school only, the school is not asked.
- **AC-3** The page "Personnel" lists teachers and their invitations. The role filter has "Enseignant".
- **AC-4** The invitation window always says that a teacher who already uses MySchool in another organization needs a second e-mail address. The text never depends on the e-mail typed (ADR-0013 §3.4).
- **AC-5** An organization can send 100 staff invitation e-mails per hour, in place of 30 (F-107 AC-15).

### Choose the classes
- **AC-6** On the page of a teacher in "Personnel", for each school where they teach and that I manage, I see their classes of the current school year. I add one or several, and I remove one after a confirmation. The link starts and ends on the day of the action.
- **AC-7** Only active classes of that school, in its current school year, can be chosen. An unknown class, or one of another school, year or organization: `404 class.notFound`. A person without an active TEACHER access in that school: `409 teacher.noAccess`. When the current year has already ended: `409 academicYear.closed`.
- **AC-8** A class can have several teachers, and a teacher several classes. The same teacher is in a class at most once at a time; adding them again changes nothing, also when two people save together.
- **AC-9** SECRETARY, ACCOUNTANT and TEACHER get `403` when they try to add or remove a class. A DIRECTOR gets `403` for a school that is not theirs.
- **AC-10** The page of a class shows the names of its teachers of today to the four office roles. A teacher who typed no name is shown with their e-mail to OWNER and DIRECTOR, and as "Nom non renseigné" to the others.

### "Mes classes"
- **AC-11** Given a person whose only role is TEACHER, when they sign in, then "Mes classes" is their home page, and the menu has nothing else about the school. With an office role too, they keep the home page and the menu of that role, and "Mes classes" is added to the menu.
- **AC-12** "Mes classes" shows the classes the teacher has **now** in the current school year: name, level, number of pupils, and the school if they teach in several. With none: "Aucune classe pour le moment. Votre école doit vous indiquer vos classes."
- **AC-13** When a teacher opens a class, they see its pupils of today, sorted by name in the language of the screen, with the data of the table above and nothing else. The answer of the server does not contain the other data. If a name is missing in one language, the other one is shown.
- **AC-14** Given a class that is not theirs now, in any school or organization, then `404 class.notFound`. All the student, family and money endpoints that exist today still answer `403` to a TEACHER. A secretary of school 1 who teaches in school 2 sees, in school 2, only their classes.
- **AC-15** A pupil who leaves the class (other class, archived, other school, enrollment cancelled) is no longer in the list from the next request. A pupil who arrives is in it. The teacher is not told where a pupil went.
- **AC-16** The pages of a teacher work on a phone 360 px wide, in French and in Arabic (RTL).

### When something stops
- **AC-17** When a TEACHER access is stopped, removed, or changed to another role or school, then the classes of this teacher in that school are removed in the same transaction. The confirmation says how many. If the access is given back, the classes are chosen again.
- **AC-18** When a class is deactivated, its teachers are removed from it. A class that has or had a teacher cannot be deleted: `409 class.inUse`, and the page offers "Désactiver", as for a class with pupils (F-103 AC-17).

### Trace and isolation
- **AC-19** Each class added or removed is written in the audit log in the same transaction. When a teacher opens the pupils of a class, one event is written: who, which class, when. Ids only: no name, matricule or e-mail in the audit rows or in the logs.
- **AC-20** New tables are tenant-owned with RLS. No request can read or change the teachers, classes or pupils of another organization (one isolation test per endpoint).
- **AC-21** When the organization is `SUSPENDED`, teachers can still read "Mes classes", and every change answers `403 organization.suspended`.

## Business rules
1. **Two conditions to see a pupil:** the person has an active TEACHER access in the school, **and** the class today. If one is missing, nothing is shown.
2. **The class is the unit.** A teacher sees all the pupils of the class. A pupil who does not take one subject, or half-class groups, are not covered.
3. **Current school year only.** When the current year changes, teachers have no class until the school chooses the new ones. Past years are not shown. The links keep their dates, for absences and marks. F-108 (rollover) may propose the classes of the year before.
4. **No limit** on teachers per class or classes per teacher.
5. **Subjects come later.** F-201 adds subjects to the link between a teacher and a class. A teacher who gives two subjects in a class has one link and two subjects. Nothing here should prevent it.
6. **Personal data of minors** (law 2004-63, INPDP): this list of data is a choice for minimal access, not a legal opinion. Whether the school must inform the parents, or declare this access **[VERIFY with a lawyer]**. How long the links between teachers and classes are kept **[VERIFY with a lawyer]**.
7. The Arabic word for a primary school teacher may differ (المعلّم / المدرّس) **[VERIFY with a native speaker]**. The app uses one word for all levels.

## Approaches considered
| | For | Against |
|---|---|---|
| **A. A class list made for teachers, with its own answer from the server** — **chosen by the user, 2026-12-31** | the pages of today stay closed to teachers; the server sends only names, matricule and girl or boy, so no field can be forgotten; ready for absences and marks | one more small set of pages |
| B. Open the present student pages to teachers, limited to their classes, and hide fields | fewer new pages | these pages hold phones, family, notes and money: one forgotten field is a leak of minors' data |
| C. A teacher sees all the pupils of their school | no classes to choose | against minimal access; R2 needs the classes anyway |
| D. Build it inside absences (F-202) | nothing is built before it is needed | F-202 becomes large, and the access rules on minors are written together with everything else |

## Data
| What | Content | Personal data |
|---|---|---|
| Teacher in a class (the only new table, tenant-owned) | teacher, school, school year, class, from, to | link between an adult and a class |
| `membership` | no new column; `TEACHER` rows always have a school | — |
| Audit | class added, class removed, class list opened by a teacher; exact codes at Gate 2 | ids only |

For the architect:
- `StaffAccessRules.MANAGED`, `StaffQueries` and the contract enums `StaffRole` and `InvitationRole` leave `TEACHER` out on purpose. "All schools" must be refused for this role in the rule itself, not only in the form.
- Changing an access (ADR-0028 §1) replaces the `membership` row, so the link to a class cannot rely on the id of that row.
- `academic` may not depend on `identity`, nor `identity` on `academic`. AC-7, AC-10 and AC-17 cross both: an SPI, an event in the same transaction, or a module above them.
- The local seed has two TEACHER accesses for all schools. They need a school, and classes, to test by hand.
- `staff_access_event` does not change: classes are not shown in the "Historique" of a person.

## API (needs; designed below)
| Need | Roles |
|---|---|
| Existing `staff` endpoints accept and return `TEACHER` | OWNER, DIRECTOR |
| Classes of a teacher in the current year: list, add several, remove | OWNER, DIRECTOR |
| Teachers of a class | read: the four office roles |
| My classes; pupils of one of my classes | TEACHER only |

## UI
Drawn on a [Claude Design canvas](https://claude.ai/artifact/KMqGvfz6sJJypLB6hUHZYN) (24 drawings), phone first for the teacher. The canvas also shows the special cases: missing information, empty class, page not loaded, nothing ticked, classes already given.

| Screen | Content |
|---|---|
| **Mes classes** (phone first) | one card per class: name, level, number of pupils, school if several; the message of AC-12 when there is none |
| **One of my classes** (phone first) | numbered list of pupils, both names, matricule; number of girls and boys |
| **Page of a teacher** in "Personnel" | block "Classes": list, add, remove |
| **Page of a class** | the names of its teachers |

Small changes, without a new screen: the role "Enseignant" in "Inviter" with the text of AC-4, and in the filter of "Personnel".

| FR | AR **[VERIFY with a native speaker]** |
|---|---|
| Mes classes | أقسامي |
| Enseignants | المدرّسون |
| Choisir les classes | اختيار الأقسام |
| Retirer de la classe | إزالة من القسم |
| Aucune classe pour le moment. Votre école doit vous indiquer vos classes. | لا توجد أقسام حاليا. على مدرستك أن تحدد أقسامك. |
| Nom non renseigné | الاسم غير مُدخل |

## Design (Gate 2, approved 2026-12-31)

Decision record: [ADR-0029](../adr/0029-teacher-classes-in-their-own-module.md). New module `teaching`.

### Table (one new migration)
| Table | Content |
|---|---|
| `teacher_class` (new) | `user_id`, `establishment_id`, `academic_year_id`, `school_class_id`, `from_date`, `to_date?`, audit columns, `version` · RLS enabled and forced · foreign keys: person to `app_user`; year by `(tenant_id, establishment_id, academic_year_id)`; class by `(tenant_id, academic_year_id, school_class_id)`, so the database refuses a class of another year or school · unique `(tenant_id, school_class_id, user_id) WHERE to_date IS NULL` (AC-8) · index `(tenant_id, user_id) WHERE to_date IS NULL` · check `to_date >= from_date` |
| `school_class` | one more unique key `(tenant_id, academic_year_id, id)`, target of the foreign key |
| `membership`, `invitation`, `staff_access_event` | no change; they already accept `TEACHER` |

### Modules
| Module | Change |
|---|---|
| `teaching` (new) | `TeacherClassService` (list, add, remove), `MyClassesService`, `TeacherClasses` (the rule), listeners · public `TeacherClassApi.teaches(userId, schoolClassId)` comes with F-202, not now |
| `identity` | `TEACHER` in `StaffAccessRules`, `StaffQueries` and the invitation; never "all schools" · event `StaffAccessEnded(userId, role, establishmentId)` published where an access is stopped (`StaffGrants.stop`) · public `TeacherAccesses`: lock and check an active TEACHER access; names and e-mails of teachers |
| `academic` | event `SchoolClassDeactivated(schoolClassId)`, for a class and for a level with its classes |
| `student` | `StudentApi.pupilsOfClass(classId)` returns `ClassPupil(names, matricule, gender)`; `StudentApi.pupilCounts(classIds)`. Same definition of "in the class" as F-103 AC-7 |

### Operations
| Operation | Steps, in one transaction |
|---|---|
| Add classes | scope of the caller → lock the accesses of the person, active TEACHER in this school, else `409 teacher.noAccess` → current year not ended, else `409 academicYear.closed` → lock the classes in id order, each active and of this year, else `404 class.notFound` → insert the missing links from today → one audit event per class. All or none |
| Remove a class | scope → link open, else `404 class.notFound` → close it today → audit |
| Access stopped, removed, changed | `identity` stops the row → event → close the open links of this person in this school → audit, one per class |
| Class or level deactivated | `academic` saves → event → close the open links of the class → audit |
| My classes | TEACHER accesses with a school → current year of each → open links of active classes → counts. No audit |
| Pupils of my class | the two conditions, else `404 class.notFound` → audit `teacherClass.viewed` → pupils |

- **Two people at the same time:** adding locks the person first, then the classes. Stopping locks the person, deactivating locks the class, so neither can pass an addition. The unique index covers two identical additions.
- **After a stop:** the rights are cached for at most 60 seconds on another server (F-002), but the links are read from the database at each request, so the classes disappear at once.
- **Audit codes:** `teacherClass.added`, `teacherClass.removed`, `teacherClass.viewed`; target `SCHOOL_CLASS`, context `APP_USER` (the teacher). Ids only.

### API
In `docs/api/openapi.yaml`, tag `teachers`.

| Method and path | Roles | Use |
|---|---|---|
| `GET /establishments/{e}/teachers/{userId}/classes` | OWNER, DIRECTOR | classes of a teacher in the current year of this school |
| `POST /establishments/{e}/teachers/{userId}/classes` | OWNER, DIRECTOR | add several |
| `POST /establishments/{e}/teachers/{userId}/classes/{schoolClassId}/remove` | OWNER, DIRECTOR | remove one |
| `GET /establishments/{e}/academic-years/{y}/school-classes/{schoolClassId}/teachers` | the four office roles | names; e-mail and id for OWNER and DIRECTOR only |
| `GET /my-classes` | TEACHER | classes by school, with the number of pupils |
| `GET /my-classes/{schoolClassId}` | TEACHER | the class and its pupils, in one answer |

- The classes to choose from come from `getClassOverview`, which exists.
- `StaffRole` and `InvitationRole` get `TEACHER`. This adds a value to two answers; the only client is our frontend.
- The lists are not paged: a class has some tens of pupils. The page sorts by name in its own language.
- The pupils have no id in the answer. F-202 will add it when it is needed.

### Frontend
- `features/teaching`: data, actions, `MyClasses`, `MyClass`, `TeacherClassesCard`, `ChooseClassesDialog`, `ClassTeachers`. Pages `/my-classes` and `/my-classes/[schoolClassId]`.
- A person with only the TEACHER role gets "Mes classes" at `/`, with the chalkboard. On a phone the menu button disappears when the menu has one entry.
- "Mes classes" in the menu for TEACHER, under "Classes" for a person who also has an office role.
- `InviteDialog` and `AccessDialog`: role "Enseignant", no "Toutes les écoles" for it; title and buttons stay visible when the window is too tall.
- `StopDialog` names the classes that will be removed (AC-17).

### Local test data
`teacher.a@` gets a school (Les Oliviers) and two classes. `teacher.b@` keeps an access without a school, because El Amal has no school yet: they see the empty page.

### Build in parts, one branch
1. **Accesses:** TEACHER in the rules, invitation, list, events of `identity` and `academic`.
2. **Classes:** migration, module `teaching`, all endpoints, isolation and role tests.
3. **Screens:** the 24 drawings, French and Arabic, local data, `MT-F111` scenarios, diagrams.

### Where each criterion is tested
| Criteria | Test |
|---|---|
| AC-1 to AC-5 | unit table of `StaffAccessRules` with TEACHER (caller × place); `StaffInvitationIT`, `StaffListIT`; component test for the text of AC-4 |
| AC-6 to AC-9 | `TeacherClassIT`: add, remove, another school, another year, no access, ended year, the same class added twice at the same moment |
| AC-10 | `TeacherClassIT`: what each of the four roles receives |
| AC-12, AC-13, AC-15 | `MyClassesIT`; the JSON of a pupil has exactly the allowed fields |
| AC-14 | contract test: `TEACHER` in two operations only; the present role tests stay; a secretary of school 1 who teaches in school 2 |
| AC-17, AC-18 | `TeacherClassIT`: stop, change, deactivate a class and a level; stop during an addition; a failure of the listener cancels the stop |
| AC-19 to AC-21 | audit and log checks, isolation harness with the new table, suspended organization |
| AC-11, AC-16, screens | component tests; stub browser tests at 360 px, FR and AR, accessibility |

### Points to know
1. **A `TEACHER` with "all schools" in the database opens nothing.** No real school has one, because nobody could give it before F-111.
2. **A class with a teacher added by mistake can no longer be deleted,** only deactivated (AC-18). The alternative, deleting a link of the same day, would lose the trace of who could see these pupils.
3. **`GET /my-classes/{schoolClassId}` writes an audit event,** like the page of a student (F-102).

## Out of scope
Removed on 2026-12-31 to keep F-111 small. They can be added later:
- choosing classes in the invitation: the school chooses them after the teacher has accepted;
- choosing the classes of a later school year in advance: the next year becomes the current one when the old one ends;
- adding a teacher from the page of a class; number of teachers in the page "Classes"; classes of each teacher in the list "Personnel";
- earlier classes on the page of a teacher; classes in the "Historique".

Also out:
- Subjects (F-201), absences (F-202), marks (F-203), timetable.
- A page for one pupil, search, print or export for a teacher.
- Main teacher of a class (professeur principal), groups inside a class.
- Inviting many teachers at once from a list or an Excel file.
- Names of teachers in French **and** Arabic: they come with report cards (F-205), as said in F-107.
- An owner who also teaches: only MySchool can change the access of an owner, so an owner cannot be a teacher of a class. To decide with F-202 and F-203.
- A page where the school reads who opened which class: the events are kept, the page is F-005. The "Historique" of a pupil does not show them.

## Decisions (approved 2026-12-31)
These were recommendations; the user approved all of them.
1. **Pages made for teachers** (approach A). The student pages of today stay closed to them.
2. **Data of a pupil:** names in both languages, matricule, girl or boy. No parent's phone.
3. **Classes are chosen after the teacher has accepted**, on their page in "Personnel", for the current school year.
4. **Only the owner and the director** invite teachers and choose their classes.
5. **A teacher access is for one school**, never "Toutes les écoles".
6. **When an access stops, its classes are removed** and do not come back.
7. **100 invitation e-mails per hour** in place of 30.
8. **One audit event each time a teacher opens a class.**

## Open questions
None that blocks the drawings. The **[VERIFY]** points need a lawyer (information of parents, how long data is kept) and a native speaker (Arabic words).
