// F-102 endpoints of the stub (docs/api/openapi.yaml, spec "Design" §6–§9): students, families,
// guardians, phone lookup, history, matricule numbering. In-memory, with the rules the UI relies on:
// phone normalization, record scope (404 outside scope, `403` visible but not writable), duplicate
// 409 with in/out-of-scope projection, matricule sequence, `allowedActions`, optimistic versions,
// guardian limit / primary rules, in-use deletes, suspended organization. State: `state.students`.
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import {
  currentEnrollment,
  endEnrollments,
  enrollmentFilter,
  enrollNow,
  isEnrolled,
  reopenEnrollment,
  resolveCurrent,
} from './enrollments.mjs';
import { enrollmentsOf, withPaid } from './student-fees.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LATIN = /^[\p{Script=Latin}' -]+$/u;
const ARABIC = /^[\p{Script=Arabic}\u064B-\u065F\u0670\u0640 -]+$/u;
const MATRICULE = /^[A-Za-z0-9/-]{1,20}$/;
const PREFIX = /^[A-Z0-9-]{0,6}$/;
const RELATIONSHIPS = ['FATHER', 'MOTHER', 'LEGAL_GUARDIAN', 'GRANDPARENT', 'OTHER'];
const READ_ROLES = ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'];
const WRITE_ROLES = ['OWNER', 'DIRECTOR', 'SECRETARY'];
const MAX_GUARDIANS = 4;

// ------------------------------------------------------------------ http helpers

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

const invalid = (res, errors) => problem(res, 400, 'request.invalid', { errors });

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const now = () => new Date().toISOString();
const S = () => state.students;

/** Today in Tunis (UTC+1). */
const today = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

// ------------------------------------------------------------------ caller and scope

function caller({ user, tenantId }) {
  const memberships = user.memberships.filter((m) => m.tenantId === tenantId);
  const roles = new Set(memberships.map((m) => m.role));
  const scopeOf = (allowed) => {
    const grants = memberships.filter((m) => allowed.includes(m.role));
    const all = grants.some((m) => !m.establishmentId);
    const ids = new Set(grants.filter((m) => m.establishmentId).map((m) => m.establishmentId));
    return { any: grants.length > 0, all, has: (id) => all || ids.has(id) };
  };
  const org = state.organizations.get(tenantId);
  return {
    user,
    tenantId,
    roles,
    read: scopeOf(READ_ROLES),
    write: scopeOf(WRITE_ROLES),
    lead: scopeOf(['OWNER', 'DIRECTOR']),
    owner: roles.has('OWNER'),
    suspended: org?.status === 'SUSPENDED',
  };
}

const establishmentsOf = (tenantId) =>
  [...state.setup.establishments.values()]
    .filter((e) => e.tenantId === tenantId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

function establishmentRef(id) {
  const e = state.setup.establishments.get(id);
  return { id, nameFr: e?.nameFr ?? '?', nameAr: e?.nameAr ?? null };
}

/** `/me.establishments`: the establishments covered by the caller's staff grants, oldest first. */
const STAFF_ROLE_ORDER = ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'];

/**
 * `/me.establishments`: the establishments covered by the caller's staff grants, oldest first,
 * each with the caller's roles there (organization-wide grants count everywhere), in
 * `MembershipRole` order.
 */
export function myEstablishments(user, tenantId) {
  const grants = user.memberships.filter(
    (m) => m.tenantId === tenantId && STAFF_ROLE_ORDER.includes(m.role),
  );
  if (grants.length === 0) return [];
  return establishmentsOf(tenantId)
    .map((e) => {
      const here = grants.filter((m) => !m.establishmentId || m.establishmentId === e.id);
      const roles = STAFF_ROLE_ORDER.filter((r) => here.some((m) => m.role === r));
      return { ...establishmentRef(e.id), roles };
    })
    .filter((e) => e.roles.length > 0);
}

const studentsOf = (tenantId) => [...S().students.values()].filter((s) => s.tenantId === tenantId);
const childrenOf = (familyId) => [...S().students.values()].filter((s) => s.familyId === familyId);
const guardiansOf = (familyId) =>
  [...S().guardians.values()]
    .filter((g) => g.familyId === familyId)
    .sort(
      (a, b) => Number(b.primary) - Number(a.primary) || a.createdAt.localeCompare(b.createdAt),
    );
const primaryOf = (familyId) => guardiansOf(familyId).find((g) => g.primary);

function familyVisible(who, family) {
  const children = childrenOf(family.id);
  if (children.length === 0) return who.read.all;
  return children.some((s) => who.read.has(s.establishmentId));
}

function familyWritable(who, family) {
  if (who.suspended) return false;
  const children = childrenOf(family.id);
  if (children.length === 0) return who.write.all;
  return children.some((s) => who.write.has(s.establishmentId));
}

function loadStudent(who, id) {
  const s = UUID.test(id) ? S().students.get(id) : undefined;
  return s && s.tenantId === who.tenantId && who.read.has(s.establishmentId) ? s : null;
}

function loadFamily(who, id) {
  const f = UUID.test(id) ? S().families.get(id) : undefined;
  return f && f.tenantId === who.tenantId && familyVisible(who, f) ? f : null;
}

// ------------------------------------------------------------------ normalization

/** Same rules as `shared.text.PhoneNumbers` (design 4.1). */
export function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/[\s\u00A0.\-()]/g, '');
  if (/^[0-9]{8}$/.test(s)) return `+216${s}`;
  const tn = /^(?:\+|00)216([0-9]{8})$/.exec(s);
  if (tn) return `+216${tn[1]}`;
  const intl = /^(?:\+|00)([1-9][0-9]{7,14})$/.exec(s);
  if (intl && !intl[1].startsWith('216')) return `+${intl[1]}`;
  return null;
}

/** Name key for duplicates and search (case, accents, spaces, hyphens; Arabic variants folded). */
function fold(text) {
  if (!text) return '';
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/['’]/g, '');
}
const key = (...parts) => parts.map((p) => fold(p).replace(/[\s-]+/g, '')).join('|');

function capitalize(text) {
  return text.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());
}

function clean(value) {
  if (typeof value !== 'string') return null;
  const t = value.replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
}

