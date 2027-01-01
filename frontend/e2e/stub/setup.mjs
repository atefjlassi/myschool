// F-101 endpoints of the stub (docs/api/openapi.yaml, design §5–§7): organization profile, catalog,
// establishments, academic years, offered levels, classes, services and setup progress, with the
// rules the UI relies on (roles and establishment scope, field errors, duplicates, in use, step
// requirements, optimistic versions).
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { classStudentCount, levelStudentCount } from './enrollments.mjs';
import { catalog } from './setup-seed.mjs';
import { hasSubscribers } from './student-fees.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /^\+[1-9][0-9]{7,14}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLASS_NAME = /^[\p{L}\p{N} ._/-]+$/u;
const CYCLES = ['PRESCHOOL', 'PRIMARY', 'PREPARATORY', 'SECONDARY'];
const SERVICE_TYPES = ['CANTEEN', 'TRANSPORT', 'DAYCARE', 'STUDY', 'CLUB', 'OTHER'];
const ORG_STEPS = ['ORGANIZATION', 'ESTABLISHMENTS', 'DONE'];
const EST_STEPS = ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES', 'SERVICES'];
const TERMS_PER_YEAR = 3;

const LEVELS = new Map(catalog.cycles.flatMap((c) => c.levels).map((l) => [l.id, l]));

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function problem(res, status, code, errors) {
  res.writeHead(status, { 'Content-Type': 'application/problem+json' });
  res.end(
    JSON.stringify({
      type: 'about:blank',
      title: 'Error',
      status,
      code,
      ...(errors ? { errors } : {}),
    }),
  );
  return true;
}

const fail = (res, errors) => problem(res, 400, 'request.invalid', errors);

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
const blank = (v) => typeof v !== 'string' || v.trim() === '';
const now = () => new Date().toISOString();

// ------------------------------------------------------------------ caller

function caller({ user, tenantId }) {
  const memberships = user.memberships.filter((m) => m.tenantId === tenantId);
  const roles = new Set(memberships.map((m) => m.role));
  const owner = roles.has('OWNER');
  const staff = memberships.filter((m) => m.role === 'OWNER' || m.role === 'DIRECTOR');
  const all = staff.some((m) => !m.establishmentId);
  const scope = new Set(staff.filter((m) => m.establishmentId).map((m) => m.establishmentId));
  return {
    user,
    tenantId,
    owner,
    staff: staff.length > 0,
    can: (id) => all || scope.has(id),
    visible: (id) => all || scope.has(id),
  };
}

// ------------------------------------------------------------------ views

const of = (map, tenantId) => [...map.values()].filter((x) => x.tenantId === tenantId);
/** Copy without the given (internal) keys. */
function omit(o, ...keys) {
  const out = { ...o };
  for (const k of keys) delete out[k];
  return out;
}

const establishmentView = (e) => omit(e, 'tenantId');
const yearView = (y) => ({
  ...omit(y, 'tenantId'),
  terms: [...y.terms].sort((a, b) => a.ordinal - b.ordinal),
});
const offeredView = (o) => omit(o, 'tenantId', 'establishmentId');
const classView = (c) => omit(c, 'tenantId', 'establishmentId');
const serviceView = (s) => omit(s, 'tenantId', 'sortOrder');

function catalogView() {
  return {
    catalogVersion: catalog.catalogVersion,
    schoolYears: catalog.schoolYears,
    cycles: catalog.cycles.map((c) => ({
      ...c,
      levels: c.levels.map((l) => ({
        ...omit(l, 'sortOrder'),
        sections: l.sections.map((x) => omit(x, 'sortOrder')),
      })),
    })),
  };
}

function profileView(o) {
  return {
    id: o.id,
    legalNameFr: o.legalNameFr,
    legalNameAr: o.legalNameAr,
    taxId: o.taxId,
    phone: o.phone,
    email: o.email,
    addressFr: o.addressFr,
    addressAr: o.addressAr,
    status: o.status,
    updatedAt: o.updatedAt,
    version: o.version,
  };
}

// ------------------------------------------------------------------ helpers

