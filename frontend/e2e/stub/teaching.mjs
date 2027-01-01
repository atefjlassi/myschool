// F-111 endpoints of the stub (docs/api/openapi.yaml, tag `teachers`): classes of a teacher for the
// school, teachers of a class, and "Mes classes". State: `state.teacherClasses`, the open links only.
import { classStudents, currentYearOf } from './enrollments.mjs';
import { state, tunisDate } from './data.mjs';
import { subjectsOfLevel, subjectsOfLink } from './subjects.mjs';

const MANAGE = ['OWNER', 'DIRECTOR'];
const OFFICE = [...MANAGE, 'SECRETARY', 'ACCOUNTANT'];

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  return true;
}

function problem(res, status, code) {
  res.writeHead(status, { 'Content-Type': 'application/problem+json' });
  res.end(JSON.stringify({ type: 'about:blank', title: 'Error', status, code }));
  return true;
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body ? JSON.parse(body) : {};
}

const grantsOf = (user, tenantId) => user.memberships.filter((m) => m.tenantId === tenantId);
const teachesIn = (user, tenantId) =>
  grantsOf(user, tenantId).flatMap((m) =>
    m.role === 'TEACHER' && m.establishmentId ? [m.establishmentId] : [],
  );
const hasRole = (auth, roles, establishmentId) =>
  grantsOf(auth.user, auth.tenantId).some(
    (m) => roles.includes(m.role) && (!m.establishmentId || m.establishmentId === establishmentId),
  );

const levelView = ({ id, catalogLevelId, labelFr, labelAr, shortCode }) => ({
  id,
  catalogLevelId,
  labelFr,
  labelAr,
  shortCode,
});

function establishmentRef(id) {
  const { nameFr, nameAr } = state.setup.establishments.get(id);
  return { id, nameFr, nameAr };
}

/** Open links to active classes of the current year of a school, by level then name. */
function classesOf(userId, establishmentId) {
  const year = currentYearOf(establishmentId);
  return state.teacherClasses
    .filter((l) => l.userId === userId && l.establishmentId === establishmentId)
    .map((l) => ({ link: l, c: state.setup.classes.get(l.classId) }))
    .filter(({ c }) => c?.active && c.academicYearId === year?.id)
    .map(({ link, c }) => ({ link, c, level: state.setup.offeredLevels.get(c.offeredLevelId) }))
    .sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.c.name.localeCompare(b.c.name));
}

export function teacherView(userId, establishmentId) {
  const year = currentYearOf(establishmentId);
  return {
    academicYearId: year?.id ?? null,
    academicYearLabel: year?.label ?? null,
    open: !!year && year.endDate >= tunisDate(0),
    classes: classesOf(userId, establishmentId).map(({ link, c, level }) => ({
      schoolClassId: c.id,
      name: c.name,
      level: levelView(level),
      since: link.since,
      subjects: subjectsOfLink(link, level.id),
    })),
  };
}

/** A TEACHER access that stops takes its classes with it (AC-17). */
export function dropTeacherClasses(userId, establishmentId) {
  state.teacherClasses = state.teacherClasses.filter(
    (l) => l.userId !== userId || l.establishmentId !== establishmentId,
  );
}

const TEACHER =
  /^\/api\/v1\/establishments\/([^/]+)\/teachers\/([^/]+)\/classes(?:\/([^/]+)\/remove)?$/;
const CLASS_TEACHERS =
  /^\/api\/v1\/establishments\/([^/]+)\/academic-years\/([^/]+)\/school-classes\/([^/]+)\/teachers$/;
const MINE = /^\/api\/v1\/my-classes(?:\/([^/]+))?$/;