/** Validates a person's names (design 4.2) and returns the cleaned ones. */
function validateNames(raw, prefix, errors) {
  const names = {
    lastNameFr: clean(raw.lastNameFr),
    firstNameFr: clean(raw.firstNameFr),
    lastNameAr: clean(raw.lastNameAr),
    firstNameAr: clean(raw.firstNameAr),
  };
  for (const field of ['lastNameFr', 'firstNameFr', 'lastNameAr', 'firstNameAr']) {
    const v = names[field];
    if (v === null) continue;
    if (v.length > 100) errors.push({ field: prefix + field, code: 'validation.tooLong' });
    else if (field.endsWith('Fr') && !LATIN.test(v))
      errors.push({ field: prefix + field, code: 'person.latinOnly' });
    else if (field.endsWith('Ar') && !ARABIC.test(v))
      errors.push({ field: prefix + field, code: 'person.arabicOnly' });
  }
  for (const s of ['Fr', 'Ar']) {
    const last = names[`lastName${s}`];
    const first = names[`firstName${s}`];
    if (last && !first)
      errors.push({ field: `${prefix}firstName${s}`, code: 'person.firstNameMissing' });
    if (!last && first)
      errors.push({ field: `${prefix}lastName${s}`, code: 'person.lastNameMissing' });
  }
  if (!names.lastNameFr && !names.firstNameFr && !names.lastNameAr && !names.firstNameAr) {
    errors.push({ field: `${prefix}lastNameFr`, code: 'person.nameMissing' });
  }
  if (names.lastNameFr) names.lastNameFr = capitalize(names.lastNameFr);
  if (names.firstNameFr) names.firstNameFr = capitalize(names.firstNameFr);
  return names;
}

function documentGaps(p, student) {
  const gaps = [];
  if (!p.lastNameFr || !p.firstNameFr) gaps.push('NAME_FR');
  if (!p.lastNameAr || !p.firstNameAr) gaps.push('NAME_AR');
  if (student && !p.birthDate) gaps.push('BIRTH_DATE');
  if (student && !p.gender) gaps.push('GENDER');
  if (student && !primaryOf(p.familyId)?.phone) gaps.push('PHONE');
  return gaps;
}

// ------------------------------------------------------------------ views

const namesOf = (p) => ({
  lastNameFr: p.lastNameFr ?? null,
  firstNameFr: p.firstNameFr ?? null,
  lastNameAr: p.lastNameAr ?? null,
  firstNameAr: p.firstNameAr ?? null,
});

function related(who, s) {
  const inScope = who.read.has(s.establishmentId);
  return {
    inScope,
    id: inScope ? s.id : null,
    matricule: inScope ? s.matricule : null,
    status: inScope ? s.status : null,
    currentEnrollment: inScope ? currentEnrollment(s) : null,
    ...namesOf(s),
    establishment: establishmentRef(s.establishmentId),
  };
}

const sortKey = (p, lang) =>
  fold(
    lang === 'ar'
      ? `${p.lastNameAr ?? p.lastNameFr ?? ''} ${p.firstNameAr ?? p.firstNameFr ?? ''}`
      : `${p.lastNameFr ?? p.lastNameAr ?? ''} ${p.firstNameFr ?? p.firstNameAr ?? ''}`,
  );

const byName = (lang) => (a, b) => sortKey(a, lang).localeCompare(sortKey(b, lang), lang);

function guardianView(g, withContact = true) {
  return {
    id: g.id,
    version: g.version,
    ...namesOf(g),
    relationship: g.relationship,
    phone: withContact ? g.phone : null,
    secondPhone: withContact ? (g.secondPhone ?? null) : null,
    email: withContact ? g.email : null,
    primary: g.primary,
    documentGaps: [...documentGaps(g, false), ...(g.primary && !g.phone ? ['PHONE'] : [])],
  };
}

function studentActions(who, s) {
  const out = [];
  const writable = !who.suspended && who.write.has(s.establishmentId);
  const lead = writable && who.lead.has(s.establishmentId);
  if (writable) out.push('EDIT');
  if (lead) out.push('EDIT_MATRICULE');
  if (writable && s.status === 'ACTIVE') out.push('ARCHIVE');
  if (lead && s.status === 'ARCHIVED') out.push('RESTORE');
  if (lead) out.push('MOVE_FAMILY');
  if (!who.suspended && who.owner && establishmentsOf(who.tenantId).length >= 2)
    out.push('CHANGE_ESTABLISHMENT');
  if (lead) out.push('DELETE');
  if (!who.suspended && who.write.any) out.push('ADD_SIBLING');
  if (who.lead.has(s.establishmentId)) out.push('VIEW_HISTORY');
  return out;
}

function familyActions(who, f) {
  const out = [];
  if (familyWritable(who, f)) {
    out.push(
      'EDIT_ADDRESS',
      'ADD_GUARDIAN',
      'EDIT_GUARDIAN',
      'SET_PRIMARY_GUARDIAN',
      'REMOVE_GUARDIAN',
    );
  }
  if (!who.suspended && who.write.any) out.push('ADD_SIBLING');
  if (!who.suspended && who.owner && childrenOf(f.id).length === 0) out.push('DELETE');
  if (who.lead.all || childrenOf(f.id).some((s) => who.lead.has(s.establishmentId)))
    out.push('VIEW_HISTORY');
  return out;
}

function studentDetail(who, s) {
  const family = S().families.get(s.familyId);
  return {
    id: s.id,
    version: s.version,
    matricule: s.matricule,
    ...namesOf(s),
    birthDate: s.birthDate,
    gender: s.gender,
    notes: s.notes,
    status: s.status,
    archivedOn: s.archivedOn,
    archiveReason: s.archiveReason,
    establishment: establishmentRef(s.establishmentId),
    documentGaps: documentGaps(s, true),
    currentEnrollment: currentEnrollment(s),
    family: {
      id: family.id,
      version: family.version,
      addressText: family.addressText,
      guardians: guardiansOf(family.id).map((g) => guardianView(g)),
      siblings: childrenOf(family.id)
        .filter((c) => c.id !== s.id)
        .sort(byName('fr'))
        .map((c) => related(who, c)),
    },
    allowedActions: studentActions(who, s),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

function familyDetail(who, f) {
  const children = childrenOf(f.id);
  return {
    id: f.id,
    version: f.version,
    addressText: f.addressText,
    guardians: guardiansOf(f.id).map((g) => guardianView(g)),
    children: children.sort(byName('fr')).map((c) => related(who, c)),
    activeStudentCount: children.filter((c) => c.status === 'ACTIVE').length,
    studentCount: children.length,
    allowedActions: familyActions(who, f),
  };
}

function page(items, url, defaultSize = 25) {
  const number = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
  const size = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get('size') ?? defaultSize) || defaultSize),
  );
  return {
    content: items.slice(number * size, (number + 1) * size),
    page: { number, size, totalElements: items.length, totalPages: Math.ceil(items.length / size) },
  };
}

