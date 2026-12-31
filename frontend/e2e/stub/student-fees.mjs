// F-104 part E endpoints of the stub (docs/api/openapi.yaml, tags `student-fees`, `subscriptions`,
// `fee-adjustments`, `fee-reviews`). Installments are not stored: they are calculated from the plan,
// the enrollment, the subscriptions, the discounts and the corrections, so an effect is the
// difference between two calculations. Whole millimes. The backend tests check the real rules.
import { openingOf } from './opening-balances.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { event } from './enrollments.mjs';
import { millimes, money, priceIn, startedIn } from './fee-plans.mjs';
import {
  accountRow,
  balancesOf,
  feeChange,
  moneyOn,
  receivedOn,
  releaseOver,
} from './payments.mjs';

const EST = '/api/v1/establishments/([^/]+)';
const YEAR = `${EST}/academic-years/([^/]+)`;
const ROUTES = {
  subscriptions: new RegExp(`^${YEAR}/school-services/([^/]+)/subscriptions$`),
  subscription: new RegExp(`^${EST}/subscriptions/([^/]+?)(/end)?$`),
  fees: new RegExp(`^${YEAR}/student-fees/([^/]+?)(?:/(effects|first-month))?$`),
  correction: new RegExp(`^${EST}/installments/([^/]+)/corrections$`),
  endDiscount: new RegExp(`^${EST}/student-discounts/([^/]+)/end$`),
  family: /^\/api\/v1\/families\/([^/]+)\/(fees|individual-discounts|staff-mark)$/,
  reviews: /^\/api\/v1\/fee-reviews$/,
  decision: new RegExp(`^${EST}/fee-reviews/([^/]+)/decision$`),
};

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
  return body ? JSON.parse(body) : {};
}