function establishmentsOf(tenantId) {
  return of(state.setup.establishments, tenantId).sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

function yearsOf(tenantId, establishmentId) {
  return of(state.setup.years, tenantId)
    .filter((y) => y.establishmentId === establishmentId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/** Same rule as `AcademicStructureApi.currentYear` (F-101 AC-13). */
function currentYear(tenantId, establishmentId) {
  const today = tunisDate(0);
  const years = yearsOf(tenantId, establishmentId);
  // `years` is most recent first.
  return years.filter((y) => y.endDate >= today).at(-1) ?? years[0] ?? null;
}

function levelsOf(tenantId, yearId) {
  return of(state.setup.offeredLevels, tenantId)
    .filter((o) => o.academicYearId === yearId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function classesOf(tenantId, yearId) {
  const order = new Map(levelsOf(tenantId, yearId).map((o, i) => [o.id, i]));
  return of(state.setup.classes, tenantId)
    .filter((c) => c.academicYearId === yearId)
    .sort(
      (a, b) =>
        (order.get(a.offeredLevelId) ?? 0) - (order.get(b.offeredLevelId) ?? 0) ||
        a.name.localeCompare(b.name, 'fr', { numeric: true }),
    );
}

function servicesOf(tenantId, establishmentId) {
  return of(state.setup.services, tenantId)
    .filter((s) => s.establishmentId === establishmentId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

const normalizeName = (name) =>
  String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ');

/** Merge PATCH: an explicit `null` on a required field is `validation.required` (backend rule). */
function requiredNotNull(body, fields, errors) {
  for (const field of fields) {
    if (has(body, field) && body[field] === null)
      errors.push({ field, code: 'validation.required' });
  }
}

function optionalText(body, field, max, errors) {
  if (!has(body, field) || body[field] === null) return;
  if (typeof body[field] !== 'string') errors.push({ field, code: 'validation.invalid' });
  else if (body[field].length > max) errors.push({ field, code: 'validation.tooLong' });
}

// ------------------------------------------------------------------ setup progress (§5)

function completedMap(tenantId) {
  const map = new Map();
  for (const p of state.setup.progress.filter((x) => x.tenantId === tenantId)) {
    map.set(`${p.step}|${p.establishmentId ?? ''}`, p.completedAt);
  }
  return map;
}

function progressView(who) {
  const done = completedMap(who.tenantId);
  const at = (step, id = null) => done.get(`${step}|${id ?? ''}`) ?? null;
  let nextStep = null;
  const organizationSteps = [];
  if (who.owner) {
    for (const step of ['ORGANIZATION', 'ESTABLISHMENTS']) {
      organizationSteps.push({ step, completedAt: at(step) });
      if (!at(step) && !nextStep) nextStep = { step, establishmentId: null };
    }
  }
  const establishments = establishmentsOf(who.tenantId)
    .filter((e) => who.visible(e.id))
    .map((e) => ({
      establishmentId: e.id,
      nameFr: e.nameFr,
      nameAr: e.nameAr,
      steps: EST_STEPS.map((step) => {
        if (!at(step, e.id) && !nextStep) nextStep = { step, establishmentId: e.id };
        return { step, completedAt: at(step, e.id) };
      }),
    }));
  const doneAt = at('DONE');
  if (who.owner) {
    organizationSteps.push({ step: 'DONE', completedAt: doneAt });
    if (!nextStep && !doneAt) nextStep = { step: 'DONE', establishmentId: null };
  }
  if (doneAt) nextStep = null;
  return { completed: !!doneAt, completedAt: doneAt, nextStep, organizationSteps, establishments };
}

function requirementMet(who, step, establishmentId) {
  const { tenantId } = who;
  if (step === 'ESTABLISHMENTS') return establishmentsOf(tenantId).length > 0;
  if (step === 'ORGANIZATION' || step === 'SERVICES') return true;
  const year = currentYear(tenantId, establishmentId);
  if (step === 'ACADEMIC_YEAR') return !!year && year.terms.length === TERMS_PER_YEAR;
  if (!year) return false;
  if (step === 'LEVELS') return levelsOf(tenantId, year.id).some((o) => o.active);
  if (step === 'CLASSES') return classesOf(tenantId, year.id).some((c) => c.active);
  return false;
}

async function completeStep(req, res, who) {
  const body = await readJson(req);
  if (!body || !(ORG_STEPS.includes(body.step) || EST_STEPS.includes(body.step))) {
    return fail(res, [{ field: 'step', code: 'validation.required' }]);
  }
  const { step } = body;
  const establishmentId = body.establishmentId ?? null;
  if (ORG_STEPS.includes(step)) {
    if (!who.owner) return problem(res, 403, 'auth.forbidden');
    if (establishmentId)
      return fail(res, [{ field: 'establishmentId', code: 'validation.invalid' }]);
  } else {
    if (!establishmentId)
      return fail(res, [{ field: 'establishmentId', code: 'validation.required' }]);
    if (!who.can(establishmentId)) return problem(res, 403, 'auth.forbidden');
    if (
      !state.setup.establishments.get(establishmentId) ||
      state.setup.establishments.get(establishmentId).tenantId !== who.tenantId
    ) {
      return problem(res, 404, 'establishment.notFound');
    }
  }
  const done = completedMap(who.tenantId);
  if (!done.has(`${step}|${establishmentId ?? ''}`)) {
    if (step === 'DONE') {
      const all =
        done.has('ORGANIZATION|') &&
        done.has('ESTABLISHMENTS|') &&
        establishmentsOf(who.tenantId).every((e) =>
          EST_STEPS.every((s) => done.has(`${s}|${e.id}`)),
        );
      if (!all) return problem(res, 409, 'setup.incomplete');
      state.audit.push({
        id: randomUUID(),
        occurredAt: now(),
        actorType: 'USER',
        actorUserId: who.user.id,
        platformScope: false,
        organizationId: who.tenantId,
        action: 'setup.completed',
        targetType: 'ORGANIZATION',
        targetId: who.tenantId,
        outcome: 'ok',
        reason: null,
        errorCode: null,
        requestId: req.headers['x-request-id'] ?? null,
      });
    } else if (!requirementMet(who, step, establishmentId)) {
      return problem(res, 409, 'setup.stepIncomplete');
    }
    state.setup.progress.push({
      tenantId: who.tenantId,
      establishmentId,
      step,
      completedAt: now(),
    });
  }
  send(res, 200, progressView(who));
  return true;
}

// ------------------------------------------------------------------ organization profile (§6.1)

async function patchOrganization(req, res, who) {
  if (!who.owner) return problem(res, 403, 'auth.forbidden');
  const org = state.organizations.get(who.tenantId);
  const body = await readJson(req);
  if (!body || !Number.isInteger(body.version)) {
    return fail(res, [{ field: 'version', code: 'validation.required' }]);
  }
  const errors = [];
  if (has(body, 'phone') && !PHONE.test(body.phone ?? ''))
    errors.push({ field: 'phone', code: 'validation.format' });
  if (has(body, 'email') && body.email !== null && !EMAIL.test(body.email)) {
    errors.push({ field: 'email', code: 'validation.format' });
  }
  optionalText(body, 'legalNameAr', 200, errors);
  optionalText(body, 'taxId', 20, errors);
  optionalText(body, 'addressFr', 300, errors);
  optionalText(body, 'addressAr', 300, errors);
  if (errors.length) return fail(res, errors);
  if (body.version !== org.version) return problem(res, 409, 'resource.conflict');
  for (const k of ['legalNameAr', 'taxId', 'phone', 'email', 'addressFr', 'addressAr']) {
    if (has(body, k)) org[k] = body[k];
  }
  org.version++;
  org.updatedAt = now();
  send(res, 200, profileView(org));
  return true;
}

// ------------------------------------------------------------------ establishments (§6.6)

function validateEstablishment(body, partial) {
  const errors = [];
  if (!partial || has(body, 'nameFr')) {
    if (blank(body.nameFr)) errors.push({ field: 'nameFr', code: 'validation.required' });
    else if (body.nameFr.length > 200) errors.push({ field: 'nameFr', code: 'validation.tooLong' });
  }
  if (!partial || has(body, 'cycles')) {
    if (!Array.isArray(body.cycles) || body.cycles.length === 0) {
      errors.push({ field: 'cycles', code: 'validation.required' });
    } else if (body.cycles.some((c) => !CYCLES.includes(c))) {
      errors.push({ field: 'cycles', code: 'validation.invalid' });
    }
  }
  if (has(body, 'phone') && body.phone !== null && !PHONE.test(body.phone)) {
    errors.push({ field: 'phone', code: 'validation.format' });
  }
  optionalText(body, 'nameAr', 200, errors);
  optionalText(body, 'addressFr', 300, errors);
  optionalText(body, 'addressAr', 300, errors);
  optionalText(body, 'directorNameFr', 200, errors);
  optionalText(body, 'directorNameAr', 200, errors);
  optionalText(body, 'authorizationNumber', 50, errors);
  return errors;
}

const EST_FIELDS = [
  'nameFr',
  'nameAr',
  'cycles',
  'addressFr',
  'addressAr',
  'phone',
  'directorNameFr',
  'directorNameAr',
  'authorizationNumber',
];

function duplicateEstablishment(tenantId, nameFr, exceptId) {
  const key = nameFr.trim().toLowerCase();
  return establishmentsOf(tenantId).some(
    (e) => e.id !== exceptId && e.nameFr.trim().toLowerCase() === key,
  );
}

const sortCycles = (cycles) => CYCLES.filter((c) => cycles.includes(c));

async function establishments(req, res, who, url, id) {
  const method = req.method;
  if (!id) {
    if (method === 'GET') {
      const all = establishmentsOf(who.tenantId).filter((e) => who.visible(e.id));
      const sort = url.searchParams.get('sort') ?? 'createdAt,asc';
      const [field, dir] = sort.split(',');
      if (!['createdAt', 'nameFr'].includes(field) || !['asc', 'desc'].includes(dir)) {
        return fail(res);
      }
      all.sort(
        (a, b) => String(a[field]).localeCompare(String(b[field]), 'fr') * (dir === 'asc' ? 1 : -1),
      );
      const number = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
      const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size') ?? 20) || 20));
      send(res, 200, {
        content: all.slice(number * size, (number + 1) * size).map(establishmentView),
        page: { number, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) },
      });
      return true;
    }
    if (method === 'POST') {
      if (!who.owner) return problem(res, 403, 'auth.forbidden');
      const body = await readJson(req);
      if (!body) return problem(res, 400, 'request.malformed');
      const errors = validateEstablishment(body, false);
      if (errors.length) return fail(res, errors);
      if (duplicateEstablishment(who.tenantId, body.nameFr)) {
        return problem(res, 409, 'establishment.duplicateName');
      }
      const at = now();
      const e = {
        id: randomUUID(),
        tenantId: who.tenantId,
        ...Object.fromEntries(EST_FIELDS.map((f) => [f, body[f] ?? null])),
        nameFr: body.nameFr.trim(),
        cycles: sortCycles(body.cycles),
        createdAt: at,
        updatedAt: at,
        version: 0,
      };
      state.setup.establishments.set(e.id, e);
      send(res, 201, establishmentView(e));
      return true;
    }
    return problem(res, 405, 'request.invalid');
  }
  const e = state.setup.establishments.get(id);
  if (method === 'GET') {
    send(res, 200, establishmentView(e));
    return true;
  }
  if (!who.owner) return problem(res, 403, 'auth.forbidden');
  if (method === 'PATCH') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version)) {
      return fail(res, [{ field: 'version', code: 'validation.required' }]);
    }
    const errors = validateEstablishment(body, true);
    if (errors.length) return fail(res, errors);
    if (body.version !== e.version) return problem(res, 409, 'resource.conflict');
    if (has(body, 'nameFr') && duplicateEstablishment(who.tenantId, body.nameFr, e.id)) {
      return problem(res, 409, 'establishment.duplicateName');
    }
    for (const f of EST_FIELDS) if (has(body, f)) e[f] = body[f];
    if (has(body, 'cycles')) e.cycles = sortCycles(body.cycles);
    e.version++;
    e.updatedAt = now();
    send(res, 200, establishmentView(e));
    return true;
  }
  if (method === 'DELETE') {
    const version = Number(url.searchParams.get('version'));
    if (!Number.isInteger(version) || url.searchParams.get('version') === null) return fail(res);
    if (version !== e.version) return problem(res, 409, 'resource.conflict');
    const used =
      yearsOf(who.tenantId, id).length > 0 ||
      servicesOf(who.tenantId, id).length > 0 ||
      [...state.users.values()].some((u) =>
        u.memberships.some((m) => m.tenantId === who.tenantId && m.establishmentId === id),
      );
    if (used) return problem(res, 409, 'establishment.inUse');
    state.setup.establishments.delete(id);
    state.setup.progress = state.setup.progress.filter((p) => p.establishmentId !== id);
    res.writeHead(204).end();
    return true;
  }
  return problem(res, 405, 'request.invalid');
}

// ------------------------------------------------------------------ academic years (§6.2)

function yearErrors(body) {
  const errors = [];
  const m = /^(\d{4})-(\d{4})$/.exec(body.label ?? '');
  if (!m || Number(m[2]) !== Number(m[1]) + 1)
    errors.push({ field: 'label', code: 'academicYear.labelFormat' });
  const start = DATE.test(body.startDate ?? '') ? body.startDate : null;
  const end = DATE.test(body.endDate ?? '') ? body.endDate : null;
  if (!start) errors.push({ field: 'startDate', code: 'validation.required' });
  if (!end) errors.push({ field: 'endDate', code: 'validation.required' });
  let yearValid = !!start && !!end;
  if (yearValid && end <= start) {
    errors.push({ field: 'endDate', code: 'academicYear.endBeforeStart' });
    yearValid = false;
  } else if (yearValid && (Date.parse(end) - Date.parse(start)) / 86_400_000 > 400) {
    errors.push({ field: 'endDate', code: 'academicYear.tooLong' });
  }
  const terms = Array.isArray(body.terms) ? body.terms : [];
  if (terms.length !== TERMS_PER_YEAR) errors.push({ field: 'terms', code: 'term.count' });
  const ordinals = new Set();
  let ordinalsValid = true;
  terms.forEach((t, i) => {
    const path = `terms[${i}]`;
    if (
      !Number.isInteger(t?.ordinal) ||
      t.ordinal < 1 ||
      t.ordinal > TERMS_PER_YEAR ||
      ordinals.has(t.ordinal)
    ) {
      errors.push({ field: `${path}.ordinal`, code: 'term.ordinal' });
      ordinalsValid = false;
    } else ordinals.add(t.ordinal);
    const ts = DATE.test(t?.startDate ?? '') ? t.startDate : null;
    const te = DATE.test(t?.endDate ?? '') ? t.endDate : null;
    if (!ts || !te) {
      if (!ts) errors.push({ field: `${path}.startDate`, code: 'validation.required' });
      if (!te) errors.push({ field: `${path}.endDate`, code: 'validation.required' });
      ordinalsValid = false;
      return;
    }
    if (te <= ts) errors.push({ field: `${path}.endDate`, code: 'term.endBeforeStart' });
    if (yearValid && ts < start)
      errors.push({ field: `${path}.startDate`, code: 'term.outsideYear' });
    if (yearValid && te > end) errors.push({ field: `${path}.endDate`, code: 'term.outsideYear' });
  });
  if (ordinalsValid) {
    const byOrdinal = terms.map((t, i) => ({ t, i })).sort((a, b) => a.t.ordinal - b.t.ordinal);
    for (let k = 1; k < byOrdinal.length; k++) {
      if (byOrdinal[k].t.startDate <= byOrdinal[k - 1].t.endDate) {
        errors.push({ field: `terms[${byOrdinal[k].i}].startDate`, code: 'term.overlap' });
      }
    }
  }
  return errors;
}

async function academicYears(req, res, who, url, establishmentId, yearId) {
  const method = req.method;
  if (!yearId) {
    if (method === 'GET') {
      send(res, 200, { content: yearsOf(who.tenantId, establishmentId).map(yearView) });
      return true;
    }
  }
  const existing = yearId ? state.setup.years.get(yearId) : null;
  if (
    yearId &&
    (!existing ||
      existing.tenantId !== who.tenantId ||
      existing.establishmentId !== establishmentId)
  ) {
    return problem(res, 404, 'academicYear.notFound');
  }
  if (yearId && method === 'GET') {
    send(res, 200, yearView(existing));
    return true;
  }
  if ((!yearId && method === 'POST') || (yearId && method === 'PUT')) {
    const body = await readJson(req);
    if (!body) return problem(res, 400, 'request.malformed');
    const errors = yearErrors(body);
    if (yearId && !Number.isInteger(body.version))
      errors.push({ field: 'version', code: 'validation.required' });
    if (errors.length) return fail(res, errors);
    if (existing && body.version !== existing.version)
      return problem(res, 409, 'resource.conflict');
    const others = yearsOf(who.tenantId, establishmentId).filter((y) => y.id !== yearId);
    if (others.some((y) => y.label === body.label))
      return problem(res, 409, 'academicYear.duplicateLabel');
    if (others.some((y) => body.startDate <= y.endDate && y.startDate <= body.endDate)) {
      return problem(res, 409, 'academicYear.overlap');
    }
    const terms = body.terms.map((t) => ({
      id: existing?.terms.find((x) => x.ordinal === t.ordinal)?.id ?? randomUUID(),
      ordinal: t.ordinal,
      startDate: t.startDate,
      endDate: t.endDate,
    }));
    const year = existing
      ? Object.assign(existing, {
          label: body.label,
          startDate: body.startDate,
          endDate: body.endDate,
          terms,
          version: existing.version + 1,
        })
      : {
          id: randomUUID(),
          tenantId: who.tenantId,
          establishmentId,
          label: body.label,
          startDate: body.startDate,
          endDate: body.endDate,
          terms,
          version: 0,
        };
    state.setup.years.set(year.id, year);
    send(res, existing ? 200 : 201, yearView(year));
    return true;
  }
  if (yearId && method === 'DELETE') {
    const version = Number(url.searchParams.get('version'));
    if (version !== existing.version) return problem(res, 409, 'resource.conflict');
    if (levelsOf(who.tenantId, yearId).length > 0) return problem(res, 409, 'academicYear.inUse');
    state.setup.years.delete(yearId);
    res.writeHead(204).end();
    return true;
  }
  return problem(res, 405, 'request.invalid');
}

// ------------------------------------------------------------------ offered levels (§6.3)

async function offeredLevels(req, res, who, url, establishmentId, year, levelId) {
  const method = req.method;
  const { tenantId } = who;
  if (!levelId && method === 'GET') {
    send(res, 200, { content: levelsOf(tenantId, year.id).map(offeredView) });
    return true;
  }
  if (!levelId && method === 'PUT') {
    const body = await readJson(req);
    if (!body || !Array.isArray(body.levels))
      return fail(res, [{ field: 'levels', code: 'validation.required' }]);
    const errors = [];
    const desired = new Map(); // key → { level, section }
    body.levels.forEach((item, i) => {
      const level = LEVELS.get(item?.catalogLevelId);
      const sectionIds = Array.isArray(item?.catalogSectionIds) ? item.catalogSectionIds : [];
      if (!level) return errors.push({ field: `levels[${i}]`, code: 'catalog.unknownLevel' });
      if (level.sectionMode === 'REQUIRED' && sectionIds.length === 0) {
        return errors.push({ field: `levels[${i}]`, code: 'offeredLevel.sectionRequired' });
      }
      if (
        (level.sectionMode === 'NONE' && sectionIds.length > 0) ||
        sectionIds.some((s) => !level.sections.some((x) => x.id === s))
      ) {
        return errors.push({ field: `levels[${i}]`, code: 'offeredLevel.sectionNotAllowed' });
      }
      if (sectionIds.length === 0) desired.set(level.id, { level, section: null });
      for (const s of sectionIds) {
        desired.set(`${level.id}/${s}`, { level, section: level.sections.find((x) => x.id === s) });
      }
    });
    if (errors.length) return fail(res, errors);
    const existing = levelsOf(tenantId, year.id);
    const keyOf = (o) =>
      o.catalogSectionId ? `${o.catalogLevelId}/${o.catalogSectionId}` : o.catalogLevelId;
    const removed = existing.filter((o) => !desired.has(keyOf(o)));
    const used = removed.filter((o) =>
      classesOf(tenantId, year.id).some((c) => c.offeredLevelId === o.id),
    );
    if (used.length) {
      return problem(
        res,
        409,
        'offeredLevel.inUse',
        used.map((o) => ({ field: `offeredLevels[${o.id}]`, code: 'offeredLevel.inUse' })),
      );
    }
    for (const o of removed) state.setup.offeredLevels.delete(o.id);
    state.levelSubjects = state.levelSubjects.filter(
      (s) => !removed.some((o) => o.id === s.levelId),
    );
    // Existing pairs keep their `active` flag (reactivation only via PATCH {active: true}).
    for (const [key, { level, section }] of desired) {
      if (existing.some((o) => keyOf(o) === key)) continue;
      const o = {
        id: randomUUID(),
        tenantId,
        establishmentId,
        academicYearId: year.id,
        catalogLevelId: level.id,
        catalogSectionId: section?.id ?? null,
        catalogVersion: catalog.catalogVersion,
        labelFr: section ? `${level.labelFr} — ${section.labelFr}` : level.labelFr,
        labelAr: section ? `${level.labelAr} — ${section.labelAr}` : level.labelAr,
        shortCode: `${level.shortCode}${section?.shortCode ?? ''}`,
        sortOrder: level.sortOrder * 100 + (section?.sortOrder ?? 0),
        active: true,
        version: 0,
      };
      state.setup.offeredLevels.set(o.id, o);
    }
    send(res, 200, { content: levelsOf(tenantId, year.id).map(offeredView) });
    return true;
  }
  const o = state.setup.offeredLevels.get(levelId);
  if (!o || o.tenantId !== tenantId || o.academicYearId !== year.id) {
    return problem(res, 404, 'offeredLevel.notFound');
  }
  if (method === 'PATCH') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version))
      return fail(res, [{ field: 'version', code: 'validation.required' }]);
    const errors = [];
    requiredNotNull(body, ['labelFr', 'labelAr', 'shortCode', 'active'], errors);
    for (const [f, max] of [
      ['labelFr', 160],
      ['labelAr', 160],
      ['shortCode', 10],
    ]) {
      if (has(body, f) && (blank(body[f]) || body[f].length > max)) {
        errors.push({
          field: f,
          code: blank(body[f]) ? 'validation.required' : 'validation.tooLong',
        });
      }
    }
    if (errors.length) return fail(res, errors);
    if (body.version !== o.version) return problem(res, 409, 'resource.conflict');
    for (const f of ['labelFr', 'labelAr', 'shortCode']) if (has(body, f)) o[f] = body[f].trim();
    if (has(body, 'active')) {
      if (o.active && body.active === false) {
        if (levelStudentCount(o.id) > 0) return problem(res, 409, 'class.hasStudents');
        for (const c of classesOf(tenantId, year.id).filter(
          (c) => c.offeredLevelId === o.id && c.active,
        )) {
          c.active = false;
          c.version++;
        }
      }
      o.active = !!body.active;
    }
    o.version++;
    send(res, 200, offeredView(o));
    return true;
  }
  if (method === 'DELETE') {
    if (Number(url.searchParams.get('version')) !== o.version)
      return problem(res, 409, 'resource.conflict');
    if (classesOf(tenantId, year.id).some((c) => c.offeredLevelId === o.id)) {
      return problem(res, 409, 'offeredLevel.inUse');
    }
    state.setup.offeredLevels.delete(o.id);
    res.writeHead(204).end();
    return true;
  }
  return problem(res, 405, 'request.invalid');
}