function record(who, targetType, targetId, contextId, action, outcome = 'ok') {
  S().events.push({
    tenantId: who.tenantId,
    targetType,
    targetId,
    contextId,
    action,
    outcome,
    actorId: who.user.id,
    occurredAt: now(),
  });
}

// ------------------------------------------------------------------ search

function digitsQuery(q) {
  const d = q.replace(/[\s.\-+()]/g, '');
  return /^[0-9]{4,}$/.test(d) ? d : null;
}

function matchesPerson(p, q) {
  const words = q.trim().split(/\s+/).map(fold);
  const tokens = [p.lastNameFr, p.firstNameFr, p.lastNameAr, p.firstNameAr]
    .filter(Boolean)
    .flatMap((n) => fold(n).split(/[\s-]+/));
  return words.every((w) => tokens.some((t) => t.startsWith(w)));
}

function familyPhones(familyId) {
  return guardiansOf(familyId)
    .map((g) => g.phone)
    .filter(Boolean);
}

/** Whole years today; the list never returns the birth date (AC-19c). */
function ageOf(s) {
  if (!s.birthDate) return null;
  const now = today();
  const years = Number(now.slice(0, 4)) - Number(s.birthDate.slice(0, 4));
  return now.slice(5) < s.birthDate.slice(5) ? years - 1 : years;
}

function listStudents(who, url, res) {
  const q = url.searchParams.get('q');
  if (q !== null && (q.trim().length < 2 || q.length > 100))
    return invalid(res, [{ field: 'q', code: 'validation.invalid' }]);
  const status = url.searchParams.get('status') ?? 'ACTIVE';
  const est = url.searchParams.get('establishment');
  const gender = url.searchParams.get('gender');
  const ageMin = url.searchParams.get('ageMin');
  const ageMax = url.searchParams.get('ageMax');
  const incomplete = url.searchParams.get('incomplete') === 'true';
  const [sortField] = (url.searchParams.get('sort') ?? 'lastNameFr,asc').split(',');
  const lang = (url.searchParams.get('sort') ?? 'lastNameFr').startsWith('lastNameAr')
    ? 'ar'
    : 'fr';
  let items = studentsOf(who.tenantId).filter((s) => who.read.has(s.establishmentId));
  if (est) items = items.filter((s) => s.establishmentId === est);
  if (gender) items = items.filter((s) => s.gender === gender);
  if (ageMin !== null || ageMax !== null) {
    items = items.filter((s) => {
      const age = ageOf(s);
      return age !== null && age >= Number(ageMin ?? 0) && age <= Number(ageMax ?? 99);
    });
  }
  if (q) {
    const digits = digitsQuery(q);
    items = items.filter(
      (s) =>
        (digits && familyPhones(s.familyId).some((p) => p.includes(digits))) ||
        s.matricule.toUpperCase().startsWith(q.trim().toUpperCase()) ||
        matchesPerson(s, q) ||
        guardiansOf(s.familyId).some((g) => matchesPerson(g, q)),
    );
  }
  // Totals of the tabs: search and filters, not the tab itself (AC-19a).
  const enrollment = enrollmentFilter(url);
  items = items.filter(enrollment.keep);
  const active = items.filter((s) => s.status === 'ACTIVE');
  const hasGap = (s) => documentGaps(s, true).length > 0;
  const counts = {
    active: active.length,
    incomplete: active.filter(hasGap).length,
    archived: items.length - active.length,
    all: items.length,
    withoutClass: active.filter(enrollment.withoutClass).length,
  };
  if (status !== 'ALL') items = items.filter((s) => s.status === status);
  if (incomplete) items = items.filter(hasGap);
  if (sortField === 'createdAt') {
    // Only used newest first (home page).
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  } else items.sort(byName(lang));
  const body = page(
    items.map((s) => ({
      id: s.id,
      matricule: s.matricule,
      familyId: s.familyId,
      ...namesOf(s),
      status: s.status,
      establishment: establishmentRef(s.establishmentId),
      age: ageOf(s),
      gender: s.gender,
      currentEnrollment: currentEnrollment(s),
      createdAt: s.createdAt,
      primaryGuardian: namesOf(primaryOf(s.familyId)),
      primaryGuardianPhone: primaryOf(s.familyId)?.phone ?? null,
      documentGaps: documentGaps(s, true),
    })),
    url,
  );
  body.counts = counts;
  if (who.owner) {
    const org = state.organizations.get(who.tenantId);
    const active = studentsOf(who.tenantId).filter((s) => s.status === 'ACTIVE').length;
    const max = org?.planMaxStudents ?? 0;
    body.planUsage = { activeStudents: active, maxStudents: max, exceeded: active > max };
  }
  return send(res, 200, body);
}

