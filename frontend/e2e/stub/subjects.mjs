// F-201 endpoints of the stub (docs/api/openapi.yaml, tags `subjects` and `teacher-subjects`): subjects of a school,
// their coefficients in a level, and what a teacher gives. State: `state.subjects`, `state.levelSubjects` (hidden ones
// too), and `subjects` (ids of level subjects) on each link of `state.teacherClasses`.
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { catalog } from './setup-seed.mjs';

const MANAGE = ['OWNER', 'DIRECTOR'];

// The usual list, as in catalog release 3 of the backend: names only for primary school (not checked).
const NAMES = {
  AR: ['Arabe', 'العربية'],
  RE: ['Lecture', 'المطالعة'],
  FR: ['Français', 'الفرنسية'],
  EN: ['Anglais', 'الإنجليزية'],
  HI: ['Histoire', 'التاريخ'],
  GE: ['Géographie', 'الجغرافيا'],
  IS: ['Éducation islamique', 'التربية الإسلامية'],
  CI: ['Éducation civique', 'التربية المدنية'],
  MA: ['Mathématiques', 'الرياضيات'],
  SC: ['Éveil scientifique', 'الإيقاظ العلمي'],
  PH: ['Sciences physiques', 'العلوم الفيزيائية'],
  SV: ['Sciences de la vie et de la terre', 'علوم الحياة والأرض'],
  TE: ['Éducation technologique', 'التربية التكنولوجية'],
  IN: ['Informatique', 'الإعلامية'],
  MU: ['Éducation musicale', 'التربية الموسيقية'],
  PL: ['Éducation plastique', 'التربية التشكيلية'],
  TH: ['Éducation théâtrale', 'التربية المسرحية'],
  EP: ['Éducation physique', 'التربية البدنية'],
};
const PRIMARY = ['AR', 'RE', 'MA', 'SC', 'IS', 'TE', 'PL', 'MU', 'EP'].map((k) => [k, null]);
const PREPARATORY = [
  ['AR', '4'],
  ['FR', '4'],
  ['EN', '1.5'],
  ['HI', '1'],
  ['GE', '1'],
  ['IS', '1'],
  ['CI', '1'],
  ['MA', '3'],
  ['PH', '1'],
  ['SV', '1'],
  ['TE', '1'],
  ['IN', '1'],
  ['MU', '1'],
  ['PL', '1'],
  ['TH', '1'],
  ['EP', '1'],
];

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  return true;
}

function problem(res, status, code, errors) {
  res.writeHead(status, { 'Content-Type': 'application/problem+json' });
  res.end(JSON.stringify({ type: 'about:blank', title: 'Error', status, code, errors }));
  return true;
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body ? JSON.parse(body) : {};
}

const fold = (s) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const hundredths = (v) => Math.round(Number(v ?? 0) * 100);
const asText = (n) => String(n / 100);

const cycleOf = (level) =>
  catalog.cycles.find((c) => c.levels.some((l) => l.id === level.catalogLevelId))?.code;
const usualOf = (level) =>
  ({ PRIMARY, PREPARATORY })[cycleOf(level)]?.map(([key, coefficient]) => ({
    names: { nameFr: NAMES[key][0], nameAr: NAMES[key][1] },
    coefficient,
  })) ?? [];

const levelView = ({ id, catalogLevelId, labelFr, labelAr, shortCode }) => ({
  id,
  catalogLevelId,
  labelFr,
  labelAr,
  shortCode,
});

/** Active subjects of a level, in the order of the report card. */
export function subjectsOfLevel(levelId) {
  return state.levelSubjects
    .filter((s) => s.levelId === levelId && s.active)
    .sort((a, b) => a.place - b.place)
    .map((s) => ({ ...s, names: namesOf(s.subjectId) }));
}

function namesOf(subjectId) {
  const { nameFr, nameAr } = state.subjects.find((s) => s.id === subjectId);
  return { nameFr, nameAr };
}

/** What a teacher gives in a class, from the link. */
export function subjectsOfLink(link, levelId) {
  return subjectsOfLevel(levelId)
    .filter((s) => link.subjects?.includes(s.id))
    .map((s) => ({ levelSubjectId: s.id, names: s.names }));
}

