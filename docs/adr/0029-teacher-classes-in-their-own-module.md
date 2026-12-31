# ADR-0029: The classes of a teacher live in their own module, with their own answers

**Status:** accepted · 2026-12-31 · F-111 (Gate 2); builds on ADR-0001 (modules), ADR-0010 (audit), ADR-0014 (establishment scope), ADR-0028 (staff accesses); detail in `docs/features/F-111-teachers.md`, section "Design"

## Context
- A teacher may see the pupils of their own classes only, with three kinds of data. The student pages of today answer with phones, family, notes and money links.
- Absences (F-202) and marks (F-203) will ask the same question at each request: does this person teach this class now?
- The answer needs the access of the person (`identity`), the class and its year (`academic`) and the pupils (`student`). `identity` and `academic` may not depend on each other.
- An access is replaced, never edited (ADR-0028 §1), so its id is not stable.

## Decision
1. **New module `teaching`** owns the link between a teacher and a class (`teacher_class`). It depends on `academic`, `identity`, `student`, `platform` and `shared`; no existing module depends on it. `attendance` and `grading` will.
2. **Two conditions, checked at each request:** an active `TEACHER` access for that one school, **and** an open row in `teacher_class` for an active class of the current year. The rule is written in one place, `TeacherClasses`. No cache for the second condition.
3. **A `TEACHER` access always has a school.** `StaffAccessRules` refuses "all schools" for this role, also for an owner. A row without a school (old test data) opens nothing.
4. **Teachers get their own endpoints, `/my-classes`.** `TEACHER` appears in the `x-roles` of these two operations and nowhere else; a contract test says so. The pupils come through a type that holds only names, matricule and gender (`student.ClassPupil`), so another field cannot leave by mistake.
5. **The link points to the person, the school and the class,** never to the `membership` row.
6. **What ends a link is told by events in the same transaction:** `identity.StaffAccessEnded` and `academic.SchoolClassDeactivated`. The listener runs before the commit; if it fails, the stop or the deactivation fails too.
7. **A link is closed with a date, never deleted.** Absences and marks will need to know who taught when.

## Alternatives rejected
- **In `student`:** no new module, but the module of minors' files would also decide who teaches, and `attendance` and `grading` would depend on it for that.
- **In `academic`:** it cannot check the access without depending on `identity`.
- **`TEACHER` added to the student endpoints with hidden fields:** one forgotten field is a leak.
- **A list of classes on the `membership` row:** lost at each change of access, and without dates.
- **Clean up after the commit:** a crash in between leaves a class open. The access check would still close the door, but giving the access back would reopen old classes (AC-17).

## Consequences
+ The endpoints of today keep answering `403` to a teacher: nothing to review there.
+ F-201 adds subjects as a child table of `teacher_class`; F-202 and F-203 call `TeacherClassApi`.
− One more module and its boundary.
− Two reads for "Mes classes" in place of one join, because `teaching` may not read the tables of `student`.
− A class that ever had a teacher can only be deactivated (foreign key, AC-18), also when the teacher was added by mistake.