function listFamilies(who, url, res) {
  const q = url.searchParams.get('q');
  if (q !== null && (q.trim().length < 2 || q.length > 100))
    return invalid(res, [{ field: 'q', code: 'validation.invalid' }]);
  const est = url.searchParams.get('establishment');
  const lang = (url.searchParams.get('sort') ?? 'nameFr').startsWith('nameAr') ? 'ar' : 'fr';
  let items = [...S().families.values()].filter(
    (f) => f.tenantId === who.tenantId && familyVisible(who, f),
  );
  // Only the students in the caller's scope decide what is listed (AC-20b, AC-28).
  const scoped = (f) => childrenOf(f.id).filter((s) => who.read.has(s.establishmentId));
  const listed = (f) => scoped(f).filter((s) => !est || s.establishmentId === est);
  if (est) items = items.filter((f) => listed(f).length > 0);
  if (q) {
    const digits = digitsQuery(q);
    items = items.filter(
      (f) =>
        guardiansOf(f.id).some(
          (g) => (digits && g.phone?.includes(digits)) || matchesPerson(g, q),
        ) || scoped(f).some((s) => matchesPerson(s, q)),
    );
  }
  const guardianGaps = (f) =>
    ['NAME_FR', 'NAME_AR'].filter((gap) =>
      guardiansOf(f.id).some((g) => documentGaps(g, false).includes(gap)),
    );
  const isActive = (f) => listed(f).some((s) => s.status === 'ACTIVE');
  const tabs = {
    ALL: () => true,
    WITH_ACTIVE_STUDENTS: isActive,
    INCOMPLETE: (f) => isActive(f) && guardianGaps(f).length > 0,
    WITHOUT_ACTIVE_STUDENT: (f) => !isActive(f),
  };
  const counts = {
    withActiveStudents: items.filter(tabs.WITH_ACTIVE_STUDENTS).length,
    incomplete: items.filter(tabs.INCOMPLETE).length,
    withoutActiveStudent: items.filter(tabs.WITHOUT_ACTIVE_STUDENT).length,
  };
  items = items.filter(tabs[url.searchParams.get('filter') ?? 'ALL']);
  const view = items.map((f) => {
    const p = primaryOf(f.id);
    const children = childrenOf(f.id);
    return {
      id: f.id,
      primaryGuardian: { ...namesOf(p), relationship: p.relationship, phone: p.phone },
      activeStudentCount: children.filter((c) => c.status === 'ACTIVE').length,
      studentCount: children.length,
      activeStudents: scoped(f)
        .filter((c) => c.status === 'ACTIVE')
        .map((c) => ({
          id: c.id,
          ...namesOf(c),
          establishment: establishmentRef(c.establishmentId),
          currentEnrollment: currentEnrollment(c),
        })),
      guardianGaps: guardianGaps(f),
    };
  });
  view.sort((a, b) => byName(lang)(a.primaryGuardian, b.primaryGuardian));
  return send(res, 200, { ...page(view, url), counts });
}

/** Home page (AC-37): classes of today's school years in the caller's scope. */
function academicOverview(who, res) {
  const day = today();
  const establishments = establishmentsOf(who.tenantId)
    .filter((e) => who.read.has(e.id))
    .map((e) => {
      const own = [...state.setup.years.values()]
        .filter((y) => y.establishmentId === e.id)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const year = own.find((y) => y.endDate >= day) ?? own.at(-1);
      const ofYear = (items) =>
        [...items.values()].filter((i) => year && i.academicYearId === year.id && i.active);
      return {
        establishmentId: e.id,
        academicYearLabel: year?.label ?? null,
        offeredLevelCount: new Set(ofYear(state.setup.offeredLevels).map((l) => l.catalogLevelId))
          .size,
        activeClassCount: ofYear(state.setup.classes).length,
      };
    });
  const labels = new Set(establishments.map((e) => e.academicYearLabel).filter(Boolean));
  return send(res, 200, {
    academicYearLabel: labels.size === 1 ? [...labels][0] : null,
    activeClassCount: establishments.reduce((n, e) => n + e.activeClassCount, 0),
    establishments,
  });
}

// ------------------------------------------------------------------ matricules

function numberingOf(tenantId) {
  let n = S().numbering.get(tenantId);
  if (!n) {
    n = { prefix: '', width: 5, nextNumber: 1, version: 0 };
    S().numbering.set(tenantId, n);
  }
  return n;
}

const formatMatricule = (n, num) => n.prefix + String(num).padStart(n.width, '0');

function nextFree(n) {
  let num = n.nextNumber;
  while (S().usedMatricules.has(formatMatricule(n, num).toUpperCase())) num++;
  return num;
}

function numberingView(tenantId) {
  const n = numberingOf(tenantId);
  return { ...n, nextMatricule: formatMatricule(n, nextFree(n)) };
}

// ------------------------------------------------------------------ registration

function validateStudentInput(who, raw, prefix, errors, { create }) {
  const names = validateNames(raw ?? {}, prefix, errors);
  const out = { ...names };
  const birthDate = raw?.birthDate ?? null;
  if (birthDate !== null && birthDate !== '') {
    const min = `${Number(today().slice(0, 4)) - 30}${today().slice(4)}`;
    if (!DATE.test(birthDate) || birthDate > today() || birthDate < min)
      errors.push({ field: `${prefix}birthDate`, code: 'student.birthDateOutOfRange' });
  }
  out.birthDate = birthDate || null;
  out.gender = raw?.gender ?? null;
  const notes = clean(raw?.notes);
  if (notes && notes.length > 500)
    errors.push({ field: `${prefix}notes`, code: 'student.notesTooLong' });
  out.notes = notes;
  if (create) {
    out.establishmentId = raw?.establishmentId;
    if (!out.establishmentId)
      errors.push({ field: `${prefix}establishmentId`, code: 'validation.required' });
  }
  const matricule = raw?.matricule;
  if (matricule !== undefined && matricule !== null && matricule !== '') {
    if (!MATRICULE.test(matricule))
      errors.push({ field: `${prefix}matricule`, code: 'student.matriculeFormat' });
    out.matricule = matricule;
  }
  return out;
}

function duplicatesOf(who, input) {
  if (!input.birthDate) return [];
  const fr =
    input.lastNameFr && input.firstNameFr ? key(input.lastNameFr, input.firstNameFr) : null;
  const ar =
    input.lastNameAr && input.firstNameAr ? key(input.lastNameAr, input.firstNameAr) : null;
  return studentsOf(who.tenantId)
    .filter(
      (s) =>
        s.birthDate === input.birthDate &&
        ((fr && s.lastNameFr && key(s.lastNameFr, s.firstNameFr) === fr) ||
          (ar && s.lastNameAr && key(s.lastNameAr, s.firstNameAr) === ar)),
    )
    .map((s) => {
      const inScope = who.read.has(s.establishmentId);
      return {
        inScope,
        id: inScope ? s.id : null,
        matricule: inScope ? s.matricule : null,
        birthDate: inScope ? s.birthDate : null,
        ...namesOf(s),
        establishment: establishmentRef(s.establishmentId),
      };
    });
}