export async function handleTeaching(req, res, url, auth) {
  const mine = MINE.exec(url.pathname);
  if (mine) return myClasses(res, auth, mine[1]);
  const classTeachers = CLASS_TEACHERS.exec(url.pathname);
  if (classTeachers) return teachersOf(res, auth, classTeachers);
  const path = TEACHER.exec(url.pathname);
  if (!path) return false;

  const [, establishmentId, userId, removed] = path;
  if (!hasRole(auth, MANAGE, establishmentId)) return problem(res, 403, 'auth.forbidden');
  const write = req.method !== 'GET';
  if (write && state.organizations.get(auth.tenantId).status === 'SUSPENDED')
    return problem(res, 403, 'organization.suspended');
  const teacher = state.users.get(userId);
  if (!teacher || !teachesIn(teacher, auth.tenantId).includes(establishmentId))
    return problem(res, 409, 'teacher.noAccess');
  const has = (id) => classesOf(userId, establishmentId).some(({ c }) => c.id === id);
  if (removed) {
    if (!has(removed)) return problem(res, 404, 'class.notFound');
    state.teacherClasses = state.teacherClasses.filter(
      (l) => l.userId !== userId || l.classId !== removed,
    );
  } else if (write) {
    const { schoolClassIds } = await readJson(req);
    const year = currentYearOf(establishmentId);
    const known = (id) => {
      const c = state.setup.classes.get(id);
      return c?.active && c.academicYearId === year?.id;
    };
    if (!schoolClassIds.every(known)) return problem(res, 404, 'class.notFound');
    for (const classId of schoolClassIds.filter((id) => !has(id)))
      state.teacherClasses.push({ userId, establishmentId, classId, since: tunisDate(0) });
  }
  return send(res, 200, teacherView(userId, establishmentId));
}

/** AC-10: names for the office; id and e-mail for those who manage the staff. */
function teachersOf(res, auth, [, establishmentId, , classId]) {
  if (!hasRole(auth, OFFICE, establishmentId)) return problem(res, 403, 'auth.forbidden');
  const manages = hasRole(auth, MANAGE, establishmentId);
  const links = state.teacherClasses
    .filter((l) => l.classId === classId)
    .map((link) => ({ link, u: state.users.get(link.userId) }))
    .sort((a, b) => a.u.name.localeCompare(b.u.name, 'fr'))
    .map(({ link, u }) => ({
      link,
      teacher: {
        displayName: u.name,
        hasSubject: (link.subjects ?? []).length > 0,
        userId: manages ? u.id : null,
        email: manages ? u.username : null,
      },
    }));
  // F-201 AC-19
  const { offeredLevelId } = state.setup.classes.get(classId);
  const subjects = subjectsOfLevel(offeredLevelId).map((s) => ({
    levelSubjectId: s.id,
    names: s.names,
    counted: s.counted,
    coefficient: s.coefficient,
    teachers: links.filter(({ link }) => link.subjects?.includes(s.id)).map((l) => l.teacher),
  }));
  return send(res, 200, { content: links.map((l) => l.teacher), subjects });
}

function myClasses(res, { user, tenantId }, classId) {
  if (!grantsOf(user, tenantId).some((m) => m.role === 'TEACHER'))
    return problem(res, 403, 'auth.forbidden');
  const schools = teachesIn(user, tenantId);
  if (!classId) {
    return send(res, 200, {
      severalSchools: schools.length > 1,
      schools: schools
        .map((id) => ({
          establishment: establishmentRef(id),
          academicYearLabel: currentYearOf(id)?.label ?? '',
          classes: classesOf(user.id, id).map(({ link, c, level }) => ({
            schoolClassId: c.id,
            name: c.name,
            level: levelView(level),
            subjects: subjectsOfLink(link, level.id).map((s) => s.names),
            pupilCount: classStudents(c.id).length,
          })),
        }))
        .filter((s) => s.classes.length > 0),
    });
  }
  const found = schools
    .flatMap((id) => classesOf(user.id, id).map((x) => ({ ...x, id })))
    .find(({ c }) => c.id === classId);
  if (!found) return problem(res, 404, 'class.notFound');
  return send(res, 200, {
    schoolClassId: classId,
    name: found.c.name,
    level: levelView(found.level),
    establishment: establishmentRef(found.id),
    academicYearLabel: currentYearOf(found.id).label,
    subjects: subjectsOfLink(found.link, found.level.id).map((s) => s.names),
    pupils: classStudents(classId).map((s) => ({
      names: {
        lastNameFr: s.lastNameFr ?? null,
        firstNameFr: s.firstNameFr ?? null,
        lastNameAr: s.lastNameAr ?? null,
        firstNameAr: s.firstNameAr ?? null,
      },
      matricule: s.matricule,
      gender: s.gender ?? null,
    })),
  });
}
