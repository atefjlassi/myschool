// F-103 endpoints of the stub (docs/api/openapi.yaml, tag `enrollments`): enrollments of a student,
// classes of a year with their students, adding several students; and what students.mjs needs from
// them (current class, list filters, archive / restore / move). Same rules as the backend for what
// the UI relies on. State: `state.enrollments`, placements most recent first.
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { withPaid } from './student-fees.mjs';

const READ_ROLES = ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'];
const WRITE_ROLES = ['OWNER', 'DIRECTOR', 'SECRETARY'];
const today = () => tunisDate(0);

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  return true;
}

function problem(res, status, code, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/problem+json' });
  res.end(JSON.stringify({ type: 'about:blank', title: 'Error', status, code, ...extra }));
  return true;
}

const invalid = (res, field, code) =>
  problem(res, 400, 'request.invalid', { errors: [{ field, code }] });

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    return {};
  }
}

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function scopeOf({ user, tenantId }, allowed) {
  const grants = user.memberships.filter(
    (m) => m.tenantId === tenantId && allowed.includes(m.role),
  );
  return {
    any: grants.length > 0,
    has: (id) => grants.some((m) => !m.establishmentId || m.establishmentId === id),
  };
}

// ------------------------------------------------------------------ lookups

const E = () => state.enrollments;
const levelOf = (id) => state.setup.offeredLevels.get(id);
const classOf = (id) => (id ? state.setup.classes.get(id) : undefined);
const of = (studentId) => [...E().values()].filter((e) => e.studentId === studentId);