/** Steps 2, 3, 5, 6 of design §6.2 shared by the registration and the sibling add. */
function createStudent(who, res, input, prefix, confirmDuplicate, beforeInsert) {
  const est = state.setup.establishments.get(input.establishmentId);
  if (!est || est.tenantId !== who.tenantId)
    return invalid(res, [{ field: `${prefix}establishmentId`, code: 'validation.invalid' }]);
  if (!who.write.has(input.establishmentId)) return problem(res, 403, 'auth.forbidden');
  if (input.matricule && !who.lead.has(input.establishmentId))
    return problem(res, 403, 'auth.forbidden');
  if (beforeInsert) {
    const stop = beforeInsert();
    if (stop) return stop;
  }
  if (input.matricule && S().usedMatricules.has(input.matricule.toUpperCase())) {
    return problem(res, 409, 'student.matriculeInUse', {
      errors: [{ field: `${prefix}matricule`, code: 'student.matriculeInUse' }],
    });
  }
  if (!confirmDuplicate) {
    const duplicates = duplicatesOf(who, input);
    if (duplicates.length > 0)
      return problem(res, 409, 'student.possibleDuplicate', { duplicates });
  }
  return null;
}

export function insertStudent(who, input, familyId) {
  const n = numberingOf(who.tenantId);
  let matricule = input.matricule;
  if (!matricule) {
    const num = nextFree(n);
    matricule = formatMatricule(n, num);
    n.nextNumber = num + 1;
  }
  S().usedMatricules.add(matricule.toUpperCase());
  const at = now();
  const s = {
    id: randomUUID(),
    tenantId: who.tenantId,
    version: 0,
    createdAt: at,
    updatedAt: at,
    familyId,
    establishmentId: input.establishmentId,
    matricule,
    ...namesOf(input),
    birthDate: input.birthDate,
    gender: input.gender,
    notes: input.notes,
    status: 'ACTIVE',
    archivedOn: null,
    archiveReason: null,
  };
  S().students.set(s.id, s);
  record(who, 'STUDENT', s.id, null, 'student.created');
  return s;
}

function created(res, s) {
  res.writeHead(201, {
    'Content-Type': 'application/json',
    Location: `/api/v1/students/${s.id}`,
  });
  res.end(JSON.stringify({ studentId: s.id, familyId: s.familyId, matricule: s.matricule }));
  return true;
}

function phoneOwner(tenantId, phone, exceptId) {
  return [...S().guardians.values()].find(
    (g) => g.tenantId === tenantId && g.phone === phone && g.id !== exceptId,
  );
}

function validateGuardian(raw, prefix, errors, { requirePhone }) {
  const names = validateNames(raw ?? {}, prefix, errors);
  if (!RELATIONSHIPS.includes(raw?.relationship))
    errors.push({ field: `${prefix}relationship`, code: 'validation.required' });
  let phone = null;
  if (typeof raw?.phone === 'string' && raw.phone.trim() !== '') {
    phone = normalizePhone(raw.phone);
    if (!phone) errors.push({ field: `${prefix}phone`, code: 'phone.invalid' });
  } else if (requirePhone) {
    errors.push({ field: `${prefix}phone`, code: 'guardian.phoneRequiredForPrimary' });
  }
  let email = null;
  if (typeof raw?.email === 'string' && raw.email.trim() !== '') {
    email = raw.email.trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254)
      errors.push({ field: `${prefix}email`, code: 'email.invalid' });
  }
  return { ...names, relationship: raw?.relationship, phone, email };
}

/** Level and class of a registration: `undefined` = none asked, `null` = refused (answered). */
function placeOf(res, body) {
  if (!body.student?.enrollment) return undefined;
  return resolveCurrent(res, body.student.establishmentId, body.student.enrollment, {
    prefix: 'student.enrollment.',
    confirmed: body.confirmOverCapacity === true,
  });
}

async function registerFamily(req, res, who) {
  const body = await readJson(req);
  if (!body || typeof body !== 'object') return problem(res, 400, 'request.malformed');
  const errors = [];
  const raw = Array.isArray(body.guardians) ? body.guardians : [];
  if (raw.length < 1 || raw.length > MAX_GUARDIANS)
    errors.push({ field: 'guardians', code: 'validation.invalid' });
  if (raw.filter((g) => g?.primary === true).length !== 1)
    errors.push({ field: 'guardians', code: 'family.primaryGuardianRequired' });
  const guardians = raw.map((g, i) => ({
    ...validateGuardian(g, `guardians[${i}].`, errors, { requirePhone: g?.primary === true }),
    primary: g?.primary === true,
  }));
  const addressText = clean(body.addressText);
  if (addressText && addressText.length > 300)
    errors.push({ field: 'addressText', code: 'family.addressTooLong' });
  const student = validateStudentInput(who, body.student, 'student.', errors, { create: true });
  if (errors.length) return invalid(res, errors);

  const familyId = randomUUID();
  const stop = createStudent(who, res, student, 'student.', body.confirmDuplicate === true, () => {
    const phoneErrors = [];
    const seen = new Set();
    guardians.forEach((g, i) => {
      if (!g.phone) return;
      if (seen.has(g.phone) || phoneOwner(who.tenantId, g.phone))
        phoneErrors.push({ field: `guardians[${i}].phone`, code: 'guardian.phoneInUse' });
      seen.add(g.phone);
    });
    return phoneErrors.length
      ? problem(res, 409, 'guardian.phoneInUse', { errors: phoneErrors })
      : null;
  });
  if (stop) return stop;
  const place = placeOf(res, body);
  if (place === null) return true;

  const at = now();
  S().families.set(familyId, {
    id: familyId,
    tenantId: who.tenantId,
    version: 0,
    createdAt: at,
    updatedAt: at,
    addressText,
  });
  record(who, 'FAMILY', familyId, familyId, 'family.created');
  for (const g of guardians) {
    const id = randomUUID();
    S().guardians.set(id, {
      id,
      tenantId: who.tenantId,
      familyId,
      version: 0,
      createdAt: at,
      updatedAt: at,
      ...g,
    });
    record(who, 'GUARDIAN', id, familyId, 'guardian.created');
  }
  const s = insertStudent(who, student, familyId);
  if (place) enrollNow(who, s, place);
  return created(res, s);
}

