# ADR-0031: Subjects belong to the school, coefficients to a level of one school year

**Status:** accepted · 2026-12-31 (approved by the user) · F-201 (Gate 2); builds on ADR-0005 (catalog copied into the school), ADR-0014 (scope, composite keys), ADR-0029 (module `teaching`); detail in `docs/features/F-201-subjects-coefficients.md`, section "Design"

## Context
- Marks, averages and bulletins need to know which subjects a level has, how much each counts, and who teaches it.
- A level (`offered_level`) already belongs to one school and one school year. A subject such as Arabic is the same thing in every level and every year; its coefficient is not.
- `teaching` depends on `academic`, never the reverse. But a subject can be removed from a level only after looking at the teachers who have it.
- Reliable national coefficients were found for a part of the levels only.

## Decision
1. **Two tables in `academic`:** `subject` (names, per school, for all years) and `level_subject` (one subject in one level of one year: coefficient, counts or not, order). A new school year gets its own rows, so a past year keeps its coefficients.
2. **The catalog proposes, the school confirms.** `catalog_subject` and `catalog_level_subject` are global and read-only. A copy is made only when the school asks, into levels that have no subject. A usual coefficient may be empty: it means "not checked", and the school types it.
3. **A level is saved as a whole,** with the `version` of the offered level. Every save raises this version, also when only a subject changed. Two people cannot mix their lists without seeing it.
4. **A subject of a teacher is a child of `teacher_class`** (`teacher_class_subject`), with its own dates. It is closed, never deleted.
5. **The database guarantees the level.** The row carries the level of the class, and two composite foreign keys use it: one to the class, one to the subject of the level. A subject of another level, year, school or organization cannot be stored. This works because a class never changes level.
6. **`academic` asks through an SPI** (`LevelSubjectUse`) how many teachers have a subject now; `teaching` answers. Whether a subject was ever used is read from the foreign keys (`shared.persistence.ReferenceProbe`), so the marks of F-203 will count without any change. When a subject is withdrawn, `academic` publishes `LevelSubjectWithdrawn` in the same transaction and `teaching` closes its rows.
7. **Used once, a subject of a level is hidden, never deleted.** Never used, it is deleted.
8. **The comparison of names moves to `shared`** (`shared.text.TextFolding`, taken out of `student.NameNormalizer` without changing its rules), because subjects need the same rule for accents and Arabic letters.

## Alternatives rejected
- **Name and coefficient in one table:** renaming a subject means changing each level and year, and nothing says that two rows are the same subject on a bulletin.
- **Subjects per organization:** a director limited to one school would change the names of the other schools.
- **Coefficients per class:** the user chose one list per level; a class that differs would need a second path in every average.
- **Always reading the catalog, with exceptions per school:** a correction of the catalog would change past bulletins.
- **One request per changed row:** order and totals concern the whole list, and a half-saved level is worse than none.
- **Subjects as an array on `teacher_class`:** no dates, no foreign key.

## Consequences
+ F-203 finds, for each class, its subjects and their teachers, also for a day in the past.
+ F-108 copies `level_subject` with the levels.
− Renaming a subject also changes how past years are shown. F-205 must store the names printed on a bulletin.
− Saving subjects raises the version of the level: someone editing the same level in "Niveaux" at that moment gets a `409` and reloads.
− Three more unique keys on existing tables, only as targets of foreign keys.
