// F-104 endpoints of the stub (docs/api/openapi.yaml, tags `fee-plans` and `fee-plan-activation`):
// the plan of a school year, its fees, prices and discounts, preview and activation. Amounts are
// whole millimes. Discounts are kept but not calculated: the backend tests check the amounts.
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { serviceSubscribers } from './student-fees-seed.mjs';
import { ofYear, paidKeptBy, withPaid } from './student-fees.mjs';

const PATH =
  /^\/api\/v1\/establishments\/([^/]+)\/academic-years\/([^/]+)\/fee-plan(?:\/(fees|discount-rules|change-previews|activation-preview|activate)(?:\/([^/]+)(\/stop)?)?)?$/;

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

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body ? JSON.parse(body) : {};
}

export const millimes = (text) => Number(text.replace('.', ''));
export const money = (n) => {
  const digits = String(Math.abs(n)).padStart(4, '0');
  return `${n < 0 ? '-' : ''}${digits.slice(0, -3)}.${digits.slice(-3)}`;
};
const last = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

function monthsOf(year) {
  const months = [];
  let [y, m] = year.startDate.split('-').map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month > year.endDate.slice(0, 7)) return months;
    months.push(month);
    if (++m > 12) [y, m] = [y + 1, 1];
  }
}

function period(year, plan, rhythm, { key, dueDate }) {
  if (rhythm === 'MONTH') {
    const first = `${key}-01`;
    const startDate = first < year.startDate ? year.startDate : first;
    const due = `${key}-${String(plan.dueDay).padStart(2, '0')}`;
    return { key, startDate, endDate: last(key), dueDate: due < startDate ? startDate : due };
  }
  if (rhythm === 'TERM') {
    const term = year.terms.find((t) => `T${t.ordinal}` === key);
    return {
      key,
      startDate: term.startDate,
      endDate: term.endDate,
      dueDate: dueDate ?? term.startDate,
    };
  }
  return { key, startDate: year.startDate, endDate: year.endDate, dueDate: dueDate ?? null };
}

const pricesOf = (fee, levelId) =>
  fee.prices
    .filter((p) => p.offeredLevelId === levelId)
    .sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));

/** Price of a level in a month: the last one that started, else the first one. */
export const priceIn = (fee, levelId, month) => {
  const prices = pricesOf(fee, levelId);
  return (prices.filter((p) => p.fromMonth <= month).at(-1) ?? prices[0])?.amount ?? null;
};

/** The same once a price has started, else `null`: what is charged. */
export const startedIn = (fee, levelId, month) =>
  pricesOf(fee, levelId)
    .filter((p) => p.fromMonth <= month)
    .at(-1)?.amount ?? null;

const students = (year) =>
  [...state.enrollments.values()].filter((e) => e.academicYearId === year.id && !e.endedOn);

/** What a student of a level pays for the year, without discounts, from a month on. */
function charged(plan, levelId, from) {
  let sum = 0;
  for (const fee of plan.fees) {
    if (fee.kind === 'SERVICE') continue;
    for (const p of fee.periods) {
      const month = p.key.length === 7 ? p.key : (p.dueDate ?? tunisDate(0)).slice(0, 7);
      if (month < from || month < plan.billingStartMonth) continue;
      if (fee.stoppedFrom && month >= fee.stoppedFrom) continue;
      sum += millimes(startedIn(fee, levelId, month) ?? '0.000');
    }
  }
  return sum;
}

const totals = (plan, year, from) =>
  students(year).map((e) => charged(plan, e.placements[0].levelId, from));

function view(plan, year, canEdit) {
  const closed = year.endDate < tunisDate(0);
  const month = tunisDate(0).slice(0, 7);
  return {
    ...plan,
    closed,
    canEdit: canEdit && !closed,
    fees: plan.fees.map((fee) => ({
      ...fee,
      deletable: plan.status === 'DRAFT' || fee.kind === 'SERVICE' || fee.fresh === true,
      prices: fee.prices.map((p) => ({
        ...p,
        current: priceIn(fee, p.offeredLevelId, month) === p.amount,
      })),
    })),
  };
}