async function addStudentToFamily(req, res, who, familyId) {
  const family = UUID.test(familyId) ? S().families.get(familyId) : null;
  if (!family || family.tenantId !== who.tenantId) return problem(res, 404, 'family.notFound');
  const body = await readJson(req);
  if (!body || typeof body !== 'object') return problem(res, 400, 'request.malformed');
  const errors = [];
  const student = validateStudentInput(who, body.student, 'student.', errors, { create: true });
  if (errors.length) return invalid(res, errors);
  const stop = createStudent(who, res, student, 'student.', body.confirmDuplicate === true);
  if (stop) return stop;
  const place = placeOf(res, body);
  if (place === null) return true;
  const s = insertStudent(who, student, familyId);
  if (place) enrollNow(who, s, place);
  return created(res, s);
}

async function lookup(req, res, who) {
  const body = await readJson(req);
  const phone = normalizePhone(body?.phone);
  if (!phone) return problem(res, 400, 'phone.invalid');
  const g = phoneOwner(who.tenantId, phone);
  if (!g) return send(res, 200, { found: false });
  return send(res, 200, { found: true, family: lookupView(who, g) });
}

/** Family that has this phone, for the import preview, or `null`. */
export function lookupFamily(auth, phone) {
  const g = phone && phoneOwner(auth.tenantId, phone);
  return g ? lookupView(caller(auth), g) : null;
}

function lookupView(who, g) {
  const family = S().families.get(g.familyId);
  const visible = familyVisible(who, family);
  return {
    id: family.id,
    visible,
    guardians: guardiansOf(family.id).map((x) => ({
      ...namesOf(x),
      relationship: x.relationship,
      primary: x.primary,
      phone: visible ? x.phone : null,
      secondPhone: visible ? (x.secondPhone ?? null) : null,
      email: visible ? x.email : null,
    })),
    children: childrenOf(family.id)
      .sort(byName('fr'))
      .map((c) => related(who, c)),
  };
}

// ------------------------------------------------------------------ student operations

function stale(res, entity, version) {
  if (!Number.isInteger(version))
    return invalid(res, [{ field: 'version', code: 'validation.required' }]);
  if (version !== entity.version) return problem(res, 409, 'resource.conflict');
  return null;
}

function touch(entity) {
  entity.version++;
  entity.updatedAt = now();
}

async function studentOperation(req, res, who, url, id, action) {
  const s = loadStudent(who, id);
  if (!s) return problem(res, 404, 'student.notFound');
  const writable = who.write.has(s.establishmentId);
  const lead = who.lead.has(s.establishmentId);

  if (!action && req.method === 'GET') {
    record(who, 'STUDENT', s.id, null, 'student.viewed');
    return send(res, 200, studentDetail(who, s));
  }
  if (action === 'history-events' && req.method === 'GET') {
    if (!lead) return problem(res, 403, 'auth.forbidden');
    return send(
      res,
      200,
      history(who, url, (e) => e.targetType === 'STUDENT' && e.targetId === s.id),
    );
  }
  if (who.suspended) return problem(res, 403, 'organization.suspended');

  if (!action && req.method === 'PATCH') {
    if (!writable) return problem(res, 403, 'auth.forbidden');
    const body = await readJson(req);
    if (!body) return problem(res, 400, 'request.malformed');
    const conflict = stale(res, s, body.version);
    if (conflict) return conflict;
    if (has(body, 'matricule') && !lead) return problem(res, 403, 'auth.forbidden');
    const merged = { ...s };
    for (const k of [
      'lastNameFr',
      'firstNameFr',
      'lastNameAr',
      'firstNameAr',
      'birthDate',
      'gender',
      'notes',
      'matricule',
    ])
      if (has(body, k)) merged[k] = body[k];
    const errors = [];
    const v = validateStudentInput(who, merged, '', errors, { create: false });
    if (errors.length) return invalid(res, errors);
    if (has(body, 'matricule') && body.matricule.toUpperCase() !== s.matricule.toUpperCase()) {
      if (S().usedMatricules.has(body.matricule.toUpperCase()))
        return problem(res, 409, 'student.matriculeInUse', {
          errors: [{ field: 'matricule', code: 'student.matriculeInUse' }],
        });
      S().usedMatricules.add(body.matricule.toUpperCase());
    }
    Object.assign(s, namesOf(v), { birthDate: v.birthDate, gender: v.gender, notes: v.notes });
    if (has(body, 'matricule')) s.matricule = body.matricule;
    touch(s);
    record(who, 'STUDENT', s.id, null, 'student.updated');
    return send(res, 200, studentDetail(who, s));
  }
  if (!action && req.method === 'DELETE') {
    if (!lead) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, s, Number(url.searchParams.get('version')));
    if (conflict) return conflict;
    if (S().referenced.has(s.id) || isEnrolled(s.id)) {
      record(who, 'STUDENT', s.id, null, 'student.deleted', 'denied');
      return problem(res, 409, 'student.inUse');
    }
    S().students.delete(s.id);
    record(who, 'STUDENT', s.id, null, 'student.deleted');
    let familyDeleted = false;
    if (childrenOf(s.familyId).length === 0) {
      for (const g of guardiansOf(s.familyId)) S().guardians.delete(g.id);
      S().families.delete(s.familyId);
      record(who, 'FAMILY', s.familyId, s.familyId, 'family.deleted');
      familyDeleted = true;
    }
    return send(res, 200, { familyDeleted });
  }
  if (req.method !== 'POST') return problem(res, 405, 'request.invalid');
  const body = await readJson(req);
  if (!body) return problem(res, 400, 'request.malformed');

  // F-105 AC-30, AC-31: the months already paid.
  const choice = body.paidInstallmentsChoice ?? 'LATER';
  if (choice !== 'LATER' && !lead) return problem(res, 403, 'auth.forbidden');
  const leave = (lastDay, reason) =>
    withPaid(enrollmentsOf(s.id), () => endEnrollments(who, s, lastDay, reason), {
      choice,
      who,
      review: { type: 'PAID_AFTER_DEPARTURE', eventDate: lastDay },
    });

  if (action === 'archive') {
    if (!writable) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, s, body.version);
    if (conflict) return conflict;
    if (s.status !== 'ACTIVE') return problem(res, 409, 'student.invalidStatus');
    const errors = [];
    if (!body.archivedOn) errors.push({ field: 'archivedOn', code: 'validation.required' });
    else if (!DATE.test(body.archivedOn))
      errors.push({ field: 'archivedOn', code: 'validation.invalid' });
    else if (body.archivedOn > today())
      errors.push({ field: 'archivedOn', code: 'student.archiveDateInFuture' });
    if (!['LEFT', 'TRANSFERRED', 'OTHER'].includes(body.reason))
      errors.push({ field: 'reason', code: 'validation.required' });
    if (errors.length) return invalid(res, errors);
    Object.assign(s, {
      status: 'ARCHIVED',
      archivedOn: body.archivedOn,
      archiveReason: body.reason,
    });
    touch(s);
    leave(body.archivedOn, 'ARCHIVED');
    state.lastArchive = body;
    record(who, 'STUDENT', s.id, null, 'student.archived');
    return send(res, 200, studentDetail(who, s));
  }
  if (action === 'restore') {
    if (!lead) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, s, body.version);
    if (conflict) return conflict;
    if (s.status !== 'ARCHIVED') return problem(res, 409, 'student.invalidStatus');
    Object.assign(s, { status: 'ACTIVE', archivedOn: null, archiveReason: null });
    touch(s);
    reopenEnrollment(who, s);
    record(who, 'STUDENT', s.id, null, 'student.restored');
    return send(res, 200, studentDetail(who, s));
  }
  if (action === 'move-family') {
    if (!lead) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, s, body.version);
    if (conflict) return conflict;
    const target = loadFamily(who, String(body.targetFamilyId ?? ''));
    if (!target) return problem(res, 404, 'family.notFound');
    if (target.id === s.familyId)
      return invalid(res, [{ field: 'targetFamilyId', code: 'validation.invalid' }]);
    s.familyId = target.id;
    touch(s);
    record(who, 'STUDENT', s.id, null, 'student.movedFamily');
    return send(res, 200, studentDetail(who, s));
  }
  if (action === 'change-establishment') {
    if (!who.owner) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, s, body.version);
    if (conflict) return conflict;
    const est = state.setup.establishments.get(body.establishmentId);
    if (!est || est.tenantId !== who.tenantId || est.id === s.establishmentId)
      return invalid(res, [{ field: 'establishmentId', code: 'validation.invalid' }]);
    if (S().referenced.has(s.id)) return problem(res, 409, 'student.inUse');
    const place =
      body.enrollment &&
      resolveCurrent(res, est.id, body.enrollment, {
        prefix: 'enrollment.',
        confirmed: body.confirmOverCapacity === true,
      });
    if (place === null && body.enrollment) return true;
    leave(tunisDate(-1), 'ESTABLISHMENT_CHANGED');
    state.lastMove = body;
    s.establishmentId = est.id;
    if (place) enrollNow(who, s, place);
    touch(s);
    record(who, 'STUDENT', s.id, null, 'student.establishmentChanged');
    return send(res, 200, studentDetail(who, s));
  }
  return problem(res, 404, 'request.invalid');
}