// ------------------------------------------------------------------ classes (§6.4)

function nameError(name) {
  if (!name) return 'validation.required';
  if (name.length > 30) return 'validation.tooLong';
  if (!CLASS_NAME.test(name)) return 'validation.format';
  return null;
}

function capacityOk(capacity) {
  return (
    capacity === null ||
    capacity === undefined ||
    (Number.isInteger(capacity) && capacity >= 1 && capacity <= 200)
  );
}

async function schoolClasses(req, res, who, url, establishmentId, year, classId) {
  const method = req.method;
  const { tenantId } = who;
  const existing = classesOf(tenantId, year.id);
  if (!classId && method === 'GET') {
    send(res, 200, { content: existing.map(classView) });
    return true;
  }
  if (!classId && method === 'POST') {
    const body = await readJson(req);
    const items = Array.isArray(body?.classes) ? body.classes : null;
    if (!items || items.length < 1 || items.length > 200) {
      return fail(res, [{ field: 'classes', code: 'validation.required' }]);
    }
    const errors = [];
    const levels = levelsOf(tenantId, year.id);
    const names = items.map((item, i) => {
      const name = normalizeName(item?.name);
      const code = nameError(name);
      if (code) errors.push({ field: `classes[${i}].name`, code });
      if (!levels.some((o) => o.id === item?.offeredLevelId && o.active)) {
        errors.push({ field: `classes[${i}].offeredLevelId`, code: 'class.offeredLevelInvalid' });
      }
      if (!capacityOk(item?.capacity))
        errors.push({ field: `classes[${i}].capacity`, code: 'validation.format' });
      return name;
    });
    if (errors.length) return fail(res, errors);
    const taken = new Set(existing.map((c) => c.name.toLowerCase()));
    const seen = new Map();
    const duplicates = [];
    names.forEach((name, i) => {
      const key = name.toLowerCase();
      if (taken.has(key) || seen.has(key))
        duplicates.push({ field: `classes[${i}].name`, code: 'class.duplicateName' });
      seen.set(key, i);
    });
    if (duplicates.length) return problem(res, 409, 'class.duplicateName', duplicates);
    if (existing.length + items.length > 300) return problem(res, 409, 'collection.limitExceeded');
    const created = items.map((item, i) => {
      const c = {
        id: randomUUID(),
        tenantId,
        establishmentId,
        academicYearId: year.id,
        offeredLevelId: item.offeredLevelId,
        name: names[i],
        capacity: item.capacity ?? null,
        active: true,
        version: 0,
      };
      state.setup.classes.set(c.id, c);
      return classView(c);
    });
    send(res, 201, { content: created });
    return true;
  }
  const c = state.setup.classes.get(classId);
  if (!c || c.tenantId !== tenantId || c.academicYearId !== year.id)
    return problem(res, 404, 'class.notFound');
  if (method === 'PATCH') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version))
      return fail(res, [{ field: 'version', code: 'validation.required' }]);
    const errors = [];
    requiredNotNull(body, ['name', 'active'], errors);
    // Backend: a class cannot be reactivated under a deactivated level.
    const level = state.setup.offeredLevels.get(c.offeredLevelId);
    if (body.active === true && level && !level.active) {
      errors.push({ field: 'active', code: 'class.offeredLevelInvalid' });
    }
    const name = has(body, 'name') ? normalizeName(body.name) : null;
    if (name !== null && nameError(name)) errors.push({ field: 'name', code: nameError(name) });
    if (has(body, 'capacity') && !capacityOk(body.capacity))
      errors.push({ field: 'capacity', code: 'validation.format' });
    if (errors.length) return fail(res, errors);
    if (body.version !== c.version) return problem(res, 409, 'resource.conflict');
    if (
      name !== null &&
      existing.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())
    ) {
      return problem(res, 409, 'class.duplicateName', [
        { field: 'name', code: 'class.duplicateName' },
      ]);
    }
    if (name !== null) c.name = name;
    if (has(body, 'capacity')) c.capacity = body.capacity;
    if (body.active === false && classStudentCount(c.id) > 0)
      return problem(res, 409, 'class.hasStudents');
    if (has(body, 'active')) c.active = !!body.active;
    c.version++;
    send(res, 200, classView(c));
    return true;
  }
  if (method === 'DELETE') {
    if (Number(url.searchParams.get('version')) !== c.version)
      return problem(res, 409, 'resource.conflict');
    state.setup.classes.delete(c.id);
    res.writeHead(204).end();
    return true;
  }
  return problem(res, 405, 'request.invalid');
}

