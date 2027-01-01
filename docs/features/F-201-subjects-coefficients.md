# F-201 — Subjects, coefficients and the subjects of each teacher

- **Release:** R2
- **Status:** approved (Gate 1, 2026-12-31), with the decisions at the end · screens drawn on a [Claude Design canvas](https://claude.ai/artifact/TBm2TDG9AUZrKQwRszGS8E), approved (Gate 1b, 2026-12-31) · technical design approved (Gate 2, 2026-12-31)
- **Modules:** `academic` (subjects, coefficients, catalog); `teaching` (subjects of a teacher in a class); `shared` (comparison of names)
- **Roles:** OWNER and DIRECTOR (write); SECRETARY and ACCOUNTANT (see the subjects and teachers of a class); TEACHER (sees their own subjects)
- **Builds on:** F-101 (levels, sections, catalog), F-111 (classes of a teacher)
- **Followed by:** F-203 (marks), F-204 (averages), F-205 (bulletins), F-202 (absences)

In this document, "school" means an establishment (établissement). "Level" means an offered level of one school year, with its section when it has one: "7ème année", "4ème Mathématiques".

## Why
Marks, averages and bulletins all need the same two facts: which subjects a level has, and how much each one counts. Today MySchool knows neither. It also knows which classes a teacher has, but not what they teach there, so it could not say whose marks to expect.

**Success:** a director prepares the subjects of a whole collège in a few minutes, by checking a list and not by typing it. When F-203 starts, MySchool knows for each class which subjects need marks, and from whom.

**It fails if:** a coefficient in MySchool differs from the one the school uses and nobody was asked to check it; or a school cannot add its own subject; or F-203 has to change the link between a teacher and a class.

## User stories
- As an **owner or director**, I fill the subjects of a level from the usual Tunisian list, then correct what is different in my school.
- As an **owner or director**, I add a subject that only my school teaches, such as robotics, and say whether it counts in the average.
- As an **owner or director**, I say which subjects a teacher gives in each of their classes.
- As a member of the **office**, I see who teaches what in a class, and which subjects have no teacher yet.
- As a **teacher**, I see my subjects in "Mes classes".

## Acceptance criteria

### Subjects of a level
- **AC-1** Given an OWNER or a DIRECTOR, when they open "Matières" in the settings of a school, then they see the active levels of the current school year, grouped by cycle, each with its number of subjects, the total of its coefficients, and what is left to complete. Preschool levels are not shown.
- **AC-2** Given a level without subjects, when I choose "Remplir avec les matières habituelles", then I see the list of the catalog for this level and section, and nothing is saved before I confirm. I can do it for several empty levels at once. A level that already has subjects is never changed by this action.
- **AC-3** The preview and the page say: "Coefficients indicatifs. Comparez-les avec le bulletin de votre école."
- **AC-4** Given a level, I add a subject, change its coefficient, change the order, or remove it. The order is the one the bulletin will use.
- **AC-5** A subject has a name in French and in Arabic, both required, because it prints on the bulletin. The same name twice in a school, ignoring capitals and accents, in either language: `409 subject.duplicateName`.
- **AC-6** A subject created by the school can be used in several levels, with a different coefficient in each. Renaming it changes the name in all levels of the school.
- **AC-7** A coefficient is a number above 0 and up to 20, with at most two decimals (1,5 and 2,5 are common). Anything else: `400` with an error on the field. It is typed and shown with a comma in French.
- **AC-8** For each subject of a level: "Compte dans la moyenne" yes or no. If yes, the coefficient may stay empty for now; the level is then marked "À compléter" with the number of missing coefficients. If no, there is no coefficient.
- **AC-9** The usual list gives coefficients only for the levels marked "checked enough" in the annex. For the other levels it gives the names in order, the coefficients stay empty, and the level is "À compléter". The preview says which levels are in this case.
- **AC-10** Two people change the same level at the same time: the second one gets `409` and sees the new values, and nothing is lost silently.
- **AC-11** Given a subject of a level that a teacher gives or gave, when I remove it, then `409 subject.inUse`, and the page offers "Retirer de ce niveau": it is hidden, no teacher has it any more from today, and it can be put back. The confirmation says how many teachers it concerns.
- **AC-12** When the school year has ended, every change answers `409 academicYear.closed`.

### Subjects of a teacher
- **AC-13** On the page of a teacher in "Personnel", each class shows their subjects. I tick them in the list of the level of this class, when I add the class or later.
- **AC-14** "Toutes les matières" ticks them all, for a primary school teacher who has the class for almost everything.
- **AC-15** A class without a chosen subject stays valid and shows "Matière à préciser". The links that exist today (F-111) start like this, and the teacher keeps seeing the class.
- **AC-16** The same subject may have several teachers in a class. The page shows who already gives it, and does not refuse.
- **AC-17** A subject that is not in the level of the class: `404 subject.notFound`. A class the teacher does not have today: `404 class.notFound`.
- **AC-18** A subject starts and ends on the day of the action and keeps its dates. When a class is removed from a teacher (F-111 AC-6, AC-17, AC-18), its subjects end in the same transaction.

### See
- **AC-19** The page of a class shows to the four office roles its subjects in order, with the teachers of each one, and "Sans enseignant" where there is none. The coefficient is shown too. Names and e-mails follow F-111 AC-10.
- **AC-20** "Mes classes" shows to a teacher their own subjects in each class, in the language of the screen. No coefficient, and nothing about the other teachers.

### Rights, trace, isolation
- **AC-21** SECRETARY, ACCOUNTANT and TEACHER get `403` for every change, and for the page "Matières". A DIRECTOR gets `403` for a school that is not theirs.
- **AC-22** Each change of a subject, coefficient or teacher's subject is written in the audit log in the same transaction, with the old and new coefficient. No name of a person in the audit rows or the logs.
- **AC-23** New tables of the school are tenant-owned with RLS, with one isolation test per endpoint. The catalog is shared and read-only.
- **AC-24** When the organization is `SUSPENDED`, reading works and every change answers `403 organization.suspended`.
- **AC-25** The pages work in French and Arabic (RTL). "Mes classes" works at 360 px; "Matières" is made for a computer and stays usable on a phone.

## Business rules
1. **The level decides, not the class.** All classes of a level have the same subjects and coefficients.
2. **One coefficient for the whole school year.** Changing it changes the year, including the terms already finished. F-204 decides what happens once averages or bulletins exist.
3. **The catalog is a starting point.** A new catalog release never changes a school's own list (ADR-0005).
4. **Nothing is filled in silently.** Schools that already use MySchool start with empty levels and fill them in one action. The setup wizard does not change.
5. **Options.** In 3ème and 4ème secondaire each pupil takes one optional subject **[VERIFY]**. Nothing about options is in F-201: marking a subject as optional and saying which pupil takes it both come with F-203. Until then the school adds the options it offers as normal subjects that do not count in the average. How an option counts (perhaps only the points above 10) is for F-204 **[VERIFY]**.
6. **Year coefficient, not bac coefficient.** One source gives lower coefficients at the bac exam than during the year in Économie et gestion. MySchool stores the ones of the year.
7. **No domains.** Subjects are not grouped by domain (مجالات) at any level, primary included (confirmed by the user, 2026-12-31). One flat list of subjects per level is enough everywhere.
   **Primary: names without coefficients.** No source with primary coefficients was found, so MySchool leaves them "À compléter" and does not invent them. The values must come from a real primary bulletin **[VERIFY]**. If all subjects count the same, the school enters 1 everywhere.
8. **Parts of a subject** (at the collège, Arabic is 2 for writing, 1 for text study, 1 for oral) belong to the way a mark is calculated: F-203 and F-204.

## Data
| What | Content | Personal data |
|---|---|---|
| Catalog subject (shared) | code, names FR and AR | no |
| Catalog subject of a level and section (shared) | usual coefficient or none, order | no |
| Subject (tenant-owned, per school) | names FR and AR, link to the catalog when it comes from it | no |
| Subject of a level (tenant-owned) | offered level, subject, coefficient `NUMERIC(4,2)`, counts or not, order, active | no |
| Subject of a teacher in a class (tenant-owned) | child of `teacher_class` (ADR-0029), subject of the level, from, to | link between an adult and a class |

For the architect:
- A subject of a teacher must belong to the level of the class. The database should refuse anything else, as it does for the year of a class.
- `offered_level` already belongs to one school year, so a new year gets its own coefficients. F-108 will copy them.
- `academic` may not depend on `teaching`: AC-11 needs an event or an SPI, as in F-111.

## API (needs; designed below)
| Need | Roles |
|---|---|
| Usual subjects of a level (catalog) | OWNER, DIRECTOR |
| Levels with their subjects: list, fill from the catalog, change one level | OWNER, DIRECTOR |
| Subjects of the school: create, rename | OWNER, DIRECTOR |
| Subjects of a teacher in a class: change | OWNER, DIRECTOR |
| Subjects and teachers of a class | read: the four office roles |
| `/my-classes`: subjects added | TEACHER |

## UI
Drawn on a [Claude Design canvas](https://claude.ai/artifact/TBm2TDG9AUZrKQwRszGS8E) (25 drawings), in French and Arabic, with the phone and the special cases. Reviewed for use and accessibility on 2026-12-31; the rules that came out of it:
- **Saving a level:** a changed row says "Non enregistré"; the bar with "Annuler" and "Enregistrer" stays at the bottom of the screen and never hides the field in use. With an error, it names the subject and links to its field, and nothing typed is lost.
- **Removing a subject no teacher has** is one more unsaved change: the row stays, crossed out, with "Remettre". Only a subject that teachers have asks for a confirmation (AC-11).
- **Choosing the subjects of a teacher:** the title and the buttons stay in sight, only the list scrolls. "Les mêmes matières aussi dans" gives the same subjects to the other classes this teacher has at the same level.
- **Page of a class:** two tabs, "Élèves" and "Matières et enseignants". The link to "Personnel" is for OWNER and DIRECTOR only.
- **Order** is changed with two buttons per row, never only by dragging.

| Screen | Content |
|---|---|
| **Matières** (new tab in the settings of a school) | levels by cycle, state of each one, "Remplir avec les matières habituelles" |
| **Subjects of a level** | table: order, subject, coefficient, counts; add, remove; total |
| **Fill** (window) | levels to fill, preview, the text of AC-3 |
| **Page of a teacher** (changed) | subjects of each class, window to tick them |
| **Page of a class** (changed) | subjects, coefficients, teachers, "Sans enseignant" |
| **Mes classes** (changed) | subjects of the teacher on each card |

| FR | AR **[VERIFY with a native speaker]** |
|---|---|
| Matières | المواد |
| Remplir avec les matières habituelles | ملء القائمة بالمواد المعتادة |
| Compte dans la moyenne | تُحتسب في المعدل |
| À compléter | للإكمال |
| Matière à préciser | المادة غير محددة |
| Sans enseignant | دون مدرّس |
| Toutes les matières | كل المواد |

Empty states: no level open yet (link to "Niveaux"); level without subjects (button to fill).

## Design (Gate 2, approved 2026-12-31)

Decision record: [ADR-0031](../adr/0031-subjects-per-level-and-year.md).

### Tables (three new migrations: catalog, subjects of the schools, subjects of the teachers)
| Table | Content |
|---|---|
| `catalog_subject` (shared) | `code` unique, `label_fr`, `label_ar`, `catalog_version`, `retired_in?` · read-only for the application, like the rest of the catalog |
| `catalog_level_subject` (shared) | `level_id`, `section_id?`, `subject_id`, `coefficient NUMERIC(4,2)?` (empty = not checked), `sort_order`, `catalog_version` · unique (level, section, subject) · section allowed at this level by foreign key |
| `subject` (school, RLS) | `establishment_id`, `catalog_subject_id?`, `name_fr`, `name_ar`, `name_fr_key`, `name_ar_key` · unique per school on each key (AC-5) and on `catalog_subject_id` |
| `level_subject` (school, RLS) | `establishment_id`, `academic_year_id`, `offered_level_id`, `subject_id`, `counted`, `coefficient NUMERIC(4,2)?`, `sort_order`, `active` · unique (level, subject) · check: above 0, at most 20, and empty when not counted · deleted with its level, which is possible only for a level without classes |
| `teacher_class_subject` (school, RLS) | `teacher_class_id`, `school_class_id`, `offered_level_id`, `level_subject_id`, `from_date`, `to_date?` · open at most once per teacher, class and subject · foreign keys: link and class; class and level; level and subject |
| `school_class`, `teacher_class` | one more unique key each, target of these foreign keys |

All tables of the school have `tenant_id` first in their keys, audit columns and `version`. The catalog release is number 3 (existing: 1 levels, 2 school calendar).

### Modules
| Module | Change |
|---|---|
| `academic` | `SubjectService`, `LevelSubjectService`, `UsualSubjects` · public: `AcademicStructureApi.levelSubjects(levelIds)`, record `LevelSubjectRef` · SPI `LevelSubjectUse` · event `LevelSubjectWithdrawn(levelSubjectId)` |
| `teaching` | `TeacherSubjectService`; `TeacherSubjectLinks` closes the subjects of teachers: with the class (called by `TeacherClassLinks`), or when the subject leaves the level (`LevelSubjectWithdrawn`), and implements `LevelSubjectUse` |
| `shared` | `text.TextFolding`, moved from `student` with its tests; `NameNormalizer` calls it, same results |

### Operations
| Operation | Steps, in one transaction |
|---|---|
| Fill (AC-2) | year open, else `409 academicYear.closed` → lock the levels in id order → each active and without subject, else `409 level.hasSubjects` → create the missing subjects of the school → copy the lines → audit. All or none |
| Save a level (AC-4, AC-7, AC-8) | year open → lock the level → version, else `409 resource.conflict` → checks, errors on `subjects[i]` → create, change, reorder; a missing subject is deleted when it was never used, otherwise withdrawn → version + 1 → audit |
| Withdraw (AC-11) | a teacher has it today and the request does not name it in `confirmedWithdrawals`: `409 subject.inUse`, nothing is saved, so a teacher added in the meantime is never forgotten. With it: hidden, event, the open rows of the teachers are closed today, audit |
| Put back | the subject is in the saved list again: the same row becomes active; teachers are chosen again |
| Subjects of a teacher (AC-13 to AC-18) | lock the person → year open → lock the levels, then the classes → the teacher has each class today, else `404 class.notFound` → each subject active in the level, else `404 subject.notFound` → close what is no longer ticked, open what is new → audit |
| "Les mêmes matières aussi dans" | same operation with several classes of the same level: each one gets exactly this list |

- **Order of the locks:** person, levels, classes, as in F-103 and F-111. A subject cannot be withdrawn while it is being given.
- **Removed and given again on the same day:** a new row. The old one keeps its dates.
- **Subjects of a school that no level uses** stay in the list to choose from. They are not deleted in F-201.
- **Audit codes:** `subject.created`, `subject.renamed`, `levelSubjects.filled`, `levelSubject.added`, `levelSubject.changed`, `levelSubject.removed` (one event per subject, with the old and new coefficient in `reason`), `levelSubjects.reordered`, `teacherSubject.added`, `teacherSubject.removed` (the class is in `reason`). Ids and numbers only.

### API
In `docs/api/openapi.yaml`, tags `subjects` and `teacher-subjects`. `{e}` school, `{y}` school year, `{l}` level, `{u}` teacher, `{c}` class.

| Method and path | Roles | Use |
|---|---|---|
| `GET /establishments/{e}/subjects` | OWNER, DIRECTOR | subjects of the school, to choose from |
| `POST /establishments/{e}/subjects` | OWNER, DIRECTOR | create one |
| `PATCH /establishments/{e}/subjects/{subjectId}` | OWNER, DIRECTOR | rename |
| `GET /establishments/{e}/academic-years/{y}/level-subjects` | OWNER, DIRECTOR | "Matières": state of each level |
| `GET /establishments/{e}/academic-years/{y}/usual-subjects` | OWNER, DIRECTOR | preview, for the empty levels |
| `POST /establishments/{e}/academic-years/{y}/usual-subjects` | OWNER, DIRECTOR | fill the chosen levels |
| `GET /establishments/{e}/academic-years/{y}/offered-levels/{l}/subjects` | OWNER, DIRECTOR | one level |
| `PUT /establishments/{e}/academic-years/{y}/offered-levels/{l}/subjects` | OWNER, DIRECTOR | save one level |
| `GET /establishments/{e}/academic-years/{y}/offered-levels/{l}/subjects/{levelSubjectId}/teachers` | OWNER, DIRECTOR | who has it, for the window "Retirer" |
| `PUT /establishments/{e}/teachers/{u}/subjects` | OWNER, DIRECTOR | subjects of a teacher in one or several classes |

Existing answers get more data, nothing is removed:

| Answer | Added |
|---|---|
| classes of a teacher (`TeacherClasses`) | `subjects` of each class |
| teachers of a class (`ClassTeacherList`), the four office roles | `subjects` of the class with coefficient and teachers; `hasSubject` for each teacher |
| `/my-classes` and `/my-classes/{c}`, TEACHER | `subjects`: names only |

No breaking change. A coefficient travels as text (`"1.5"`), like an amount, so no digit is lost.

### Frontend
- `features/subjects`: `LevelSubjectsOverview`, `LevelSubjectsForm`, `FillDialog`, `SubjectDialog` (create and rename), `WithdrawDialog`, `ConflictDialog`. Pages `/settings/establishments/[establishmentId]/subjects` and `…/subjects/[offeredLevelId]`; tab "Matières" after "Niveaux", with the school year chosen as on the other tabs.
- `features/teaching`: `ChooseSubjectsDialog`, opened by itself after one class is added; after several, from the button of each class.
- Page of a class: tabs "Élèves" and "Matières et enseignants" (`?tab=subjects`). A teacher of the class without a subject is listed under the table: "Enseignants sans matière précisée".
- Labels of levels are those of the app ("3ème année secondaire — Mathématiques").

### Build in parts, one branch
1. **Subjects and coefficients:** migrations, catalog, `academic`, eight operations, isolation and role tests.
2. **Teachers:** `teaching`, two operations, additions to the existing answers.
3. **Screens:** the 25 drawings, French and Arabic, local data, `MT-F201` scenarios, diagrams 02 and 04.

### Where each criterion is tested
| Criteria | Test |
|---|---|
| AC-1 to AC-3, AC-9 | `UsualSubjectsIT`; `CatalogSeedIT`: the totals of the annex, and no coefficient for a level that is not checked |
| AC-4 to AC-8 | `LevelSubjectIT`, `SubjectIT`; unit table for coefficients (0, 0,01, 20, 20,01, three decimals, text) |
| AC-10, AC-12 | `LevelSubjectIT`: two saves at the same moment, year ended |
| AC-11, AC-18 | `TeacherSubjectIT`: withdraw with and without confirmation, put back, class removed, access stopped, withdrawal during a choice; a failure of the listener cancels the withdrawal |
| AC-13 to AC-17 | `TeacherSubjectIT`: other level, other year, several classes, two teachers |
| AC-19, AC-20 | `TeacherClassIT`, `MyClassesIT`: exact fields for each role; no coefficient for a teacher |
| AC-21 to AC-24 | role table of the contract, isolation harness with the three new tables, audit and log checks, suspended organization |
| AC-25, screens | component tests; stub browser tests in French and Arabic, 360 px, accessibility |

### Points to know
1. **Two small windows are not drawn:** renaming a subject (AC-6) is a window with the two names, opened with the pencil beside the name, and it is saved at once; and the line "Enseignants sans matière précisée" on the page of a class.
2. **Renaming a subject changes past years on the screen too.** F-205 must keep the names printed on a bulletin.
3. **The coefficient has no history by date.** The audit log keeps old and new values; the averages of the year use the present one (rule 2).
4. **A level with subjects but no class can still be unticked in "Niveaux":** its subjects go with it. The confirmation says so.

### As built (2027-01-01), where it differs from the drawings
- **Page of a class:** the fact "Enseignants" of F-111 is gone; the tab "Matières et enseignants" says it.
- **Page of a teacher:** the title stays "Classes"; the buttons of a class go under its name when the column is narrow.
- **A level to complete:** one message for all, "Il manque des coefficients. Recopiez ceux du bulletin…", whether or not the catalog had checked ones.
- **Usual list:** every ticked level shows its subjects.
- **"Niveaux":** a level without classes that has subjects asks before it is removed (point 4 above); before, it was removed without a question.
- **Local data:** 7B is filled, the other levels are empty, to try both.

## Out of scope
- Marks, kinds of tests and their formulas (F-203); averages and rankings (F-204); bulletin (F-205).
- Optional subjects, and the option of each pupil (F-203); a pupil exempted from a subject, such as sport (F-203).
- Different subjects or coefficients for one class; half-class groups.
- Weekly hours and timetable.
- Copying the subjects of one school to another school of the organization.
- Levels missing from the catalog: the Sport section in 1ère and 2ème secondaire appears in one source, but MySchool does not offer it there today.

## Usual subjects and coefficients (proposal for the catalog)
**Not checked against an official text.** The sources quote order no. 1085 of 19 November 2019 and the Ministry's student guide; I have not read either. A level is "checked enough" when two independent sources agree; a real bulletin or the official text also moves a level there. **Compare the tables with a real bulletin before the first school uses them.** Later corrections come as a new catalog release.

| Levels | Where the numbers come from | Agreement | Filled in |
|---|---|---|---|
| 7ème, 8ème, 9ème | [tariqi.tn](https://tariqi.tn/calculer-moyenne-trimestre/7eme-annee), [Wikipedia](https://ar.wikipedia.org/wiki/%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%8A%D9%85_%D9%81%D9%8A_%D8%AA%D9%88%D9%86%D8%B3) | both the same (Wikipedia: higher values in model schools) | names and coefficients |
| 1ère secondaire | [mo3dli.tn](https://mo3dli.tn/guides/coefficients-lycee-ar.html), [tawjih.tn](https://tawjih.tn/ori_lycee/1sec/2/), tariqi.tn, najahni.tn | all four the same; Wikipedia differs on two subjects | names and coefficients |
| 2ème Sciences, 4ème Mathématiques, 4ème Économie et gestion | mo3dli.tn, tariqi.tn | both the same | names and coefficients |
| All other lycée sections | mo3dli.tn only | **one source** | names only |
| Primary | subject names only, Wikipedia, undated | **weak: check with a school** | names only |

### 7ème, 8ème and 9ème année de base
Arabe 4 · Français 4 · Mathématiques 3 · Anglais 1,5 · and 1 each for: Histoire, Géographie, Éducation islamique, Éducation civique, Sciences physiques, Sciences de la vie et de la terre, Éducation technologique, Informatique, Éducation musicale, Éducation plastique, Éducation théâtrale, Éducation physique.

### 1ère and 2ème année secondaire
| Matière | 1ère | 2ème Lettres | 2ème Éco. et services | 2ème Techno. info. | 2ème Sciences |
|---|---|---|---|---|---|
| Arabe | 3 | 4 | 2 | 2 | 2 |
| Français | 2,5 | 4 | 2 | 2 | 2 |
| Anglais | 1,5 | 3 | 2 | 2 | 2 |
| Histoire | 1,5 | 1,5 | 1,5 | 1 | 1 |
| Géographie | 1,5 | 1,5 | 1,5 | 1 | 1 |
| Pensée islamique | 1 | 1 | 1 | 1 | 1 |
| Éducation civique | 1 | 1 | 1 | 1 | 1 |
| Économie | – | – | 3 | – | – |
| Gestion | – | – | 3 | – | – |
| Mathématiques | 3 | 1 | 2,5 | 4 | 4 |
| Sciences physiques | 2,5 | – | – | 3 | 4 |
| Sciences de la vie et de la terre | 1,5 | 1 | – | – | 2 |
| Technologie | 1 | – | – | 2 | 2 |
| Informatique | 1,5 | 1 | 1,5 | 3 | 1,5 |
| Éducation physique | 1 | 1 | 1 | 1 | 1 |
| **Total** | **22,5** | **20** | **22** | **23** | **24,5** |

### 3ème année secondaire
| Matière | Lettres | Éco. et gestion | Sc. informatique | Maths | Sc. exp. | Sc. tech. | Sport |
|---|---|---|---|---|---|---|---|
| Arabe | 4 | 2 | 1 | 2 | 2 | 1 | 1,5 |
| Français | 3 | 2 | 2 | 2 | 2 | 2 | 1,5 |
| Anglais | 3 | 2 | 2 | 2 | 2 | 2 | 1,5 |
| Histoire | 1,5 | 1 | 1 | 1 | 1 | 1 | 1 |
| Géographie | 1,5 | 2 | 1 | 1 | 1 | 1 | 1 |
| Pensée islamique | 1 | – | – | 1 | 1 | – | 1 |
| Éducation civique | 1 | – | – | – | – | – | 1 |
| Philosophie | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Économie | – | 4 | – | – | – | – | – |
| Gestion | – | 4 | – | – | – | – | – |
| Mathématiques | – | 2,5 | 3 | 4 | 3 | 3 | 2 |
| Sciences physiques | – | – | 3 | 4 | 4 | 4 | 2 |
| Sciences de la vie et de la terre | – | – | – | 1,5 | 4 | – | – |
| Sciences biologiques | – | – | – | – | – | – | 3 |
| Technologie | – | – | – | – | – | 4 | – |
| Informatique | 1 | 1 | – | 1 | 1 | 1 | 1 |
| Algorithmique et programmation | – | – | 3 | – | – | – | – |
| Systèmes et technologies de l'informatique | – | – | 3 | – | – | – | – |
| Éducation physique | 1 | 1 | 1 | 1 | 1 | 1 | 2 |
| Spécialité sportive | – | – | – | – | – | – | 3 |
| **Total** | **18** | **22,5** | **21** | **21,5** | **23** | **21** | **22,5** |

### 4ème année secondaire
| Matière | Lettres | Éco. et gestion | Sc. informatique | Maths | Sc. exp. | Sc. tech. | Sport |
|---|---|---|---|---|---|---|---|
| Arabe | 4 | 1 | 1 | 1 | 1 | 1 | 1 |
| Français | 3 | 1 | 1 | 1 | 1 | 1 | 1,5 |
| Anglais | 3 | 1 | 1 | 1 | 1 | 1 | 1,5 |
| Histoire | 1,5 | 1,5 | – | – | – | – | – |
| Géographie | 1,5 | 1,5 | – | – | – | – | – |
| Pensée islamique | 1 | – | – | – | – | – | – |
| Philosophie | 4 | 1 | 1 | 1 | 1 | 1 | 1,5 |
| Économie | – | 4 | – | – | – | – | – |
| Gestion | – | 4 | – | – | – | – | – |
| Mathématiques | – | 2,5 | 3 | 4 | 3 | 3 | 1 |
| Sciences physiques | – | – | 3 | 4 | 4 | 4 | 1 |
| Sciences de la vie et de la terre | – | – | – | 1 | 4 | – | – |
| Sciences biologiques | – | – | – | – | – | – | 3 |
| Technologie | – | – | – | – | – | 4 | – |
| Informatique | 1 | 1 | – | 1 | 1 | 1 | – |
| Algorithmique et programmation | – | – | 3 | – | – | – | – |
| Systèmes et technologies de l'informatique | – | – | 3 | – | – | – | – |
| Éducation physique | 1 | 1 | 1 | 1 | 1 | 1 | 2 |
| Spécialité sportive | – | – | – | – | – | – | 3 |
| **Total** | **20** | **19,5** | **17** | **15** | **17** | **17** | **15,5** |

Totals are without the option. Options in 3ème and 4ème, coefficient 1 according to mo3dli.tn: Allemand, Espagnol, Italien, Russe, Chinois, Turc, Éducation musicale, Éducation plastique; in Lettres also Mathématiques or Sciences de la vie et de la terre. They are not filled in automatically: the school adds the ones it offers. The French names are my translation of Arabic sources **[VERIFY]**.

## Decisions (approved 2026-12-31)
1. **Usual list** filled in only when the school asks, with a preview.
2. **Primary:** subject names filled in, coefficients left "À compléter".
3. **Coefficients per level**, the same for all its classes.
4. **Several teachers for one subject in a class** are allowed, and the page shows it.
5. **The subject of a teacher is not required:** the class stays valid with "Matière à préciser".
6. **Optional subjects** come entirely with F-203.
7. **Only the owner and the director** change subjects and coefficients.
8. **Coefficients are filled in only for the levels checked enough;** the others get the names only.
9. **No domains** at any level: one flat list per level (confirmed by the user).

## Still needed
A real bulletin (without the pupil's name) from a primary school, a collège and a lycée, to check the tables and fill in the missing coefficients. It blocks neither the drawings nor the build.