// ------------------------------------------------------------------ family operations

async function familyOperation(req, res, who, url, id, action, guardianId) {
  if (action === 'students' && req.method === 'POST') {
    if (who.suspended) return problem(res, 403, 'organization.suspended');
    if (!who.write.any) return problem(res, 403, 'auth.forbidden');
    return addStudentToFamily(req, res, who, id);
  }
  const f = loadFamily(who, id);
  if (!f) return problem(res, 404, 'family.notFound');

  if (!action && req.method === 'GET') {
    record(who, 'FAMILY', f.id, f.id, 'family.viewed');
    return send(res, 200, familyDetail(who, f));
  }
  if (action === 'history-events' && req.method === 'GET') {
    if (!familyActions(who, f).includes('VIEW_HISTORY')) return problem(res, 403, 'auth.forbidden');
    return send(
      res,
      200,
      history(
        who,
        url,
        (e) => e.contextId === f.id || (e.targetType === 'FAMILY' && e.targetId === f.id),
      ),
    );
  }
  if (who.suspended) return problem(res, 403, 'organization.suspended');
  if (!who.write.any) return problem(res, 403, 'auth.forbidden');
  if (!action && req.method === 'DELETE') {
    if (!who.owner) return problem(res, 403, 'auth.forbidden');
    const conflict = stale(res, f, Number(url.searchParams.get('version')));
    if (conflict) return conflict;
    if (childrenOf(f.id).length > 0) return problem(res, 409, 'family.inUse');
    for (const g of guardiansOf(f.id)) S().guardians.delete(g.id);
    S().families.delete(f.id);
    record(who, 'FAMILY', f.id, f.id, 'family.deleted');
    res.writeHead(204).end();
    return true;
  }
  if (!familyWritable(who, f)) return problem(res, 403, 'auth.forbidden');
  const body = req.method === 'DELETE' ? {} : await readJson(req);
  if (!body) return problem(res, 400, 'request.malformed');

  if (!action && req.method === 'PATCH') {
    const conflict = stale(res, f, body.version);
    if (conflict) return conflict;
    const addressText = clean(body.addressText);
    if (addressText && addressText.length > 300)
      return invalid(res, [{ field: 'addressText', code: 'family.addressTooLong' }]);
    if (has(body, 'addressText')) f.addressText = addressText;
    touch(f);
    record(who, 'FAMILY', f.id, f.id, 'family.updated');
    return send(res, 200, familyDetail(who, f));
  }
  if (action === 'primary-guardian' && req.method === 'PUT') {
    const conflict = stale(res, f, body.version);
    if (conflict) return conflict;
    const g = S().guardians.get(body.guardianId);
    if (!g || g.familyId !== f.id) return problem(res, 404, 'guardian.notFound');
    if (!g.phone)
      return invalid(res, [{ field: 'guardianId', code: 'guardian.phoneRequiredForPrimary' }]);
    for (const other of guardiansOf(f.id)) other.primary = other.id === g.id;
    touch(f);
    record(who, 'FAMILY', f.id, f.id, 'family.updated');
    return send(res, 200, familyDetail(who, f));
  }
  if (action === 'guardians' && !guardianId && req.method === 'POST') {
    const errors = [];
    const g = validateGuardian(body, '', errors, { requirePhone: false });
    if (errors.length) return invalid(res, errors);
    if (guardiansOf(f.id).length >= MAX_GUARDIANS) return problem(res, 409, 'family.guardianLimit');
    if (g.phone && phoneOwner(who.tenantId, g.phone))
      return problem(res, 409, 'guardian.phoneInUse', {
        errors: [{ field: 'phone', code: 'guardian.phoneInUse' }],
      });
    const at = now();
    const created = {
      id: randomUUID(),
      tenantId: who.tenantId,
      familyId: f.id,
      version: 0,
      createdAt: at,
      updatedAt: at,
      ...g,
      primary: false,
    };
    S().guardians.set(created.id, created);
    touch(f);
    record(who, 'GUARDIAN', created.id, f.id, 'guardian.created');
    return send(res, 201, guardianView(created));
  }
  if (action === 'guardians' && guardianId) {
    const g = S().guardians.get(guardianId);
    if (!g || g.familyId !== f.id) return problem(res, 404, 'guardian.notFound');
    if (req.method === 'DELETE') {
      const conflict = stale(res, g, Number(url.searchParams.get('version')));
      if (conflict) return conflict;
      if (g.primary || guardiansOf(f.id).length === 1)
        return problem(res, 409, 'guardian.cannotRemovePrimary');
      S().guardians.delete(g.id);
      touch(f);
      record(who, 'GUARDIAN', g.id, f.id, 'guardian.deleted');
      res.writeHead(204).end();
      return true;
    }
    if (req.method === 'PATCH') {
      const conflict = stale(res, g, body.version);
      if (conflict) return conflict;
      const merged = { ...g };
      for (const k of [
        'lastNameFr',
        'firstNameFr',
        'lastNameAr',
        'firstNameAr',
        'relationship',
        'phone',
        'email',
      ])
        if (has(body, k)) merged[k] = body[k];
      const errors = [];
      const v = validateGuardian(merged, '', errors, { requirePhone: g.primary });
      if (errors.length) return invalid(res, errors);
      if (v.phone && phoneOwner(who.tenantId, v.phone, g.id))
        return problem(res, 409, 'guardian.phoneInUse', {
          errors: [{ field: 'phone', code: 'guardian.phoneInUse' }],
        });
      Object.assign(g, v);
      touch(g);
      touch(f);
      record(who, 'GUARDIAN', g.id, f.id, 'guardian.updated');
      return send(res, 200, guardianView(g));
    }
  }
  return problem(res, 404, 'request.invalid');
}