function newPlan(establishmentId, year) {
  const plan = {
    id: randomUUID(),
    version: 0,
    establishmentId,
    academicYearId: year.id,
    status: 'DRAFT',
    billingStartMonth: monthsOf(year)[0],
    dueDay: 5,
    activatedAt: null,
    fees: [],
    discountRules: { sibling: [], staff: null, siblingFeeIds: [], staffFeeIds: [], upcoming: [] },
  };
  const months = monthsOf(year).map((key) => ({ key }));
  const add = (kind, nameFr, nameAr, rhythm, periods, schoolServiceId = null) =>
    plan.fees.push({
      id: randomUUID(),
      kind,
      schoolServiceId,
      nameFr,
      nameAr,
      rhythm,
      periods: periods.map((p) => period(year, plan, rhythm, p)),
      prices: [],
      stoppedFrom: null,
    });
  add('REGISTRATION', "Frais d'inscription", 'معلوم الترسيم', 'ONCE', [{ key: 'ONCE' }]);
  add('TUITION', 'Scolarité', 'معلوم الدراسة', 'MONTH', months);
  for (const s of state.setup.services.values()) {
    if (s.establishmentId === establishmentId && s.active)
      add('SERVICE', s.nameFr, s.nameAr, 'MONTH', months, s.id);
  }
  return plan;
}

/**
 * Test seed: the plan of a year with the same price for every level: `{ tuition, registration,
 * services, sibling: { rank: rate }, staff, status, withoutTuition: [short codes] }`.
 */
export function seedPlan({
  establishmentId,
  academicYearId,
  tuition = '280.000',
  registration = '150.000',
  services = '90.000',
  sibling = { 2: '10', 3: '15' },
  staff = '20',
  status = 'ACTIVE',
  withoutTuition = [],
  /** Services left out of the plan. */
  withoutServices = [],
  /** `{ levelCode: { amount, fromMonth } }`: tuition prices planned for later. */
  planned = {},
}) {
  const year = state.setup.years.get(academicYearId);
  const plan = newPlan(establishmentId, year);
  plan.fees = plan.fees.filter((f) => !withoutServices.includes(f.schoolServiceId));
  const levels = [...state.setup.offeredLevels.values()].filter(
    (l) => l.academicYearId === academicYearId,
  );
  const amounts = { TUITION: tuition, REGISTRATION: registration, SERVICE: services };
  for (const fee of plan.fees) {
    fee.prices = levels
      .filter((l) => fee.kind !== 'TUITION' || !withoutTuition.includes(l.shortCode))
      .map((l) => ({
        offeredLevelId: l.id,
        amount: amounts[fee.kind],
        fromMonth: monthsOf(year)[0],
      }));
  }
  for (const l of levels.filter((x) => planned[x.shortCode])) {
    plan.fees
      .find((f) => f.kind === 'TUITION')
      .prices.push({ offeredLevelId: l.id, ...planned[l.shortCode] });
  }
  const ids = plan.fees.filter((f) => f.kind === 'TUITION').map((f) => f.id);
  plan.discountRules = {
    sibling: Object.entries(sibling).map(([rank, rate]) => ({ childRank: Number(rank), rate })),
    staff: staff && { rate: staff },
    siblingFeeIds: ids,
    staffFeeIds: ids,
    upcoming: [],
  };
  plan.status = status;
  state.feePlans.set(`${establishmentId}/${academicYearId}`, plan);
}