// ------------------------------------------------------------------ services (§6.5)

async function schoolServices(req, res, who, url, establishmentId, serviceId) {
  const method = req.method;
  const { tenantId } = who;
  const list = servicesOf(tenantId, establishmentId);
  const duplicate = (nameFr, exceptId) =>
    list.some(
      (s) => s.id !== exceptId && s.nameFr.trim().toLowerCase() === nameFr.trim().toLowerCase(),
    );
  if (!serviceId && method === 'GET') {
    send(res, 200, { content: list.map(serviceView) });
    return true;
  }
  if (!serviceId && method === 'POST') {
    const body = await readJson(req);
    if (!body) return problem(res, 400, 'request.malformed');
    const errors = [];
    if (!SERVICE_TYPES.includes(body.type))
      errors.push({ field: 'type', code: 'validation.required' });
    if (blank(body.nameFr)) errors.push({ field: 'nameFr', code: 'validation.required' });
    else if (body.nameFr.length > 100) errors.push({ field: 'nameFr', code: 'validation.tooLong' });
    optionalText(body, 'nameAr', 100, errors);
    if (errors.length) return fail(res, errors);
    if (duplicate(body.nameFr)) return problem(res, 409, 'service.duplicateName');
    if (list.length >= 50) return problem(res, 409, 'collection.limitExceeded');
    const s = {
      id: randomUUID(),
      tenantId,
      establishmentId,
      type: body.type,
      nameFr: body.nameFr.trim(),
      nameAr: body.nameAr ?? null,
      active: true,
      sortOrder: list.length + 1,
      version: 0,
    };
    state.setup.services.set(s.id, s);
    send(res, 201, serviceView(s));
    return true;
  }
  const s = state.setup.services.get(serviceId);
  if (!s || s.tenantId !== tenantId || s.establishmentId !== establishmentId) {
    return problem(res, 404, 'service.notFound');
  }
  if (method === 'PATCH') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version))
      return fail(res, [{ field: 'version', code: 'validation.required' }]);
    const errors = [];
    requiredNotNull(body, ['type', 'nameFr', 'active'], errors);
    if (has(body, 'nameFr') && blank(body.nameFr))
      errors.push({ field: 'nameFr', code: 'validation.required' });
    if (has(body, 'type') && !SERVICE_TYPES.includes(body.type))
      errors.push({ field: 'type', code: 'validation.invalid' });
    optionalText(body, 'nameAr', 100, errors);
    if (errors.length) return fail(res, errors);
    if (body.version !== s.version) return problem(res, 409, 'resource.conflict');
    if (has(body, 'nameFr') && duplicate(body.nameFr, s.id))
      return problem(res, 409, 'service.duplicateName');
    // F-104 AC-23
    if (body.active === false && s.active && hasSubscribers(s.id))
      return problem(res, 409, 'service.hasSubscribers');
    for (const f of ['type', 'nameFr', 'nameAr']) if (has(body, f)) s[f] = body[f];
    if (has(body, 'active')) s.active = !!body.active;
    s.version++;
    send(res, 200, serviceView(s));
    return true;
  }
  if (method === 'DELETE') {
    if (Number(url.searchParams.get('version')) !== s.version)
      return problem(res, 409, 'resource.conflict');
    state.setup.services.delete(s.id);
    res.writeHead(204).end();
    return true;
  }
  return problem(res, 405, 'request.invalid');
}