export function currentYearOf(establishmentId) {
  const years = [...state.setup.years.values()]
    .filter((y) => y.establishmentId === establishmentId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return years.find((y) => y.endDate >= today()) ?? years.at(-1) ?? null;
}

/** The open placement of a student in a year, or `undefined`. */
function openIn(studentId, isYear) {
  const e = of(studentId).find((x) => !x.endedOn && isYear(x));
  return e && { ...e.placements[0], enrollment: e };
}

const isCurrentYear = (e) => currentYearOf(e.establishmentId)?.id === e.academicYearId;

const levelView = (o) => ({
  id: o.id,
  catalogLevelId: o.catalogLevelId,
  labelFr: o.labelFr,
  labelAr: o.labelAr,
  shortCode: o.shortCode,
});
const classView = (c) => (c ? { id: c.id, name: c.name } : null);

function establishmentRef(id) {
  const e = state.setup.establishments.get(id);
  return { id, nameFr: e?.nameFr ?? '?', nameAr: e?.nameAr ?? null };
}

/** `currentEnrollment` of students and family children. */
export function currentEnrollment(student) {
  const p = openIn(student.id, isCurrentYear);
  if (!p) return null;
  return {
    enrollmentId: p.enrollment.id,
    academicYearLabel: state.setup.years.get(p.enrollment.academicYearId).label,
    level: levelView(levelOf(p.levelId)),
    schoolClass: classView(classOf(p.classId)),
  };
}

export const isEnrolled = (studentId) => of(studentId).length > 0;

/** Filters `academicYear`, `catalogLevel`, `offeredLevel`, `schoolClass`, `enrollment` of the list. */
export function enrollmentFilter(url) {
  const get = (name) => url.searchParams.get(name);
  const year =
    get('academicYear') ??
    classOf(get('schoolClass'))?.academicYearId ??
    levelOf(get('offeredLevel'))?.academicYearId;
  const isYear = year ? (e) => e.academicYearId === year : isCurrentYear;
  const place = (s) => openIn(s.id, isYear);
  const withoutClass = (s) => {
    const p = place(s);
    return !!p && !p.classId;
  };
  return {
    withoutClass,
    keep: (s) => {
      const p = place(s);
      if (get('schoolClass') && p?.classId !== get('schoolClass')) return false;
      if (get('offeredLevel') && p?.levelId !== get('offeredLevel')) return false;
      if (get('catalogLevel') && levelOf(p?.levelId)?.catalogLevelId !== get('catalogLevel'))
        return false;
      if (get('enrollment') === 'WITHOUT_CLASS') return withoutClass(s);
      if (get('enrollment') === 'NOT_ENROLLED') return !p;
      return true;
    },
  };
}

function studentsIn(match) {
  return [...E().values()]
    .filter((e) => !e.endedOn && match(e.placements[0], e))
    .map((e) => state.students.students.get(e.studentId))
    .filter((s) => s?.status === 'ACTIVE');
}
const inClass = (classId) => studentsIn((p) => p.classId === classId);
/** F-111: the pupils of a class, active and enrolled now. */
export const classStudents = inClass;
export const classStudentCount = (classId) => inClass(classId).length;
export const levelStudentCount = (levelId) => studentsIn((p) => p.levelId === levelId).length;

// ------------------------------------------------------------------ rules

/** Level and class of a year, as `{ level, schoolClass }`, or the answered problem. */
export function resolvePlacement(res, year, input, { prefix = '', confirmed = false, added = 1 }) {
  const level = levelOf(input.offeredLevelId);
  if (!year || !level?.active || level.academicYearId !== year.id) {
    invalid(res, `${prefix}offeredLevelId`, 'enrollment.levelInvalid');
    return null;
  }
  const schoolClass = classOf(input.schoolClassId);
  if (input.schoolClassId && (!schoolClass?.active || schoolClass.offeredLevelId !== level.id)) {
    invalid(res, `${prefix}schoolClassId`, 'enrollment.classInvalid');
    return null;
  }
  const after = schoolClass ? inClass(schoolClass.id).length + added : 0;
  if (schoolClass?.capacity && after > schoolClass.capacity && !confirmed) {
    problem(res, 409, 'class.overCapacity', {
      capacity: schoolClass.capacity,
      studentsAfter: after,
    });
    return null;
  }
  return { year, level, schoolClass };
}

/** The same, in the current year of an establishment (registration, move). */
export const resolveCurrent = (res, establishmentId, input, options) =>
  resolvePlacement(res, currentYearOf(establishmentId), input, options);

export function event(who, studentId, action) {
  state.students.events.push({
    tenantId: who.tenantId,
    targetType: 'STUDENT',
    targetId: studentId,
    contextId: null,
    action,
    outcome: 'ok',
    actorId: who.user.id,
    occurredAt: new Date().toISOString(),
  });
}

function place(e, target, from) {
  const last = e.placements[0];
  const next = {
    levelId: target.level.id,
    classId: target.schoolClass?.id ?? null,
    fromDate: from,
    toDate: null,
  };
  if (!last || last.fromDate < from) {
    if (last && !last.toDate) last.toDate = addDays(from, -1);
    e.placements.unshift(next);
    return true;
  }
  if (last.fromDate > from) return false;
  e.placements[0] = next;
  return true;
}

export function enrollNow(who, student, target, fromDate) {
  const from = fromDate ?? (target.year.startDate > today() ? target.year.startDate : today());
  let e = of(student.id).find((x) => x.academicYearId === target.year.id);
  if (e) {
    e.endedOn = null;
    e.endReason = null;
  } else {
    e = {
      id: randomUUID(),
      tenantId: student.tenantId,
      studentId: student.id,
      establishmentId: target.year.establishmentId,
      academicYearId: target.year.id,
      enrolledOn: from,
      endedOn: null,
      endReason: null,
      version: 0,
      placements: [],
    };
    E().set(e.id, e);
  }
  place(e, target, from);
  event(who, student.id, 'enrollment.created');
  return e;
}

/** Archive or move: the running year ends, later years go. */
export function endEnrollments(who, student, lastDay, reason) {
  for (const e of of(student.id)) {
    const year = state.setup.years.get(e.academicYearId);
    if (e.endedOn || year.endDate < today()) continue;
    if (year.startDate > today()) {
      E().delete(e.id);
      continue;
    }
    const last = e.placements[0];
    last.toDate = lastDay > last.fromDate ? lastDay : last.fromDate;
    e.endedOn = last.toDate;
    e.endReason = reason;
    event(who, student.id, 'enrollment.ended');
  }
}

export function reopenEnrollment(who, student) {
  const e = of(student.id).find((x) => x.endReason === 'ARCHIVED' && isCurrentYear(x));
  if (!e) return;
  const last = e.placements[0];
  const schoolClass = classOf(last.classId);
  e.endedOn = null;
  e.endReason = null;
  if (last.toDate >= addDays(today(), -1)) last.toDate = null;
  else {
    e.placements.unshift({
      ...last,
      classId: schoolClass?.active ? schoolClass.id : null,
      fromDate: today(),
      toDate: null,
    });
  }
  event(who, student.id, 'enrollment.reopened');
}

// ------------------------------------------------------------------ views

function enrollmentView(who, e, student) {
  const year = state.setup.years.get(e.academicYearId);
  const writable =
    year.endDate >= today() &&
    student.status === 'ACTIVE' &&
    !who.suspended &&
    who.write.has(student.establishmentId) &&
    who.write.has(e.establishmentId);
  return {
    id: e.id,
    version: e.version,
    academicYearId: year.id,
    academicYearLabel: year.label,
    yearEndDate: year.endDate,
    establishment: establishmentRef(e.establishmentId),
    placements: e.placements.map((p) => ({
      level: levelView(levelOf(p.levelId)),
      schoolClass: classView(classOf(p.classId)),
      fromDate: p.fromDate,
      toDate: p.toDate,
    })),
    endedOn: e.endedOn,
    endReason: e.endReason,
    allowedActions: writable ? [...(e.endedOn ? [] : ['CHANGE_CLASS']), 'CANCEL'] : [],
  };
}

function overviewClass(c) {
  const students = inClass(c.id);
  return {
    id: c.id,
    name: c.name,
    capacity: c.capacity,
    studentCount: students.length,
    girlCount: students.filter((s) => s.gender === 'FEMALE').length,
    boyCount: students.filter((s) => s.gender === 'MALE').length,
  };
}

function overviewView(year) {
  const levels = [...state.setup.offeredLevels.values()]
    .filter((o) => o.academicYearId === year.id && o.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    academicYearId: year.id,
    academicYearLabel: year.label,
    open: year.endDate >= today(),
    levels: levels.map((o) => ({
      level: levelView(o),
      classes: [...state.setup.classes.values()]
        .filter((c) => c.offeredLevelId === o.id && c.active)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
        .map(overviewClass),
      withoutClassCount: studentsIn((p) => p.levelId === o.id && !p.classId).length,
    })),
  };
}

// ------------------------------------------------------------------ routes

const STUDENT = /^\/api\/v1\/students\/([^/]+)\/enrollments(?:\/([^/]+)(\/placements)?)?$/;
const YEARS = /^\/api\/v1\/establishments\/([^/]+)\/academic-years$/;
const OVERVIEW =
  /^\/api\/v1\/establishments\/([^/]+)\/academic-years\/([^/]+)\/(?:class-overview|school-classes\/([^/]+)\/students)$/;

function dateError(year, date) {
  return !!date && (date < year.startDate || date > today() || date > year.endDate);
}

export async function handleEnrollments(req, res, url, auth) {
  const path = url.pathname;
  const student = STUDENT.exec(path);
  const years = req.method === 'GET' ? YEARS.exec(path) : null;
  const overview = OVERVIEW.exec(path);
  if (!student && !years && !overview) return false;
  const who = {
    ...auth,
    read: scopeOf(auth, READ_ROLES),
    write: scopeOf(auth, WRITE_ROLES),
    suspended: state.organizations.get(auth.tenantId)?.status === 'SUSPENDED',
  };
  if (req.method !== 'GET' && who.suspended) return problem(res, 403, 'organization.suspended');
  if (student) return studentRoute(req, res, url, who, student);

  const establishmentId = (years ?? overview)[1];
  if (!(req.method === 'GET' ? who.read : who.write).has(establishmentId))
    return problem(res, 403, 'auth.forbidden');
  if (state.setup.establishments.get(establishmentId)?.tenantId !== who.tenantId)
    return problem(res, 404, 'establishment.notFound');
  if (years) {
    const content = [...state.setup.years.values()]
      .filter((y) => y.establishmentId === establishmentId)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .map((y) => ({ ...y, tenantId: undefined }));
    return send(res, 200, { content });
  }
  const year = state.setup.years.get(overview[2]);
  if (year?.establishmentId !== establishmentId) return problem(res, 404, 'academicYear.notFound');
  if (!overview[3]) return send(res, 200, overviewView(year));
  return addStudents(req, res, who, year, overview[3]);
}

async function addStudents(req, res, who, year, classId) {
  const schoolClass = classOf(classId);
  if (schoolClass?.academicYearId !== year.id) return problem(res, 404, 'class.notFound');
  const body = await readJson(req);
  if (dateError(year, body.fromDate)) return invalid(res, 'fromDate', 'enrollment.dateInvalid');
  const students = body.studentIds.map((id) => state.students.students.get(id));
  const errors = students.flatMap((s, i) => {
    const p = s && openIn(s.id, (e) => e.academicYearId === year.id);
    const ok =
      s?.status === 'ACTIVE' &&
      s.establishmentId === year.establishmentId &&
      (!p || (!p.classId && p.levelId === schoolClass.offeredLevelId));
    return ok ? [] : [{ field: `studentIds[${i}]`, code: 'enrollment.notCandidate' }];
  });
  if (errors.length) return problem(res, 400, 'request.invalid', { errors });
  const target = resolvePlacement(
    res,
    year,
    { offeredLevelId: schoolClass.offeredLevelId, schoolClassId: classId },
    { confirmed: body.confirmOverCapacity === true, added: students.length },
  );
  if (!target) return true;
  for (const s of students) {
    const p = openIn(s.id, (e) => e.academicYearId === year.id);
    if (p) {
      place(p.enrollment, target, body.fromDate ?? today());
      p.enrollment.version++;
      event(who, s.id, 'enrollment.placementChanged');
    } else enrollNow(who, s, target, body.fromDate);
  }
  return send(res, 200, overviewClass(schoolClass));
}

async function studentRoute(req, res, url, who, [, studentId, enrollmentId, placements]) {
  const s = state.students.students.get(studentId);
  if (!s || s.tenantId !== who.tenantId || !who.read.has(s.establishmentId))
    return problem(res, 404, 'student.notFound');
  if (req.method === 'GET') {
    const content = of(s.id)
      .map((e) => enrollmentView(who, e, s))
      .sort((a, b) => b.yearEndDate.localeCompare(a.yearEndDate));
    const taken = of(s.id)
      .filter((e) => !e.endedOn)
      .map((e) => e.academicYearId);
    const canEnroll =
      s.status === 'ACTIVE' &&
      !who.suspended &&
      who.write.has(s.establishmentId) &&
      [...state.setup.years.values()].some(
        (y) =>
          y.establishmentId === s.establishmentId && y.endDate >= today() && !taken.includes(y.id),
      );
    return send(res, 200, { canEnroll, content });
  }
  if (!who.write.has(s.establishmentId)) return problem(res, 403, 'auth.forbidden');
  if (s.status !== 'ACTIVE') return problem(res, 409, 'student.invalidStatus');
  const e = enrollmentId ? E().get(enrollmentId) : null;
  if (enrollmentId && e?.studentId !== s.id) return problem(res, 404, 'enrollment.notFound');

  if (req.method === 'DELETE') {
    if (Number(url.searchParams.get('version')) !== e.version)
      return problem(res, 409, 'resource.conflict');
    E().delete(e.id);
    event(who, s.id, 'enrollment.cancelled');
    res.writeHead(204).end();
    return true;
  }
  const body = await readJson(req);
  const year = state.setup.years.get(e?.academicYearId ?? body.academicYearId);
  if (!year || year.establishmentId !== (e ?? s).establishmentId)
    return invalid(res, 'academicYearId', 'validation.invalid');
  if (year.endDate < today()) return problem(res, 409, 'academicYear.closed');
  if (e && body.version !== e.version) return problem(res, 409, 'resource.conflict');
  if (!e && openIn(s.id, (x) => x.academicYearId === year.id))
    return problem(res, 409, 'enrollment.alreadyEnrolled');
  if (dateError(year, body.fromDate)) return invalid(res, 'fromDate', 'enrollment.dateInvalid');
  const target = resolvePlacement(res, year, body, {
    confirmed: body.confirmOverCapacity === true,
  });
  if (!target) return true;
  if (!placements)
    return send(res, 201, enrollmentView(who, enrollNow(who, s, target, body.fromDate), s));
  const choice = body.paidInstallmentsChoice ?? 'LATER';
  if (choice !== 'LATER' && !scopeOf(who, ['OWNER', 'DIRECTOR']).has(e.establishmentId))
    return problem(res, 403, 'auth.forbidden');
  const placed = withPaid(
    [e],
    () => {
      if (!place(e, target, body.fromDate ?? today())) return false;
      // F-104 AC-34: first month at the prices of the new level
      e.placements[0].feesFrom = body.feesFromMonth ? `${body.feesFromMonth}-01` : null;
      e.placements[0].onceFeeIds = body.onceFeeIds ?? [];
      return true;
    },
    {
      choice,
      who,
      review: { type: 'PAID_AFTER_LEVEL_CHANGE', eventDate: body.fromDate ?? today() },
    },
  );
  if (!placed) return invalid(res, 'fromDate', 'enrollment.dateInvalid');
  state.lastPlacement = body;
  e.version++;
  event(who, s.id, 'enrollment.placementChanged');
  return send(res, 200, enrollmentView(who, e, s));
}