const linksWith = (levelSubjectId) =>
  state.teacherClasses.filter((l) => l.subjects?.includes(levelSubjectId));

function levelsOf(establishmentId, yearId) {
  return [...state.setup.offeredLevels.values()]
    .filter(
      (l) =>
        l.establishmentId === establishmentId &&
        l.academicYearId === yearId &&
        l.active &&
        cycleOf(l) !== 'PRESCHOOL',
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function counts(level) {
  const subjects = subjectsOfLevel(level.id);
  const missing = subjects.filter((s) => s.counted && s.coefficient === null).length;
  return {
    state: subjects.length === 0 ? 'EMPTY' : missing > 0 ? 'INCOMPLETE' : 'COMPLETE',
    subjectCount: subjects.length,
    missingCoefficients: missing,
    coefficientTotal: asText(subjects.reduce((n, s) => n + hundredths(s.coefficient), 0)),
  };
}

const isOpen = (year) => year.endDate >= tunisDate(0);

const overview = (year) => ({
  academicYearLabel: year.label,
  open: isOpen(year),
  levels: levelsOf(year.establishmentId, year.id).map((l) => ({
    level: levelView(l),
    cycle: cycleOf(l),
    ...counts(l),
  })),
});

function levelSubjectsView(level, year) {
  const { state: levelState, coefficientTotal } = counts(level);
  return {
    level: levelView(level),
    version: level.version,
    academicYearLabel: year.label,
    open: isOpen(year),
    classNames: [...state.setup.classes.values()]
      .filter((c) => c.offeredLevelId === level.id && c.active)
      .map((c) => c.name)
      .sort(),
    state: levelState,
    coefficientTotal,
    subjects: subjectsOfLevel(level.id).map((s) => ({
      id: s.id,
      subjectId: s.subjectId,
      names: s.names,
      counted: s.counted,
      coefficient: s.coefficient,
      teacherCount: new Set(linksWith(s.id).map((l) => l.userId)).size,
    })),
  };
}

/** AC-5: the same name in either language. */
function duplicates(establishmentId, { nameFr, nameAr }, exceptId) {
  const others = state.subjects.filter(
    (s) => s.establishmentId === establishmentId && s.id !== exceptId,
  );
  return [
    ...(others.some((s) => fold(s.nameFr) === fold(nameFr)) ? ['nameFr'] : []),
    ...(others.some((s) => fold(s.nameAr) === fold(nameAr)) ? ['nameAr'] : []),
  ].map((field) => ({ field, code: 'subject.duplicateName' }));
}

function nameErrors({ nameFr, nameAr }) {
  const errors = [];
  if (!nameFr?.trim()) errors.push({ field: 'nameFr', code: 'validation.required' });
  else if (/\p{Script=Arabic}/u.test(nameFr))
    errors.push({ field: 'nameFr', code: 'person.latinOnly' });
  if (!nameAr?.trim()) errors.push({ field: 'nameAr', code: 'validation.required' });
  else if (!/\p{Script=Arabic}/u.test(nameAr))
    errors.push({ field: 'nameAr', code: 'person.arabicOnly' });
  return errors;
}

async function schoolSubjects(req, res, establishmentId, subjectId) {
  if (req.method === 'GET') {
    const content = state.subjects
      .filter((s) => s.establishmentId === establishmentId)
      .sort((a, b) => fold(a.nameFr).localeCompare(fold(b.nameFr)))
      .map(({ id, nameFr, nameAr, version }) => ({ id, nameFr, nameAr, version }));
    return send(res, 200, { content });
  }
  const body = await readJson(req);
  const errors = nameErrors(body);
  if (errors.length) return problem(res, 400, 'request.invalid', errors);
  const same = duplicates(establishmentId, body, subjectId);
  if (same.length) return problem(res, 409, 'subject.duplicateName', same);
  const names = { nameFr: body.nameFr.trim(), nameAr: body.nameAr.trim() };
  if (!subjectId) {
    const subject = { id: randomUUID(), establishmentId, ...names, version: 0 };
    state.subjects.push(subject);
    return send(res, 201, subject);
  }
  const subject = state.subjects.find((s) => s.id === subjectId);
  if (!subject) return problem(res, 404, 'subject.notFound');
  if (subject.version !== body.version) return problem(res, 409, 'resource.conflict');
  Object.assign(subject, names, { version: subject.version + 1 });
  return send(res, 200, subject);
}

async function usual(req, res, year) {
  const levels = levelsOf(year.establishmentId, year.id);
  const isEmpty = (l) => subjectsOfLevel(l.id).length === 0;
  if (req.method === 'GET') {
    const content = levels
      .filter((l) => isEmpty(l) && usualOf(l).length > 0)
      .map((l) => {
        const subjects = usualOf(l);
        const checked = subjects.every((s) => s.coefficient);
        const total = asText(subjects.reduce((n, s) => n + hundredths(s.coefficient), 0));
        return { level: levelView(l), checked, coefficientTotal: checked ? total : null, subjects };
      });
    return send(res, 200, { content });
  }
  if (!isOpen(year)) return problem(res, 409, 'academicYear.closed');
  const { offeredLevelIds } = await readJson(req);
  const chosen = offeredLevelIds.map((id) => levels.find((l) => l.id === id));
  if (chosen.includes(undefined)) return problem(res, 404, 'offeredLevel.notFound');
  if (!chosen.every(isEmpty)) return problem(res, 409, 'level.hasSubjects');
  for (const level of chosen) fillLevel(level);
  return send(res, 200, overview(year));
}

export function fillLevel(level) {
  usualOf(level).forEach(({ names, coefficient }, i) => {
    let subject = state.subjects.find(
      (s) => s.establishmentId === level.establishmentId && fold(s.nameFr) === fold(names.nameFr),
    );
    if (!subject) {
      subject = {
        id: randomUUID(),
        establishmentId: level.establishmentId,
        ...names,
        version: 0,
      };
      state.subjects.push(subject);
    }
    state.levelSubjects.push({
      id: randomUUID(),
      levelId: level.id,
      subjectId: subject.id,
      counted: true,
      coefficient,
      place: i,
      active: true,
    });
  });
  level.version++;
}

async function oneLevel(req, res, year, level) {
  if (req.method === 'GET') return send(res, 200, levelSubjectsView(level, year));
  if (!isOpen(year)) return problem(res, 409, 'academicYear.closed');
  const body = await readJson(req);
  if (body.version !== level.version) return problem(res, 409, 'resource.conflict');
  const errors = body.subjects.flatMap((s, i) =>
    s.coefficient !== null && !(Number(s.coefficient) > 0 && Number(s.coefficient) <= 20)
      ? [{ field: `subjects[${i}].coefficient`, code: 'coefficient.outOfRange' }]
      : [],
  );
  if (errors.length) return problem(res, 400, 'request.invalid', errors);
  const wanted = new Set(body.subjects.map((s) => s.subjectId));
  const removed = subjectsOfLevel(level.id).filter((s) => !wanted.has(s.subjectId));
  const toConfirm = removed.filter(
    (s) => linksWith(s.id).length > 0 && !(body.confirmedWithdrawals ?? []).includes(s.id),
  );
  if (toConfirm.length)
    return problem(
      res,
      409,
      'subject.inUse',
      toConfirm.map((s) => ({ field: `subjects[${s.id}]`, code: 'subject.inUse' })),
    );
  for (const { id } of removed) {
    for (const link of linksWith(id)) link.subjects = link.subjects.filter((x) => x !== id);
    state.levelSubjects.find((s) => s.id === id).active = false;
  }
  body.subjects.forEach(({ subjectId, counted, coefficient }, place) => {
    const row = state.levelSubjects.find(
      (s) => s.levelId === level.id && s.subjectId === subjectId,
    );
    const values = { counted, coefficient: coefficient ?? null, place, active: true };
    if (row) Object.assign(row, values);
    else state.levelSubjects.push({ id: randomUUID(), levelId: level.id, subjectId, ...values });
  });
  level.version++;
  return send(res, 200, levelSubjectsView(level, year));
}

function whoHas(res, levelSubjectId) {
  const byUser = new Map();
  for (const link of linksWith(levelSubjectId))
    byUser.set(link.userId, [
      ...(byUser.get(link.userId) ?? []),
      state.setup.classes.get(link.classId).name,
    ]);
  const content = [...byUser].map(([userId, classNames]) => {
    const { name, username } = state.users.get(userId);
    return { userId, displayName: name, email: username, classNames: classNames.sort() };
  });
  return send(res, 200, { content });
}

/** AC-13 to AC-17; answers with the classes of the teacher (`view` comes from teaching.mjs). */
async function setTeacher(req, res, establishmentId, userId, view) {
  const { schoolClassIds, levelSubjectIds } = await readJson(req);
  const links = schoolClassIds.map((id) =>
    state.teacherClasses.find((l) => l.userId === userId && l.classId === id),
  );
  if (links.includes(undefined)) return problem(res, 404, 'class.notFound');
  const levels = new Set(schoolClassIds.map((id) => state.setup.classes.get(id).offeredLevelId));
  if (levels.size > 1)
    return problem(res, 400, 'request.invalid', [
      { field: 'schoolClassIds', code: 'class.levelsDiffer' },
    ]);
  const known = subjectsOfLevel([...levels][0]).map((s) => s.id);
  if (!levelSubjectIds.every((id) => known.includes(id)))
    return problem(res, 404, 'subject.notFound');
  for (const link of links) link.subjects = [...levelSubjectIds];
  return send(res, 200, view(userId, establishmentId));
}

const SCHOOL = /^\/api\/v1\/establishments\/([^/]+)\/subjects(?:\/([^/]+))?$/;
const YEAR =
  /^\/api\/v1\/establishments\/([^/]+)\/academic-years\/([^/]+)\/(level-subjects|usual-subjects)$/;
const LEVEL =
  /^\/api\/v1\/establishments\/([^/]+)\/academic-years\/([^/]+)\/offered-levels\/([^/]+)\/subjects(?:\/([^/]+)\/teachers)?$/;
const TEACHER = /^\/api\/v1\/establishments\/([^/]+)\/teachers\/([^/]+)\/subjects$/;

export async function handleSubjects(req, res, url, { user, tenantId }, teacherView) {
  const path = [SCHOOL, YEAR, LEVEL, TEACHER].map((r) => r.exec(url.pathname));
  const found = path.find(Boolean);
  if (!found) return false;
  const establishmentId = found[1];
  const allowed = user.memberships.some(
    (m) =>
      m.tenantId === tenantId &&
      MANAGE.includes(m.role) &&
      (!m.establishmentId || m.establishmentId === establishmentId),
  );
  if (!allowed) return problem(res, 403, 'auth.forbidden');
  if (state.setup.establishments.get(establishmentId)?.tenantId !== tenantId)
    return problem(res, 404, 'establishment.notFound');
  if (req.method !== 'GET' && state.organizations.get(tenantId).status === 'SUSPENDED')
    return problem(res, 403, 'organization.suspended');
  if (path[0]) return schoolSubjects(req, res, establishmentId, path[0][2]);
  if (path[3]) return setTeacher(req, res, establishmentId, path[3][2], teacherView);

  const year = state.setup.years.get(found[2]);
  if (year?.establishmentId !== establishmentId) return problem(res, 404, 'academicYear.notFound');
  if (path[1])
    return found[3] === 'usual-subjects' ? usual(req, res, year) : send(res, 200, overview(year));
  const level = levelsOf(establishmentId, year.id).find((l) => l.id === found[3]);
  if (!level) return problem(res, 404, 'offeredLevel.notFound');
  return found[4] ? whoHas(res, found[4]) : oneLevel(req, res, year, level);
}

/** For a spec that starts with subjects: `{ levels: ['7B'], teacher?: { userId, className, subjects: ['Arabe'] } }`. */
export function seedSubjects({ levels, teacher }) {
  for (const level of state.setup.offeredLevels.values())
    if (levels.includes(level.shortCode)) fillLevel(level);
  if (!teacher) return;
  const link = state.teacherClasses.find(
    (l) =>
      l.userId === teacher.userId && state.setup.classes.get(l.classId).name === teacher.className,
  );
  const { offeredLevelId } = state.setup.classes.get(link.classId);
  link.subjects = subjectsOfLevel(offeredLevelId)
    .filter((s) => teacher.subjects.includes(s.names.nameFr))
    .map((s) => s.id);
}