// ------------------------------------------------------------------ history

function history(who, url, matches) {
  const events = S()
    .events.filter((e) => e.tenantId === who.tenantId && matches(e) && e.outcome !== 'error')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const body = page(events, url, 20);
  body.content = body.content.map((e) => {
    const user = state.users.get(e.actorId);
    const roles = user
      ? user.memberships.filter((m) => m.tenantId === who.tenantId).map((m) => m.role)
      : [];
    const former = roles.length === 0;
    return {
      occurredAt: e.occurredAt,
      action: e.action,
      outcome: e.outcome,
      targetType: e.targetType,
      actor: {
        userId: former ? null : user.id,
        displayName: former ? null : user.name,
        roles: [...new Set(roles)],
        former,
      },
    };
  });
  return body;
}

// ------------------------------------------------------------------ numbering

async function numbering(req, res, who) {
  if (req.method === 'GET') {
    if (!who.lead.any) return problem(res, 403, 'auth.forbidden');
    return send(res, 200, numberingView(who.tenantId));
  }
  if (req.method !== 'PUT') return problem(res, 405, 'request.invalid');
  if (who.suspended) return problem(res, 403, 'organization.suspended');
  if (!who.owner) return problem(res, 403, 'auth.forbidden');
  const body = await readJson(req);
  const n = numberingOf(who.tenantId);
  if (!body) return problem(res, 400, 'request.malformed');
  const conflict = stale(res, n, body.version);
  if (conflict) return conflict;
  const errors = [];
  if (typeof body.prefix !== 'string' || !PREFIX.test(body.prefix))
    errors.push({ field: 'prefix', code: 'studentNumbering.prefixFormat' });
  if (!Number.isInteger(body.width) || body.width < 4 || body.width > 8)
    errors.push({ field: 'width', code: 'validation.invalid' });
  if (errors.length) return invalid(res, errors);
  n.prefix = body.prefix;
  n.width = body.width;
  n.version++;
  return send(res, 200, numberingView(who.tenantId));
}

// ------------------------------------------------------------------ dispatch

const STUDENT_PATH =
  /^\/api\/v1\/students\/([^/]+)(?:\/(archive|restore|move-family|change-establishment|history-events))?$/;
const FAMILY_PATH =
  /^\/api\/v1\/families\/([^/]+)(?:\/(students|primary-guardian|guardians|history-events)(?:\/([^/]+))?)?$/;

export async function handleStudents(req, res, url, auth) {
  const path = url.pathname;
  const isOurs =
    path === '/api/v1/students' ||
    path === '/api/v1/families' ||
    path === '/api/v1/family-lookups' ||
    path === '/api/v1/student-numbering' ||
    path === '/api/v1/academic-overview' ||
    STUDENT_PATH.test(path) ||
    FAMILY_PATH.test(path);
  if (!isOurs) return false;
  const who = caller(auth);
  if (!state.organizations.get(who.tenantId) || !who.read.any)
    return problem(res, 403, 'auth.forbidden');

  if (path === '/api/v1/student-numbering') return numbering(req, res, who);
  if (path === '/api/v1/academic-overview') return academicOverview(who, res);
  if (path === '/api/v1/students' && req.method === 'GET') return listStudents(who, url, res);
  if (path === '/api/v1/families' && req.method === 'GET') return listFamilies(who, url, res);

  const writeOnly = path === '/api/v1/families' || path === '/api/v1/family-lookups';
  if (writeOnly) {
    if (req.method !== 'POST') return problem(res, 405, 'request.invalid');
    if (!who.write.any) return problem(res, 403, 'auth.forbidden');
    if (path === '/api/v1/family-lookups') return lookup(req, res, who);
    if (who.suspended) return problem(res, 403, 'organization.suspended');
    return registerFamily(req, res, who);
  }
  const s = STUDENT_PATH.exec(path);
  if (s) return studentOperation(req, res, who, url, s[1], s[2]);
  const f = FAMILY_PATH.exec(path);
  return familyOperation(req, res, who, url, f[1], f[2], f[3]);
}