const F = () => state.studentFees;
const now = () => tunisDate(0).slice(0, 7);
const uuidOf = (...parts) => {
  const h = createHash('sha1').update(parts.join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const addMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const covers = (x, month) => x.fromMonth <= month && (!x.toMonth || month <= x.toMonth);
const overlap = (a, from, to) => (!to || a.fromMonth <= to) && (!a.toMonth || a.toMonth >= from);

const studentOf = (id) => state.students.students.get(id);
const planOf = (e) => {
  const plan = state.feePlans.get(`${e.establishmentId}/${e.academicYearId}`);
  return plan?.status === 'ACTIVE' ? plan : null;
};
const yearOf = (e) => state.setup.years.get(e.academicYearId);
const enrollmentIn = (studentId, yearId) =>
  [...state.enrollments.values()].find(
    (e) => e.studentId === studentId && e.academicYearId === yearId,
  );
const runningOf = (student) =>
  [...state.enrollments.values()].find(
    (e) =>
      e.studentId === student.id &&
      e.establishmentId === student.establishmentId &&
      yearOf(e).endDate >= tunisDate(0),
  );

/** 1 + the brothers and sisters with an earlier matricule and fees; it stays when one leaves (AC-26). */
function rankOf(student) {
  const before = [...state.students.students.values()].filter(
    (s) =>
      s.familyId === student.familyId &&
      s.matricule < student.matricule &&
      [...state.enrollments.values()].some((e) => e.studentId === s.id && planOf(e)),
  );
  return before.length + 1;
}

/** What a calculation starts from; an effect changes a copy. */
const facts = (e) => ({
  placements: e.placements.map((p) => ({ ...p })),
  endedOn: e.endedOn,
  firstMonth: F().firstMonth.get(e.id) ?? null,
  subscriptions: [...F().subscriptions.values()].filter((s) => s.enrollmentId === e.id),
  individual: [...F().individual.values()].filter((d) => d.enrollmentId === e.id),
  staff: F().staff.get(e.id) ?? null,
  siblingEnd: F().siblingEnd.get(e.id) ?? null,
  corrections: F().corrections,
  kept: F().kept,
});

const lowered = (list, value) =>
  value.rate
    ? Math.round((list * Number(value.rate)) / 100)
    : Math.min(list, millimes(value.amount));

function discountsAt(plan, x, rank, fee, month) {
  const own = x.individual.find((d) => d.feeId === fee.id && covers(d, month));
  if (own) return [{ type: 'INDIVIDUAL', value: own.value }];
  const { sibling, staff, siblingFeeIds, staffFeeIds } = plan.discountRules;
  const rule = sibling.find((r) => r.childRank === Math.min(rank, 4));
  return [
    rule && siblingFeeIds.includes(fee.id) && (!x.siblingEnd || month <= x.siblingEnd)
      ? { type: 'SIBLING', value: rule }
      : null,
    staff && x.staff && staffFeeIds.includes(fee.id) && covers(x.staff, month)
      ? { type: 'STAFF', value: staff }
      : null,
  ].filter(Boolean);
}

/** The installments of an enrollment, sorted by start. */
function calculate(e, x = facts(e)) {
  const plan = planOf(e);
  if (!plan) return [];
  const rank = rankOf(studentOf(e.studentId));
  const levelAt = (date) =>
    (
      x.placements
        .filter((p) => (p.feesFrom ?? p.fromDate) <= date)
        .sort((a, b) => (b.feesFrom ?? b.fromDate).localeCompare(a.feesFrom ?? a.fromDate))[0] ??
      x.placements.at(-1)
    ).levelId;
  const first = [plan.billingStartMonth, x.firstMonth ?? ''].sort().at(-1);
  const rows = [];
  for (const fee of plan.fees) {
    for (const p of fee.periods) {
      const once = fee.rhythm === 'ONCE';
      const startDate = once ? (p.dueDate ?? e.enrolledOn) : p.startDate;
      const month = p.key.length === 7 ? p.key : startDate.slice(0, 7);
      if (!once && month < first) continue;
      if (fee.stoppedFrom && month >= fee.stoppedFrom) continue;
      if (x.endedOn && startDate > x.endedOn) continue;
      if (
        fee.kind === 'SERVICE' &&
        !x.subscriptions.some((s) => s.schoolServiceId === fee.schoolServiceId && covers(s, month))
      )
        continue;
      // AC-33: a fee charged once follows the new level when it was ticked
      const ticked = x.placements.find((p) => p.onceFeeIds?.includes(fee.id));
      const price = once
        ? priceIn(fee, ticked?.levelId ?? levelAt(e.enrolledOn), month)
        : startedIn(fee, levelAt(startDate), month);
      const id = uuidOf(e.id, fee.id, p.key);
      if (price === null || F().removed.has(id)) continue;
      const list = millimes(price);
      const best = discountsAt(plan, x, rank, fee, month)
        .map((d) => ({ ...d, off: lowered(list, d.value) }))
        .sort((a, b) => b.off - a.off)[0];
      const corrections = x.corrections.get(id) ?? [];
      rows.push({
        id,
        fee,
        key: p.key,
        startDate,
        dueDate: p.dueDate ?? startDate,
        list,
        discount: best ?? null,
        amount: corrections.length ? millimes(corrections[0].after) : list - (best?.off ?? 0),
        corrections,
      });
    }
  }
  for (const k of x.kept.values()) {
    if (k.enrollmentId !== e.id || F().removed.has(k.id)) continue;
    const row = rows.find((r) => r.id === k.id);
    if (row && !row.corrections.length) row.amount = k.amount;
    if (!row) rows.push(k);
  }
  return rows.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

// ------------------------------------------------------------------ paid installments (F-105 AC-28…AC-31)

/**
 * The installments with money that a change would touch. They keep their amount, or are released.
 * `x` holds the change; its `kept` is updated.
 */
function settle(e, before, x, choice) {
  const after = new Map(calculate(e, x).map((r) => [r.id, r.amount]));
  const concerned = before.filter((r) => receivedOn(r.id) > 0 && after.get(r.id) !== r.amount);
  for (const r of concerned) {
    if (choice === 'RELEASE') x.kept.delete(r.id);
    else x.kept.set(r.id, { ...r, enrollmentId: e.id });
  }
  return concerned;
}
const releaseAll = (e, ids) => {
  const now_ = new Map(calculate(e).map((r) => [r.id, r.amount]));
  for (const id of ids) releaseOver(id, now_.get(id) ?? 0);
};

/** Runs a change of these enrollments; what was paid keeps its amount, or follows the choice. */
export function withPaid(enrollments, change, { choice = 'KEEP', review = null, who } = {}) {
  const before = enrollments.map((e) => [e, calculate(e)]);
  const result = change();
  for (const [e, rows] of before) {
    if (!state.enrollments.has(e.id)) continue;
    const concerned = settle(e, rows, facts(e), choice);
    if (concerned.length === 0) continue;
    if (choice === 'RELEASE')
      releaseAll(
        e,
        concerned.map((r) => r.id),
      );
    if (!review) continue;
    F().reviews.push({
      id: randomUUID(),
      version: 0,
      status: { KEEP: 'KEPT', RELEASE: 'ENDED', LATER: 'OPEN' }[choice],
      enrollmentId: e.id,
      createdAt: new Date().toISOString(),
      createdBy: who.user.id,
      discountId: null,
      installmentIds: concerned.map((r) => r.id),
      ...review,
    });
  }
  return result;
}
export const enrollmentsOf = (studentId) =>
  [...state.enrollments.values()].filter(
    (e) => e.studentId === studentId && !e.endedOn && yearOf(e).endDate >= tunisDate(0),
  );

/** AC-29: paid installments that a new price would have changed. */
export function paidKeptBy(plan) {
  const key = `${plan.establishmentId}/${plan.academicYearId}`;
  const all = [...state.enrollments.values()].filter(
    (e) => e.academicYearId === plan.academicYearId,
  );
  const before = all.map((e) => [e, calculate(e)]);
  const real = state.feePlans.get(key);
  state.feePlans.set(key, plan);
  const count = before.reduce(
    (n, [e, rows]) => n + settle(e, rows, { ...facts(e), kept: new Map(F().kept) }, 'KEEP').length,
    0,
  );
  state.feePlans.set(key, real);
  return count;
}
export const ofYear = (yearId) =>
  [...state.enrollments.values()].filter((e) => e.academicYearId === yearId);

const isLevel = (r) => r.type === 'PAID_AFTER_LEVEL_CHANGE';
/** `RELEASE_REVIEW` of `previewPaymentEffect`. */
export function releaseEffect(reviewId) {
  const r = F().reviews.find((x) => x.id === reviewId);
  const e = state.enrollments.get(r.enrollmentId);
  const kept = new Map(F().kept);
  r.installmentIds.forEach((id) => kept.delete(id));
  const rows = calculate(e, { ...facts(e), kept }).filter(
    (row) => isLevel(r) || !r.installmentIds.includes(row.id),
  );
  const amounts = new Map(rows.map((row) => [row.id, row.amount]));
  return {
    ...feeChange(
      e,
      studentOf(e.studentId).familyId,
      rows,
      r.installmentIds.map((id) => [id, amounts.get(id) ?? 0]),
    ),
    dueAgain: [],
    pays: [],
    blockedBy: r.status === 'ENDED' ? 'feeReview.decided' : null,
  };
}

/** F-105, test seed: the first service of the plan, until the end of the year. */
export function subscribeCanteen(studentId, fromMonth) {
  const e = runningOf(studentOf(studentId));
  const fee = planOf(e).fees.find((f) => f.kind === 'SERVICE');
  const id = randomUUID();
  F().subscriptions.set(id, {
    id,
    version: 0,
    enrollmentId: e.id,
    schoolServiceId: fee.schoolServiceId,
    fromMonth,
    toMonth: null,
  });
}

/** F-105: what the family owes for an enrollment. */
export const installmentsOf = (enrollment) => calculate(enrollment);

const total = (rows) => rows.reduce((n, r) => n + r.amount, 0);

// ------------------------------------------------------------------ views

const establishmentRef = (id) => {
  const e = state.setup.establishments.get(id);
  return { id, nameFr: e.nameFr, nameAr: e.nameAr ?? null };
};

const names = (s) => ({
  lastNameFr: s.lastNameFr,
  firstNameFr: s.firstNameFr,
  lastNameAr: s.lastNameAr,
  firstNameAr: s.firstNameAr,
});

const studentRef = (e) => {
  const s = studentOf(e.studentId);
  return {
    id: s.id,
    matricule: s.matricule,
    ...names(s),
    className: state.setup.classes.get(e.placements[0].classId)?.name ?? null,
  };
};

const appliedView = (d) =>
  d && { type: d.type, rate: d.value.rate ?? null, amount: money(d.off), childRank: null };

const installmentView = (r, manages) => ({
  id: r.id,
  version: r.corrections.length,
  feeId: r.fee.id,
  feeNameFr: r.fee.nameFr,
  feeNameAr: r.fee.nameAr,
  kind: r.fee.kind,
  periodKey: r.key,
  startDate: r.startDate,
  dueDate: r.dueDate,
  alreadyDue: r.dueDate <= tunisDate(0),
  listAmount: money(r.list),
  discount: appliedView(r.discount),
  amount: money(r.amount),
  ...moneyOn(r),
  corrections: r.corrections,
  allowedActions: manages ? ['CORRECT'] : [],
});

function subscriptionView(s, can) {
  const e = state.enrollments.get(s.enrollmentId);
  const over = !!s.toMonth && s.toMonth < now();
  const fee = planOf(e)?.fees.find((f) => f.schoolServiceId === s.schoolServiceId);
  return {
    id: s.id,
    version: s.version,
    student: studentRef(e),
    schoolServiceId: s.schoolServiceId,
    fromMonth: s.fromMonth,
    toMonth: s.toMonth,
    current: !over && s.fromMonth <= now(),
    priceMissing: !over && !!planOf(e) && !priceOf(fee, e, s.fromMonth),
    canEnd: !over && can.subscribe && yearOf(e).endDate >= tunisDate(0),
  };
}
const priceOf = (fee, e, month) => fee && priceIn(fee, e.placements[0].levelId, month);

const individualView = (d) => ({
  id: d.id,
  version: d.version,
  type: 'INDIVIDUAL',
  feeId: d.feeId,
  childRank: null,
  rate: d.value.rate ?? null,
  amount: d.value.amount ?? null,
  fromMonth: d.fromMonth,
  toMonth: d.toMonth,
  reason: d.reason,
});

function automaticViews(e) {
  const plan = planOf(e);
  if (!plan) return [];
  const rank = rankOf(studentOf(e.studentId));
  const rule = plan.discountRules.sibling.find((r) => r.childRank === Math.min(rank, 4));
  const staff = F().staff.get(e.id);
  const base = { version: 0, feeId: null, childRank: null, reason: null };
  return [
    rule && {
      ...base,
      id: uuidOf(e.id, 'SIBLING'),
      type: 'SIBLING',
      childRank: rank,
      rate: rule.rate ?? null,
      amount: rule.amount ?? null,
      fromMonth: plan.billingStartMonth,
      toMonth: F().siblingEnd.get(e.id) ?? null,
    },
    staff &&
      plan.discountRules.staff && {
        ...base,
        id: uuidOf(e.id, 'STAFF'),
        type: 'STAFF',
        rate: plan.discountRules.staff.rate ?? null,
        amount: plan.discountRules.staff.amount ?? null,
        fromMonth: staff.fromMonth,
        toMonth: staff.toMonth,
      },
  ].filter(Boolean);
}
const discountsOf = (e) => [...automaticViews(e), ...facts(e).individual.map(individualView)];

function stateOf(e) {
  const plan = planOf(e);
  if (!plan) return 'PLAN_NOT_ACTIVE';
  if (e.endedOn) return 'ENDED';
  const tuition = plan.fees.filter((f) => f.kind === 'TUITION');
  return tuition.some((f) => priceIn(f, e.placements[0].levelId, now()) !== null)
    ? 'CHARGED'
    : 'PRICE_MISSING';
}

const sums = (rows) => {
  const all = rows.map(moneyOn);
  const of = (key) => money(all.reduce((n, m) => n + millimes(m[key]), 0));
  return { paid: of('paid'), covered: of('covered'), left: of('left') };
};

function feesView(e, can) {
  const rows = calculate(e);
  const plan = planOf(e);
  return {
    version: plan ? 0 : null,
    student: studentRef(e),
    academicYearId: e.academicYearId,
    academicYearLabel: yearOf(e).label,
    establishment: establishmentRef(e.establishmentId),
    state: stateOf(e),
    firstMonth: plan ? (F().firstMonth.get(e.id) ?? plan.billingStartMonth) : null,
    total: money(total(rows)),
    ...sums(rows),
    familyId: studentOf(e.studentId).familyId,
    familyCredit:
      balancesOf([e.establishmentId], studentOf(e.studentId).familyId)[0]?.credit ?? '0.000',
    installments: rows.map((r) => installmentView(r, can.manage)),
    subscriptions: facts(e).subscriptions.map((s) => subscriptionView(s, can)),
    discounts: discountsOf(e),
    openingBalance: openingOf(e.establishmentId, e.studentId),
    canManage: can.manage,
  };
}

// ------------------------------------------------------------------ effects

function compare(before, after, extra = {}) {
  const old = new Map(before.map((r) => [r.id, r]));
  const kept = new Set(after.map((r) => r.id));
  const changed = after.find((r) => old.get(r.id)?.amount !== r.amount);
  return {
    totalBefore: money(total(before)),
    totalAfter: money(total(after)),
    difference: money(total(after) - total(before)),
    staysDue: '0.000',
    cancelled: money(total(before.filter((r) => !kept.has(r.id)))),
    periodAmountBefore: changed && old.has(changed.id) ? money(old.get(changed.id).amount) : null,
    periodAmountAfter: changed ? money(changed.amount) : null,
    firstPeriodStart: changed?.startDate ?? null,
    onceFees: [],
    subscriptionsEnded: 0,
    priceMissing: false,
    correctedKept: 0,
    dueKept: 0,
    blockedBy: null,
    newEstablishmentPeriodAmount: null,
    newEstablishmentRegistrationFee: null,
    ...extra,
  };
}

function effect(res, e, q, can) {
  const before = calculate(e);
  const x = { ...facts(e), kept: new Map(F().kept) };
  const plan = planOf(e);
  const choice = q.paidInstallmentsChoice ?? 'LATER';
  if (choice !== 'LATER' && !can.manage) return problem(res, 403, 'auth.forbidden');
  /** `asks`: the actions with the choice of AC-30; the others always keep what is paid (AC-29). */
  const answer = (extra = {}, asks = false) => {
    const corrected = q.action === 'CORRECT';
    const how = asks ? choice : 'KEEP';
    const concerned = corrected ? [] : settle(e, before, x, how);
    const after = calculate(e, x);
    const amounts = new Map(after.map((r) => [r.id, r.amount]));
    const released = corrected
      ? [[q.installmentId, millimes(q.amount)]]
      : how === 'RELEASE'
        ? concerned.map((r) => [r.id, amounts.get(r.id) ?? 0])
        : [];
    return send(res, 200, {
      ...compare(before, after, extra),
      ...(extra.departure && { staysDue: money(total(after)), departure: undefined }),
      paidKept: how === 'RELEASE' ? 0 : concerned.length,
      paidInstallments: asks ? concerned.map((r) => accountRow(e, r)) : [],
      ...feeChange(e, studentOf(e.studentId).familyId, after, released),
    });
  };
  const departure = (date) => {
    x.endedOn = date;
    return answer(
      {
        departure: true,
        subscriptionsEnded: x.subscriptions.filter(
          (s) => !s.toMonth || s.toMonth > date.slice(0, 7),
        ).length,
      },
      true,
    );
  };
  switch (q.action) {
    case 'CHANGE_LEVEL': {
      if (q.fromMonth && plan && q.fromMonth < plan.billingStartMonth)
        return invalid(res, 'fromMonth', 'fee.monthInvalid');
      x.placements.unshift({
        levelId: q.offeredLevelId,
        fromDate: q.date ?? tunisDate(0),
        feesFrom: q.fromMonth ? `${q.fromMonth}-01` : null,
        onceFeeIds: q.onceFeeIds ?? [],
      });
      const once = (plan?.fees ?? [])
        .filter((f) => f.rhythm === 'ONCE' && f.kind !== 'SERVICE')
        .map((f) => ({
          feeId: f.id,
          nameFr: f.nameFr,
          nameAr: f.nameAr,
          before: priceIn(f, e.placements[0].levelId, now()),
          after: priceIn(f, q.offeredLevelId, now()),
        }))
        .filter((f) => f.before !== f.after);
      const tuition = plan?.fees.filter((f) => f.kind === 'TUITION') ?? [];
      return answer(
        {
          onceFees: once,
          priceMissing: !!plan && !tuition.some((f) => priceIn(f, q.offeredLevelId, now())),
        },
        true,
      );
    }
    case 'ARCHIVE':
      return departure(q.date);
    case 'CHANGE_ESTABLISHMENT': {
      const year = [...state.setup.years.values()].find(
        (y) => y.establishmentId === q.establishmentId,
      );
      const there = year && state.feePlans.get(`${q.establishmentId}/${year.id}`);
      const price = (kind) =>
        (there?.status === 'ACTIVE' &&
          q.offeredLevelId &&
          priceIn(
            there.fees.find((f) => f.kind === kind),
            q.offeredLevelId,
            now(),
          )) ||
        null;
      x.endedOn = tunisDate(-1);
      return answer(
        {
          departure: true,
          subscriptionsEnded: x.subscriptions.length,
          newEstablishmentPeriodAmount: price('TUITION'),
          newEstablishmentRegistrationFee: price('REGISTRATION'),
        },
        true,
      );
    }
    case 'CANCEL_ENROLLMENT': {
      const touched =
        x.subscriptions.length > 0 ||
        x.individual.length > 0 ||
        before.some((r) => r.corrections.length > 0 || receivedOn(r.id) > 0);
      const due = before.some((r) => r.dueDate <= tunisDate(0));
      return send(res, 200, {
        ...compare(before, []),
        blockedBy: touched
          ? 'enrollment.inUse'
          : due && !can.manage
            ? 'installment.alreadyDue'
            : null,
      });
    }
    case 'SUBSCRIBE': {
      const same = x.subscriptions.filter((s) => s.schoolServiceId === q.schoolServiceId);
      if (same.some((s) => overlap(s, q.fromMonth, q.toMonth)))
        return answer({ blockedBy: 'subscription.overlap' });
      const fee = plan?.fees.find((f) => f.schoolServiceId === q.schoolServiceId);
      if (plan && !priceOf(fee, e, q.fromMonth))
        return answer({ blockedBy: 'service.notPriced', priceMissing: true });
      x.subscriptions.push({
        schoolServiceId: q.schoolServiceId,
        fromMonth: q.fromMonth,
        toMonth: q.toMonth ?? null,
      });
      return answer();
    }
    case 'END_SUBSCRIPTION':
      x.subscriptions = x.subscriptions.map((s) =>
        s.id === q.subscriptionId ? { ...s, toMonth: q.toMonth } : s,
      );
      return answer({ subscriptionsEnded: 1 }, true);
    case 'INDIVIDUAL_DISCOUNT': {
      const same = x.individual.filter((d) => d.feeId === q.feeId);
      if (same.some((d) => overlap(d, q.fromMonth, q.toMonth)))
        return answer({ blockedBy: 'studentDiscount.overlap' });
      x.individual.push({ ...q, toMonth: q.toMonth ?? null });
      return answer();
    }
    case 'END_DISCOUNT':
      endDiscountIn(x, e, q.studentDiscountId, q.toMonth);
      return answer();
    case 'CORRECT':
      x.corrections = new Map(x.corrections).set(q.installmentId, [{ after: q.amount }]);
      return answer();
    case 'FIRST_MONTH':
      if (plan && q.fromMonth < plan.billingStartMonth)
        return invalid(res, 'fromMonth', 'fee.monthInvalid');
      x.firstMonth = q.fromMonth;
      return answer();
    default:
      return invalid(res, 'action', 'validation.invalid');
  }
}

function endDiscountIn(x, e, id, toMonth) {
  if (id === uuidOf(e.id, 'SIBLING')) x.siblingEnd = toMonth;
  else if (id === uuidOf(e.id, 'STAFF')) x.staff = { ...x.staff, toMonth };
  else x.individual = x.individual.map((d) => (d.id === id ? { ...d, toMonth } : d));
}

function endDiscountNow(id, toMonth) {
  for (const e of state.enrollments.values()) {
    if (!discountsOf(e).some((d) => d.id === id)) continue;
    const own = F().individual.get(id);
    if (own) Object.assign(own, { toMonth, version: own.version + 1 });
    else if (id === uuidOf(e.id, 'SIBLING')) F().siblingEnd.set(e.id, toMonth);
    else F().staff.get(e.id).toMonth = toMonth;
    return e;
  }
  return null;
}

// ------------------------------------------------------------------ reviews

/** Test seed: `{ type, studentId, months?, eventDate? }`; the amounts are those of the months. */
export function addReview({ type, studentId, months = [], eventDate = null }) {
  const e = runningOf(studentOf(studentId));
  const discountType = type.startsWith('STAFF') ? 'STAFF' : 'SIBLING';
  F().reviews.push({
    id: randomUUID(),
    version: 0,
    type,
    status: 'OPEN',
    enrollmentId: e.id,
    createdAt: new Date().toISOString(),
    eventDate,
    discountId:
      type.startsWith('DUE_') || type === 'STAFF_MARK_ADDED' ? null : uuidOf(e.id, discountType),
    installmentIds: calculate(e)
      .filter((r) => months.includes(r.key))
      .map((r) => r.id),
  });
}

const reviewView = (r) => {
  const e = state.enrollments.get(r.enrollmentId);
  return {
    id: r.id,
    version: r.version,
    type: r.type,
    status: r.status,
    student: studentRef(e),
    establishment: establishmentRef(e.establishmentId),
    academicYearId: e.academicYearId,
    createdAt: r.createdAt,
    discount: discountsOf(e).find((d) => d.id === r.discountId) ?? null,
    installments: calculate(e)
      .filter((x) => r.installmentIds.includes(x.id))
      .map((x) => installmentView(x, true)),
    eventDate: r.eventDate,
    createdBy: r.createdBy
      ? { userId: r.createdBy, displayName: state.users.get(r.createdBy)?.name ?? null }
      : null,
    movedAway: studentOf(e.studentId).establishmentId !== e.establishmentId,
  };
};

// ------------------------------------------------------------------ routes

export async function handleStudentFees(req, res, url, auth) {
  const [name, m] =
    Object.entries(ROUTES)
      .map(([k, re]) => [k, re.exec(url.pathname)])
      .find(([, found]) => found) ?? [];
  if (!m) return false;
  const who = { user: auth.user, tenantId: auth.tenantId };
  const mine = auth.user.memberships.filter((x) => x.tenantId === auth.tenantId);
  const at = (establishmentId, roles) =>
    mine.some(
      (x) =>
        roles.includes(x.role) && (!x.establishmentId || x.establishmentId === establishmentId),
    );
  const rights = (id) => ({
    read: at(id, ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT']),
    subscribe: at(id, ['OWNER', 'DIRECTOR', 'SECRETARY']),
    manage: at(id, ['OWNER', 'DIRECTOR']),
  });
  const read = req.method === 'GET' || m[4] === 'effects';
  if (!read && state.organizations.get(auth.tenantId)?.status === 'SUSPENDED')
    return problem(res, 403, 'organization.suspended');
  if (name === 'family') return family(req, res, url, who, rights, m[1], m[2]);
  if (name === 'reviews') {
    state.stats.feeReviews++;
    if (!mine.some((x) => x.role === 'OWNER' || x.role === 'DIRECTOR'))
      return problem(res, 403, 'auth.forbidden');
    const all = F().reviews.filter(
      (r) =>
        r.status === 'OPEN' && rights(state.enrollments.get(r.enrollmentId).establishmentId).manage,
    );
    const size = Number(url.searchParams.get('size') ?? 25);
    const number = Number(url.searchParams.get('page') ?? 0);
    return send(res, 200, {
      content: all.slice(number * size, (number + 1) * size).map(reviewView),
      page: {
        number,
        size,
        totalElements: all.length,
        totalPages: Math.ceil(all.length / size),
      },
    });
  }

  const establishmentId = m[1];
  if (state.setup.establishments.get(establishmentId)?.tenantId !== auth.tenantId)
    return problem(res, 404, 'establishment.notFound');
  const can = rights(establishmentId);
  if (!can.read) return problem(res, 403, 'auth.forbidden');
  const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readJson(req);

  if (name === 'subscriptions') {
    const [, , yearId, schoolServiceId] = m;
    const list = (items) =>
      items
        .map((s) => subscriptionView(s, can))
        .sort((a, b) =>
          (a.student.lastNameFr ?? a.student.lastNameAr).localeCompare(
            b.student.lastNameFr ?? b.student.lastNameAr,
          ),
        );
    if (req.method === 'GET') {
      const items = [...F().subscriptions.values()].filter(
        (s) =>
          s.schoolServiceId === schoolServiceId &&
          state.enrollments.get(s.enrollmentId)?.academicYearId === yearId,
      );
      return send(res, 200, { content: list(items) });
    }
    if (!can.subscribe) return problem(res, 403, 'auth.forbidden');
    if (body.fromMonth < now() && !can.manage) return problem(res, 403, 'auth.forbidden');
    const found = body.studentIds.map((id) => enrollmentIn(id, yearId));
    const refuse = (status, code, bad) => {
      const errors = found.flatMap((e, i) => (bad(e) ? [{ field: `studentIds[${i}]`, code }] : []));
      if (errors.length === 0) return false;
      return problem(res, status, status === 400 ? 'request.invalid' : code, { errors });
    };
    if (refuse(400, 'subscription.notEnrolled', (e) => !e || e.endedOn)) return true;
    if (
      refuse(409, 'subscription.overlap', (e) =>
        facts(e).subscriptions.some(
          (s) => s.schoolServiceId === schoolServiceId && overlap(s, body.fromMonth, body.toMonth),
        ),
      )
    )
      return true;
    if (
      refuse(409, 'service.notPriced', (e) => {
        const fee = planOf(e)?.fees.find((f) => f.schoolServiceId === schoolServiceId);
        return !!planOf(e) && !priceOf(fee, e, body.fromMonth);
      })
    )
      return true;
    const added = found.map((e) => ({
      id: randomUUID(),
      version: 0,
      enrollmentId: e.id,
      schoolServiceId,
      fromMonth: body.fromMonth,
      toMonth: body.toMonth ?? null,
    }));
    for (const s of added) {
      F().subscriptions.set(s.id, s);
      event(who, state.enrollments.get(s.enrollmentId).studentId, 'subscription.created');
    }
    return send(res, 201, { content: list(added) });
  }

  if (name === 'subscription') {
    if (!can.subscribe) return problem(res, 403, 'auth.forbidden');
    const s = F().subscriptions.get(m[2]);
    if (!s) return problem(res, 404, 'subscription.notFound');
    const e = state.enrollments.get(s.enrollmentId);
    const version = m[3] ? body.version : Number(url.searchParams.get('version'));
    if (version !== s.version) return problem(res, 409, 'resource.conflict');
    if (m[3]) {
      const choice = body.paidInstallmentsChoice ?? 'LATER';
      if (choice !== 'LATER' && !can.manage) return problem(res, 403, 'auth.forbidden');
      withPaid(
        [e],
        () => {
          s.toMonth = body.lastMonth;
        },
        {
          choice,
          who,
          review: { type: 'PAID_AFTER_SUBSCRIPTION_END', eventDate: `${body.lastMonth}-28` },
        },
      );
      s.version++;
      event(who, e.studentId, 'subscription.ended');
      return send(res, 200, subscriptionView(s, can));
    }
    const fee = planOf(e)?.fees.find((f) => f.schoolServiceId === s.schoolServiceId);
    const due = calculate(e).some((r) => r.fee === fee && r.dueDate <= tunisDate(0));
    if (calculate(e).some((r) => r.fee === fee && receivedOn(r.id) > 0))
      return problem(res, 409, 'installment.paid');
    if (due && !can.manage) return problem(res, 409, 'installment.alreadyDue');
    F().subscriptions.delete(s.id);
    event(who, e.studentId, 'subscription.cancelled');
    res.writeHead(204).end();
    return true;
  }

  if (name === 'fees') {
    const [, , yearId, studentId, part] = m;
    const e = enrollmentIn(studentId, yearId);
    if (!e || e.establishmentId !== establishmentId) return problem(res, 404, 'student.notFound');
    if (!part) return send(res, 200, feesView(e, can));
    if (part === 'effects') {
      if (!can.subscribe) return problem(res, 403, 'auth.forbidden');
      return effect(res, e, body, can);
    }
    if (!can.manage) return problem(res, 403, 'auth.forbidden');
    withPaid([e], () => F().firstMonth.set(e.id, body.month));
    event(who, studentId, 'studentFees.firstMonthChanged');
    return send(res, 200, feesView(e, can));
  }

  if (!can.manage) return problem(res, 403, 'auth.forbidden');

  if (name === 'correction') {
    for (const e of state.enrollments.values()) {
      const row = calculate(e).find((r) => r.id === m[2]);
      if (!row) continue;
      if (body.version !== row.corrections.length) return problem(res, 409, 'resource.conflict');
      F().corrections.set(row.id, [
        {
          before: money(row.amount),
          after: body.amount,
          reason: body.reason,
          correctedAt: new Date().toISOString(),
          correctedBy: auth.user.name,
        },
        ...row.corrections,
      ]);
      F().kept.delete(row.id);
      releaseOver(row.id, millimes(body.amount));
      event(who, e.studentId, 'installment.corrected');
      return send(
        res,
        200,
        installmentView(
          calculate(e).find((r) => r.id === row.id),
          true,
        ),
      );
    }
    return problem(res, 404, 'installment.notFound');
  }

  if (name === 'endDiscount') {
    const e = endDiscountNow(m[2], body.lastMonth);
    if (!e) return problem(res, 404, 'studentDiscount.notFound');
    event(who, e.studentId, 'studentDiscount.ended');
    return send(
      res,
      200,
      discountsOf(e).find((d) => d.id === m[2]),
    );
  }

  // decision
  const r = F().reviews.find((x) => x.id === m[2]);
  if (!r) return problem(res, 404, 'feeReview.notFound');
  if (r.version !== body.version) return problem(res, 409, 'resource.conflict');
  if (r.status === 'ENDED') return problem(res, 409, 'feeReview.decided');
  const e = state.enrollments.get(r.enrollmentId);
  const view = reviewView(r);
  if (body.decision === 'KEEP') r.status = 'KEPT';
  else if (body.decision === 'REOPEN') r.status = 'OPEN';
  else if (body.decision === 'APPLY') {
    if (r.type !== 'STAFF_MARK_ADDED') return invalid(res, 'decision', 'validation.invalid');
    F().staff.set(e.id, { fromMonth: body.fromMonth, toMonth: null });
    r.status = 'ENDED';
  } else {
    if (r.discountId && !body.fromMonth) return invalid(res, 'fromMonth', 'validation.required');
    if (r.discountId) endDiscountNow(r.discountId, addMonth(body.fromMonth, -1));
    for (const id of r.installmentIds) {
      F().kept.delete(id);
      if (!isLevel(r)) F().removed.add(id);
    }
    releaseAll(e, r.installmentIds);
    r.status = 'ENDED';
  }
  r.version++;
  event(who, e.studentId, 'feeReview.decided');
  return send(res, 200, { ...view, version: r.version, status: r.status });
}

async function family(req, res, url, who, rights, familyId, part) {
  const children = [...state.students.students.values()]
    .filter((s) => s.familyId === familyId && s.tenantId === who.tenantId)
    .sort((a, b) => a.matricule.localeCompare(b.matricule));
  if (!children.some((s) => rights(s.establishmentId).read))
    return problem(res, 404, 'family.notFound');
  const canManage = children.some((s) => rights(s.establishmentId).manage);
  const view = () => {
    let sum = 0;
    const items = children.map((s) => {
      const inScope = rights(s.establishmentId).read;
      const base = { inScope, ...names(s), establishment: establishmentRef(s.establishmentId) };
      if (!inScope) return { ...base, id: null, matricule: null, status: null };
      const e = runningOf(s);
      const rows = e ? calculate(e) : [];
      sum += total(rows);
      return {
        ...base,
        id: s.id,
        matricule: s.matricule,
        status: s.status,
        academicYearId: e?.academicYearId ?? null,
        state: e ? stateOf(e) : null,
        total: e ? money(total(rows)) : null,
        left: e ? sums(rows).left : null,
        discount: appliedView(rows.filter((r) => r.discount).at(-1)?.discount ?? null),
        formerSchools: [...state.enrollments.values()]
          .filter(
            (x) =>
              x.studentId === s.id &&
              x.establishmentId !== s.establishmentId &&
              rights(x.establishmentId).read,
          )
          .map((x) => ({ x, due: total(calculate(x)), left: sums(calculate(x)).left }))
          .filter(({ due }) => due > 0)
          .map(({ x, due, left }) => {
            sum += due;
            return {
              establishment: establishmentRef(x.establishmentId),
              academicYearId: x.academicYearId,
              total: money(due),
              left,
            };
          }),
      };
    });
    const mark = F().marks.get(familyId);
    return {
      staffMark: mark ?? null,
      children: items,
      total: money(sum),
      balances: balancesOf(
        [...state.setup.establishments.values()]
          .filter((x) => x.tenantId === who.tenantId && rights(x.id).read)
          .map((x) => x.id),
        familyId,
      ),
      complete: items.every((c) => c.inScope),
      canManage,
    };
  };
  if (req.method === 'GET') return send(res, 200, view());
  if (!canManage) return problem(res, 403, 'auth.forbidden');

  if (part === 'individual-discounts') {
    const body = await readJson(req);
    for (const c of body.children) {
      const e = enrollmentIn(c.studentId, c.academicYearId);
      const same = facts(e).individual.filter((d) => d.feeId === c.feeId);
      if (same.some((d) => overlap(d, body.fromMonth, body.toMonth)))
        return problem(res, 409, 'studentDiscount.overlap');
    }
    const content = body.children.map((c) => {
      const d = {
        id: randomUUID(),
        version: 0,
        enrollmentId: enrollmentIn(c.studentId, c.academicYearId).id,
        feeId: c.feeId,
        value: body.value,
        fromMonth: body.fromMonth,
        toMonth: body.toMonth ?? null,
        reason: body.reason,
      };
      F().individual.set(d.id, d);
      event(who, c.studentId, 'studentDiscount.created');
      return individualView(d);
    });
    return send(res, 201, { content });
  }

  const running = children.map(runningOf).filter((e) => e && !e.endedOn && planOf(e));
  if (req.method === 'PUT') {
    const { fromMonth } = await readJson(req);
    if (F().marks.has(familyId)) return problem(res, 409, 'family.alreadyStaff');
    F().marks.set(familyId, { version: 0, fromMonth });
    for (const e of running) F().staff.set(e.id, { fromMonth, toMonth: null });
    return send(res, 200, view());
  }
  if (Number(url.searchParams.get('version')) !== F().marks.get(familyId)?.version)
    return problem(res, 409, 'resource.conflict');
  F().marks.delete(familyId);
  for (const e of running)
    if (F().staff.has(e.id))
      addReview({
        type: 'STAFF_MARK_REMOVED',
        studentId: e.studentId,
        eventDate: tunisDate(0),
      });
  return send(res, 200, view());
}

/** AC-23: subscribers now or later. */
export const hasSubscribers = (schoolServiceId) =>
  [...F().subscriptions.values()].some(
    (s) => s.schoolServiceId === schoolServiceId && (!s.toMonth || s.toMonth >= now()),
  );