/** Applies a fee, a set of rules or a stop to a plan; answers an error code or null. */
function apply(plan, year, { feeId, fee, discountRules, stopFeeId, fromMonth }) {
  const active = plan.status === 'ACTIVE';
  const from = active ? fromMonth : monthsOf(year)[0];
  if (stopFeeId) {
    plan.fees.find((f) => f.id === stopFeeId).stoppedFrom = from;
    return null;
  }
  if (discountRules) {
    const { siblingFeeIds, staffFeeIds, sibling, staff } = discountRules;
    const current = plan.discountRules;
    const later = active && from > tunisDate(0).slice(0, 7);
    plan.discountRules = {
      siblingFeeIds,
      staffFeeIds,
      ...(later
        ? {
            sibling: current.sibling,
            staff: current.staff,
            siblingFeeIds: current.siblingFeeIds,
            staffFeeIds: current.staffFeeIds,
            upcoming: [
              ...current.upcoming.filter((u) => u.fromMonth < from),
              { fromMonth: from, sibling, staff, siblingFeeIds, staffFeeIds },
            ],
          }
        : { sibling, staff, upcoming: [] }),
    };
    return null;
  }
  const prices = fee.prices.map((p) => ({ ...p, fromMonth: from }));
  const known = plan.fees.find((f) => f.id === feeId);
  if (!known) {
    const duplicate =
      fee.schoolServiceId && plan.fees.some((f) => f.schoolServiceId === fee.schoolServiceId);
    if (duplicate) return 'fee.duplicateService';
    plan.fees.push({
      nameAr: null,
      schoolServiceId: null,
      stoppedFrom: null,
      ...fee,
      id: randomUUID(),
      periods: fee.periods.map((p) => period(year, plan, fee.rhythm, p)),
      prices,
    });
    return null;
  }
  known.nameFr = fee.nameFr;
  known.nameAr = fee.nameAr ?? null;
  if (!active) {
    known.rhythm = fee.rhythm;
    known.periods = fee.periods.map((p) => period(year, plan, fee.rhythm, p));
    known.prices = prices;
    return null;
  }
  for (const p of prices) {
    const before = priceIn(known, p.offeredLevelId, from ?? tunisDate(0).slice(0, 7));
    if (before === p.amount) continue;
    known.prices = known.prices.filter(
      (x) => x.offeredLevelId !== p.offeredLevelId || x.fromMonth < from,
    );
    known.prices.push(p);
  }
  return null;
}

