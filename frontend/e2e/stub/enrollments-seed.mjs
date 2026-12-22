// F-103 seed of the stub: the students of students-seed.mjs in the classes of setup-seed.mjs (E1,
// 2026-2027). 5B2 has one place, taken by Yassine, so it is full; Adam and Eya are in 2ème année
// without a class; Lina (00004) and Selma (00007) are not enrolled; E2 has no school year. No import from data.mjs.
const stu = (n) => `0193b1c2-7a00-7000-8000-000000000c${String(n).padStart(2, '0')}`;
const enr = (n) => `0193b1c2-7a00-7000-8000-000000000e${String(n).padStart(2, '0')}`;
const START = '2026-09-15';

export function seedEnrollments(setup) {
  const classes = new Map([...setup.classes.values()].map((c) => [c.name, c]));
  const levels = new Map([...setup.offeredLevels.values()].map((o) => [o.shortCode, o]));
  classes.get('5B2').capacity = 1;
  const enrollments = new Map();
  for (const [n, levelCode, ...names] of [
    [1, '5B', '5B2', '5B1'],
    [2, '7B', '7B1'],
    [3, '4B', '4B1'],
    [5, '5B', '5B1'],
    [6, '2B', null],
    [9, '8B', '8B1'],
    [10, '2B', null],
    [11, '7B', '7B1'],
  ]) {
    const level = levels.get(levelCode);
    // Two classes: the second one until 9 November.
    const placements = names.map((name, i) => ({
      levelId: level.id,
      classId: name ? classes.get(name).id : null,
      fromDate: i === 0 && names.length > 1 ? '2026-11-10' : START,
      toDate: i === 0 ? null : '2026-11-09',
    }));
    enrollments.set(enr(n), {
      id: enr(n),
      tenantId: level.tenantId,
      studentId: stu(n),
      establishmentId: level.establishmentId,
      academicYearId: level.academicYearId,
      enrolledOn: START,
      endedOn: null,
      endReason: null,
      version: 0,
      placements,
    });
  }
  return enrollments;
}