// ------------------------------------------------------------------ router

const ESTABLISHMENT_PATH =
  /^\/api\/v1\/establishments(?:\/([^/]+)(?:\/(academic-years|school-services)(?:\/([^/]+)(?:\/(offered-levels|school-classes)(?:\/([^/]+))?)?)?)?)?$/;

/** Returns true when the request was an F-101 route (and was answered). */
export async function handleSetup(req, res, url, auth) {
  const path = url.pathname;
  const isSetup =
    path === '/api/v1/organization' ||
    path === '/api/v1/catalog/cycles' ||
    path.startsWith('/api/v1/setup-progress') ||
    ESTABLISHMENT_PATH.test(path);
  if (!isSetup) return false;

  const who = caller(auth);
  const org = state.organizations.get(who.tenantId);
  // F-104: the services of an establishment are read by its SECRETARY and ACCOUNTANT too.
  const services = /^\/api\/v1\/establishments\/([^/]+)\/school-services$/.exec(path);
  if (org && services && req.method === 'GET') {
    const reads = auth.user.memberships.some(
      (x) =>
        x.tenantId === who.tenantId &&
        ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'].includes(x.role) &&
        (!x.establishmentId || x.establishmentId === services[1]),
    );
    if (reads) {
      send(res, 200, { content: servicesOf(who.tenantId, services[1]).map(serviceView) });
      return true;
    }
  }
  // x-roles OWNER, DIRECTOR on every other F-101 operation.
  if (!org || !who.staff) return problem(res, 403, 'auth.forbidden');
  // F-004 AC-8: a suspended organization reads but never writes.
  if (org.status === 'SUSPENDED' && req.method !== 'GET')
    return problem(res, 403, 'organization.suspended');

  if (path === '/api/v1/organization') {
    if (req.method === 'GET') return (send(res, 200, profileView(org)), true);
    if (req.method === 'PATCH') return patchOrganization(req, res, who);
    return problem(res, 405, 'request.invalid');
  }
  if (path === '/api/v1/catalog/cycles') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      ETag: `"${catalog.catalogVersion}"`,
      'Cache-Control': 'private, max-age=3600',
    });
    res.end(JSON.stringify(catalogView()));
    return true;
  }
  if (path === '/api/v1/setup-progress' && req.method === 'GET') {
    send(res, 200, progressView(who));
    return true;
  }
  if (path === '/api/v1/setup-progress/completed-steps' && req.method === 'POST') {
    return completeStep(req, res, who);
  }
  const m = ESTABLISHMENT_PATH.exec(path);
  if (!m) return problem(res, 404, 'request.invalid');
  const [, establishmentId, collection, childId, sub, subId] = m;
  if (!establishmentId) return establishments(req, res, who, url, null);
  if (!UUID.test(establishmentId)) return problem(res, 400, 'request.invalid');
  // ADR-0014: the scope check comes first (403), then the tenant-filtered lookup (404).
  if (!who.can(establishmentId)) return problem(res, 403, 'auth.forbidden');
  const e = state.setup.establishments.get(establishmentId);
  if (!e || e.tenantId !== who.tenantId) return problem(res, 404, 'establishment.notFound');
  if (!collection) return establishments(req, res, who, url, establishmentId);
  if (collection === 'school-services') {
    if (sub) return problem(res, 404, 'request.invalid');
    return schoolServices(req, res, who, url, establishmentId, childId ?? null);
  }
  if (!sub) return academicYears(req, res, who, url, establishmentId, childId ?? null);
  const year = state.setup.years.get(childId);
  if (!year || year.tenantId !== who.tenantId || year.establishmentId !== establishmentId) {
    return problem(res, 404, 'academicYear.notFound');
  }
  if (sub === 'offered-levels')
    return offeredLevels(req, res, who, url, establishmentId, year, subId ?? null);
  return schoolClasses(req, res, who, url, establishmentId, year, subId ?? null);
}