function missing(plan, year) {
  const tuition = plan.fees.filter((f) => f.kind === 'TUITION' && !f.stoppedFrom);
  const counts = new Map();
  for (const e of students(year)) {
    const level = e.placements[0].levelId;
    if (!tuition.some((f) => pricesOf(f, level).length > 0))
      counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  const levels = [...counts].map(([offeredLevelId, n]) => ({
    offeredLevelId,
    schoolServiceId: null,
    students: n,
  }));
  // A service with subscribers and no price, or not even in the plan.
  const services = [...serviceSubscribers(state.studentFees)]
    .filter(([id]) => !plan.fees.some((f) => f.schoolServiceId === id && f.prices.length > 0))
    .map(([schoolServiceId, n]) => ({ offeredLevelId: null, schoolServiceId, students: n }));
  return [...levels, ...services];
}

export async function handleFeePlans(req, res, url, auth) {
  const match = PATH.exec(url.pathname);
  if (!match) return false;
  const [, establishmentId, yearId, part, feeId, stop] = match;
  const roles = auth.user.memberships
    .filter(
      (m) =>
        m.tenantId === auth.tenantId &&
        (!m.establishmentId || m.establishmentId === establishmentId),
    )
    .map((m) => m.role);
  const manages = roles.some((r) => r === 'OWNER' || r === 'DIRECTOR');
  const reads = manages || roles.some((r) => r === 'SECRETARY' || r === 'ACCOUNTANT');
  const readsPlan = req.method === 'GET' && !part;
  if (!(readsPlan ? reads : manages)) return problem(res, 403, 'auth.forbidden');
  const suspended = state.organizations.get(auth.tenantId)?.status === 'SUSPENDED';
  if (suspended && req.method !== 'GET') return problem(res, 403, 'organization.suspended');
  const year = state.setup.years.get(yearId);
  if (year?.establishmentId !== establishmentId || year.tenantId !== auth.tenantId)
    return problem(res, 404, 'academicYear.notFound');

  const key = `${establishmentId}/${yearId}`;
  const plan = state.feePlans.get(key);
  const editable = manages && !suspended;
  const answer = (status = 200) => send(res, status, view(plan, year, editable));
  if (!part && req.method === 'POST') {
    if (plan) return problem(res, 409, 'feePlan.alreadyExists');
    const { copyFrom } = await readJson(req);
    const created = newPlan(establishmentId, year);
    let notCopied = [];
    if (copyFrom) {
      const source = state.feePlans.get(`${copyFrom.establishmentId}/${copyFrom.academicYearId}`);
      if (!source) return problem(res, 404, 'feePlan.notFound');
      created.dueDay = source.dueDay;
      notCopied = ['Club échecs'];
    }
    state.feePlans.set(key, created);
    return send(res, 201, { plan: view(created, year, editable), notCopied });
  }
  if (!plan) return problem(res, 404, 'feePlan.notFound');
  if (readsPlan) return answer();

  if (part === 'activation-preview') {
    if (plan.status === 'ACTIVE') return problem(res, 409, 'feePlan.active');
    const missingPrices = missing(plan, year);
    const total = totals(plan, year, plan.billingStartMonth).reduce((a, b) => a + b, 0);
    return send(res, 200, {
      students: students(year).length,
      total: money(total),
      discounts: '0.000',
      toPay: money(total),
      alreadyLate: money(
        total -
          totals(
            plan,
            year,
            [plan.billingStartMonth, tunisDate(0).slice(0, 7)].sort().at(-1),
          ).reduce((a, b) => a + b, 0),
      ),
      canActivate: missingPrices.length === 0,
      missingPrices,
      lateStudents: students(year)
        .filter((e) => e.enrolledOn.slice(0, 7) > plan.billingStartMonth)
        .map((e) => {
          const s = state.students.students.get(e.studentId);
          const className = state.setup.classes.get(e.placements[0].classId)?.name ?? null;
          return {
            enrolledOn: e.enrolledOn,
            student: {
              id: s.id,
              matricule: s.matricule,
              lastNameFr: s.lastNameFr,
              firstNameFr: s.firstNameFr,
              lastNameAr: s.lastNameAr,
              firstNameAr: s.firstNameAr,
              className,
            },
          };
        }),
      registrationFeeSkipped: plan.billingStartMonth > year.startDate.slice(0, 7),
    });
  }

  const body = req.method === 'DELETE' ? {} : await readJson(req);
  if (part === 'change-previews') {
    if (plan.status !== 'ACTIVE') return problem(res, 409, 'feePlan.notActive');
    const copy = structuredClone(plan);
    const code = apply(copy, year, body);
    if (code) return problem(res, 409, code);
    const before = totals(plan, year, '0000-00');
    const after = totals(copy, year, '0000-00');
    const changed = after.map((n, i) => n - before[i]).filter((n) => n !== 0);
    return send(res, 200, {
      students: changed.length,
      difference: money(changed.reduce((a, b) => a + b, 0)),
      correctedKept: 0,
      paidKept: paidKeptBy(copy),
    });
  }
  const version = req.method === 'DELETE' ? Number(url.searchParams.get('version')) : body.version;
  if (version !== plan.version) return problem(res, 409, 'resource.conflict');

  let code = null;
  /** What is already paid keeps its amount (F-105 AC-29). */
  const change = (body_) => withPaid(ofYear(year.id), () => apply(plan, year, body_));
  if (part === 'activate') {
    const missingPrices = missing(plan, year);
    if (missingPrices.length > 0) return problem(res, 409, 'feePlan.incomplete');
    plan.status = 'ACTIVE';
    plan.activatedAt = new Date().toISOString();
    state.lastActivation = body;
  } else if (part === 'discount-rules') {
    code = change({ discountRules: body.rules, fromMonth: body.fromMonth });
  } else if (part === 'fees' && stop) {
    code = change({ stopFeeId: feeId, fromMonth: body.fromMonth });
  } else if (part === 'fees' && req.method === 'DELETE') {
    plan.fees = plan.fees.filter((f) => f.id !== feeId);
  } else if (part === 'fees') {
    code = change({ feeId, fee: body.fee, fromMonth: body.fromMonth });
  } else {
    if (body.billingStartMonth) plan.billingStartMonth = body.billingStartMonth;
    plan.dueDay = body.dueDay;
  }
  if (code) return problem(res, 409, code);
  plan.version++;
  return answer(part === 'fees' && req.method === 'POST' && !feeId ? 201 : 200);
}
