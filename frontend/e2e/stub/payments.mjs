// F-105 endpoints of the stub (docs/api/openapi.yaml, tags `family-accounts` and `payments`). Whole
// millimes. Nothing calculated is stored: paid, covered, left and credit come from the lines, as in
// ADR-0019. An effect is the same action on a copy of the store. The backend tests check the real rules.
import { randomUUID } from 'node:crypto';
import { state, tunisDate } from './data.mjs';
import { millimes, money } from './fee-plans.mjs';
import { receiptPdf } from './receipt-pdf.mjs';
import { installmentsOf, releaseEffect } from './student-fees.mjs';

const EST = '/api/v1/establishments/([^/]+)';
const ROUTES = [
  ['accounts', new RegExp(`^${EST}/family-accounts$`)],
  ['account', new RegExp(`^${EST}/family-accounts/([^/]+)$`)],
  ['proposal', new RegExp(`^${EST}/family-accounts/([^/]+)/sharing-proposals$`)],
  ['spend', new RegExp(`^${EST}/family-accounts/([^/]+)/credit-uses$`)],
  ['refund', new RegExp(`^${EST}/family-accounts/([^/]+)/refunds$`)],
  ['undo', new RegExp(`^${EST}/credit-uses/([^/]+)/undo$`)],
  ['cancelRefund', new RegExp(`^${EST}/refunds/([^/]+)/cancel$`)],
  ['effect', new RegExp(`^${EST}/payment-effects$`)],
  ['payments', new RegExp(`^${EST}/payments$`)],
  ['payment', new RegExp(`^${EST}/payments/([^/]+)$`)],
  ['cancel', new RegExp(`^${EST}/payments/([^/]+)/cancel$`)],
  ['print', new RegExp(`^${EST}/payments/([^/]+)/receipt-prints$`)],
  ['means', new RegExp(`^${EST}/payments/([^/]+)/means/([^/]+)/(clear|reject|return|put-back)$`)],
  ['reversals', new RegExp(`^${EST}/payment-reversals$`)],
  ['desk', new RegExp(`^${EST}/cash-desk$`)],
];

/** The store; a simulation swaps it for a copy. */
let P;
/** Installments of an enrollment after a change of its fees, while its effect is calculated. */
let AFTER = null;
const sum = (items, f) => items.reduce((n, x) => n + f(x), 0);
const today = () => tunisDate(0);
/** Day in Tunis of an instant. */
const dayOf = (at) => new Date(new Date(at).getTime() + 3_600_000).toISOString().slice(0, 10);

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

// ------------------------------------------------------------------ money

const isPaper = (m) => m.method === 'CHEQUE' || m.method === 'BILL_OF_EXCHANGE';
const paymentOf = (m) => P.payments.find((p) => p.id === m.paymentId);
const live = (m) =>
  !paymentOf(m).cancellation && m.status !== 'REJECTED' && m.status !== 'RETURNED';
const cashed = (m) => !isPaper(m) || m.status === 'CLEARED';
const linesOf = (m) => P.lines.filter((l) => l.meansId === m.id && !l.released);
const creditOf = (m) =>
  live(m)
    ? m.amount -
      sum(linesOf(m), (l) => l.amount) -
      sum(
        P.refunds.filter((r) => !r.cancellation),
        (r) => r.parts[m.id] ?? 0,
      )
    : 0;

/** Installments of the family here, in the order of the proposal (AC-7). */
function installments(establishmentId, familyId) {
  const students = [...state.students.students.values()].filter((s) => s.familyId === familyId);
  return students
    .flatMap((s) =>
      [...state.enrollments.values()]
        .filter((e) => e.studentId === s.id && e.establishmentId === establishmentId)
        .flatMap((e) =>
          (AFTER?.id === e.id ? AFTER.rows : installmentsOf(e)).map((r, i) => ({
            id: r.id,
            student: s,
            fee: r.fee,
            rank: i,
            key: r.key,
            dueDate: r.dueDate,
            amount: r.amount,
            year: state.setup.years.get(e.academicYearId),
          })),
        ),
    )
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.student.matricule.localeCompare(b.student.matricule) ||
        a.rank - b.rank,
    );
}

function stateOf(i) {
  let paid = 0;
  let covered = 0;
  const by = new Set();
  for (const l of P.lines.filter((x) => x.installmentId === i.id && !x.released)) {
    const m = P.means.find((x) => x.id === l.meansId);
    if (cashed(m)) paid += l.amount;
    else {
      covered += l.amount;
      by.add(m.method);
    }
  }
  const left = i.amount - paid - covered;
  let label = null;
  if (i.amount > 0) {
    if (left <= 0) {
      if (covered === 0) label = 'PAID';
      else if (by.size === 2) label = 'COVERED_BY_BOTH';
      else label = by.has('CHEQUE') ? 'COVERED_BY_CHEQUE' : 'COVERED_BY_BILL';
    } else if (i.dueDate < today()) label = 'LATE';
    else label = paid + covered > 0 ? 'PARTIAL' : 'UPCOMING';
  }
  return { paid, covered, left, label, by: [...by] };
}

const installmentView = (i) => {
  const s = stateOf(i);
  return {
    id: i.id,
    studentId: i.student.id,
    academicYearId: i.year.id,
    academicYearLabel: i.year.label,
    feeNameFr: i.fee.nameFr,
    feeNameAr: i.fee.nameAr,
    kind: i.fee.kind,
    periodKey: i.key,
    dueDate: i.dueDate,
    amount: money(i.amount),
    paid: money(s.paid),
    covered: money(s.covered),
    left: money(s.left),
    label: s.label,
  };
};

const familyMeans = (e, f) =>
  P.means.filter((m) => paymentOf(m).establishmentId === e && paymentOf(m).familyId === f);

function balance(e, f) {
  const states = installments(e, f).map(stateOf);
  const means = familyMeans(e, f);
  return {
    paid: money(sum(states, (s) => s.paid)),
    covered: money(sum(states, (s) => s.covered)),
    left: money(sum(states, (s) => s.left)),
    credit: money(sum(means, creditOf)),
    refundableCredit: money(sum(means.filter(cashed), creditOf)),
  };
}

// ------------------------------------------------------------------ for the fees (student-fees.mjs)

export function receivedOn(installmentId) {
  P = state.payments;
  return sum(
    P.lines.filter((l) => l.installmentId === installmentId && !l.released),
    (l) => l.amount,
  );
}
/** Paid, covered, left and label of an installment (AC-16). */
export function moneyOn(r) {
  P = state.payments;
  const s = stateOf(r);
  return {
    paid: money(s.paid),
    covered: money(s.covered),
    left: money(s.left),
    coveredBy: s.by,
    label: s.label,
  };
}
export function accountRow(e, r) {
  P = state.payments;
  return installmentView({
    ...r,
    student: state.students.students.get(e.studentId),
    year: state.setup.years.get(e.academicYearId),
  });
}
export function balancesOf(establishmentIds, familyId) {
  P = state.payments;
  return establishmentIds
    .filter((id) => isKnown(id, familyId))
    .map((id) => ({ ...balance(id, familyId), establishment: establishmentRef(id) }));
}
/** Released down to `amount`: cheques with the latest date first, then transfers, then cash. */
export function releaseOver(installmentId, amount, store = state.payments) {
  P = store;
  const of = (l) => P.means.find((m) => m.id === l.meansId);
  const mine = P.lines
    .filter((l) => l.installmentId === installmentId && !l.released)
    .sort(
      (a, b) => rank(of(b)) - rank(of(a)) || (of(b).date ?? '').localeCompare(of(a).date ?? ''),
    );
  let over = sum(mine, (l) => l.amount) - amount;
  for (const l of mine) {
    const part = Math.min(Math.max(over, 0), l.amount);
    if (part === l.amount) l.released = 'fees';
    else l.amount -= part;
    over -= part;
  }
}
/** Balance of the family before and after a change of the fees of an enrollment. */
export function feeChange(e, familyId, rows, released) {
  P = state.payments;
  const balanceBefore = balance(e.establishmentId, familyId);
  /** Credit of the other families: one of them may have paid, before the student changed family. */
  const elsewhere = () =>
    sum(
      P.means.filter(
        (m) =>
          paymentOf(m).establishmentId === e.establishmentId && paymentOf(m).familyId !== familyId,
      ),
      creditOf,
    );
  const others = elsewhere();
  const copy = structuredClone(state.payments);
  AFTER = { id: e.id, rows };
  try {
    for (const [id, amount] of released) releaseOver(id, amount, copy);
    P = copy;
    const other = elsewhere() - others;
    return {
      balanceBefore,
      balanceAfter: balance(e.establishmentId, familyId),
      creditToOtherFamily: other > 0 ? money(other) : null,
    };
  } finally {
    AFTER = null;
    P = state.payments;
  }
}

/** Oldest due date first. */
function propose(e, f, amount) {
  const lines = [];
  for (const i of installments(e, f)) {
    const part = Math.min(amount, stateOf(i).left);
    if (part > 0) lines.push({ installment: i, amount: part });
    amount -= Math.max(0, part);
  }
  return lines;
}

/** AC-9: cash and transfers first, then cheques by date. */
const rank = (m) => (m.method === 'CASH' ? 0 : m.method === 'TRANSFER' ? 1 : 2);
function split(means, lines) {
  const parts = means.map(() => []);
  const rest = lines.map((l) => ({ ...l }));
  const order = means
    .map((m, i) => i)
    .sort(
      (a, b) =>
        rank(means[a]) - rank(means[b]) ||
        (rank(means[a]) === 2 ? (means[a].date ?? '9').localeCompare(means[b].date ?? '9') : 0) ||
        a - b,
    );
  for (const k of order) {
    let left = means[k].amount;
    for (const l of rest) {
      const part = Math.min(left, l.amount);
      if (part <= 0) continue;
      parts[k].push({ installmentId: l.installment.id, amount: part });
      l.amount -= part;
      left -= part;
    }
  }
  return parts;
}

// ------------------------------------------------------------------ views

const nameOf = (s) => ({
  lastNameFr: s.lastNameFr,
  firstNameFr: s.firstNameFr,
  lastNameAr: s.lastNameAr,
  firstNameAr: s.firstNameAr,
});
const establishmentRef = (id) => {
  const e = state.setup.establishments.get(id);
  return { id, nameFr: e.nameFr, nameAr: e.nameAr ?? null };
};
const person = (userId) => ({
  userId,
  displayName: state.users.get(userId)?.name ?? null,
});
const guardiansOf = (familyId) =>
  [...state.students.guardians.values()]
    .filter((g) => g.familyId === familyId)
    .sort((a, b) => Number(b.primary) - Number(a.primary));
const childrenOf = (familyId) =>
  [...state.students.students.values()]
    .filter((s) => s.familyId === familyId)
    .sort((a, b) => a.matricule.localeCompare(b.matricule));

const studentView = (s, can) => ({
  id: s.id,
  matricule: s.matricule,
  ...nameOf(s),
  visible: can.read(s.establishmentId),
});

function familyView(e, familyId, can) {
  const children = childrenOf(familyId);
  const primary = guardiansOf(familyId)[0];
  const visible = children.some((s) => can.read(s.establishmentId));
  const here = children.filter(
    (s) =>
      s.establishmentId === e ||
      [...state.enrollments.values()].some((x) => x.studentId === s.id && x.establishmentId === e),
  );
  return {
    id: familyId,
    visible,
    lastNameFr: visible ? primary.lastNameFr : null,
    lastNameAr: visible ? primary.lastNameAr : null,
    students: here.map((s) => studentView(s, can)),
  };
}
const guardianViews = (familyId) =>
  guardiansOf(familyId).map((g) => ({
    id: g.id,
    ...nameOf(g),
    relationship: g.relationship,
    primary: g.primary,
  }));
const isFormer = (e, familyId) => !childrenOf(familyId).some((s) => s.establishmentId === e);
const isKnown = (e, familyId) =>
  childrenOf(familyId).some((s) => s.establishmentId === e) ||
  installments(e, familyId).length > 0 ||
  familyMeans(e, familyId).length > 0;

const billingStart = (e) =>
  [...state.feePlans.values()]
    .filter((p) => p.establishmentId === e && p.status === 'ACTIVE')
    .map((p) => `${p.billingStartMonth}-01`)
    .sort()[0] ?? '2026-09-01';
const earliest = (e, can) => (can.manage ? billingStart(e) : tunisDate(-7));

const warnings = (e) => [
  ...(state.organizations.get(state.setup.establishments.get(e).tenantId)?.taxId
    ? []
    : ['TAX_ID_MISSING']),
  ...(state.setup.establishments.get(e).nameAr ? [] : ['ARABIC_NAME_MISSING']),
];

function accountView(e, familyId, can) {
  const all = installments(e, familyId);
  const b = balance(e, familyId);
  const inactive = [...state.enrollments.values()].filter(
    (x) =>
      x.establishmentId === e &&
      !x.endedOn &&
      childrenOf(familyId).some((s) => s.id === x.studentId) &&
      state.feePlans.get(`${e}/${x.academicYearId}`)?.status !== 'ACTIVE',
  );
  return {
    family: familyView(e, familyId, can),
    establishment: establishmentRef(e),
    guardians: guardianViews(familyId),
    former: isFormer(e, familyId),
    balance: b,
    dueToday: money(
      sum(
        all.filter((i) => i.dueDate <= today()),
        (i) => stateOf(i).left,
      ),
    ),
    installments: all.filter((i) => stateOf(i).left > 0).map(installmentView),
    inactivePlanYears: [
      ...new Set(inactive.map((x) => state.setup.years.get(x.academicYearId).label)),
    ],
    earliestPaymentDate: earliest(e, can),
    receiptWarnings: warnings(e),
    // Rights of the role: a suspended organization has the same ones, and every write is refused.
    allowedActions: [
      'RECORD_PAYMENT',
      ...(millimes(b.credit) > 0 && millimes(b.left) > 0 ? ['USE_CREDIT'] : []),
      ...(can.manage && millimes(b.refundableCredit) > 0 ? ['REFUND'] : []),
    ],
  };
}

function statusOf(p) {
  if (p.cancellation) return 'CANCELLED';
  const statuses = P.means.filter((m) => m.paymentId === p.id).map((m) => m.status);
  if (statuses.includes('REJECTED')) return 'MEANS_REJECTED';
  if (statuses.includes('RETURNED')) return 'MEANS_RETURNED';
  return statuses.includes('RECEIVED') ? 'TO_CASH' : 'CASHED';
}
const receiptRef = (p) => ({ academicYearLabel: p.yearLabel, number: p.number });

function lineView(l, e, familyId, can) {
  const i = installments(e, familyId).find((x) => x.id === l.installmentId);
  return {
    installmentId: i?.id ?? null,
    student: i ? studentView(i.student, can) : null,
    feeNameFr: i?.fee.nameFr ?? '?',
    feeNameAr: i?.fee.nameAr ?? null,
    periodKey: i?.key ?? '',
    dueDate: i?.dueDate ?? '',
    installmentAmount: i ? money(i.amount) : null,
    amount: money(l.amount),
    live: !l.released,
  };
}

function meansActions(m, p, can) {
  if (!isPaper(m) || p.cancellation) return [];
  if (m.status !== 'RECEIVED') return can.manage ? ['PUT_BACK'] : [];
  const mark = m.depositedOn ? 'UNDO_DEPOSIT' : 'DEPOSIT';
  return [...(can.cheques ? ['CLEAR', 'REJECT', mark] : []), ...(can.manage ? ['RETURN'] : [])];
}
const refundView = (r, can) => ({
  id: r.id,
  version: r.version,
  amount: money(sum(Object.values(r.parts), (n) => n)),
  method: r.method,
  refundDate: r.refundDate,
  reason: r.reason,
  recordedAt: r.recordedAt,
  recordedBy: person(r.recordedBy),
  cancellation: r.cancellation,
  canCancel: can.manage && !r.cancellation,
});

function paymentView(p, can) {
  const { establishmentId: e, familyId: f } = p;
  const means = P.means.filter((m) => m.paymentId === p.id);
  const b = balance(e, f);
  return {
    id: p.id,
    version: p.version,
    establishment: establishmentRef(e),
    family: familyView(e, f, can),
    payer: p.payer,
    paymentDate: p.paymentDate,
    recordedAt: p.recordedAt,
    recordedBy: person(p.recordedBy),
    total: money(p.total),
    credit: money(sum(means, creditOf)),
    status: statusOf(p),
    means: means.map((m) => {
      const mine = P.lines.filter((l) => l.meansId === m.id && l.released !== 'undo');
      const uses = [...new Set(mine.map((l) => l.useId).filter(Boolean))];
      return {
        id: m.id,
        method: m.method,
        amount: money(m.amount),
        bank: m.bank,
        number: m.number,
        date: m.date,
        holderName: m.holderName,
        status: m.status,
        statusDate: m.statusDate,
        depositedOn: m.depositedOn ?? null,
        rejectionReason: m.rejectionReason,
        returnReason: m.returnReason,
        lines: mine.filter((l) => !l.useId).map((l) => lineView(l, e, f, can)),
        creditUses: uses.map((id) => {
          const use = P.uses.find((u) => u.id === id);
          const lines = mine.filter((l) => l.useId === id);
          return {
            id,
            usedAt: use.at,
            usedBy: person(use.by),
            canUndo: can.manage && lines.some((l) => !l.released),
            lines: lines.map((l) => lineView(l, e, f, can)),
          };
        }),
        credit: money(creditOf(m)),
        allowedActions: meansActions(m, p, can),
      };
    }),
    refunds: P.refunds
      .filter((r) => means.some((m) => r.parts[m.id]))
      .map((r) => refundView(r, can)),
    cancellation: p.cancellation,
    receipt: {
      ...receiptRef(p),
      opened: p.opened,
      arabicAvailable: !!state.setup.establishments.get(e).nameAr,
    },
    receiptWarnings: warnings(e),
    balance: b,
    history: [...p.history].reverse(),
    allowedActions: !can.manage
      ? []
      : [
          ...(p.cancellation ? [] : ['CANCEL']),
          ...(!p.cancellation && sum(means.filter(cashed), creditOf) > 0 ? ['REFUND_CREDIT'] : []),
        ],
  };
}

// ------------------------------------------------------------------ actions; each answers an error code or null

const log = (p, by, type, extra = {}) =>
  p.history.push({ type, at: new Date().toISOString(), by: person(by), ...extra });
const release = (m, why) => linesOf(m).forEach((l) => (l.released = why));

function record({ establishmentId, familyId, by, at, paymentDate, means, lines, payerGuardianId }) {
  const guardian = state.students.guardians.get(payerGuardianId) ?? guardiansOf(familyId)[0];
  const day = dayOf(at);
  const years = [...state.setup.years.values()]
    .filter((y) => y.establishmentId === establishmentId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const year = years.findLast((y) => y.startDate <= day) ?? years[0];
  const p = {
    id: randomUUID(),
    version: 0,
    establishmentId,
    familyId,
    payer: nameOf(guardian),
    paymentDate,
    recordedAt: at,
    recordedBy: by,
    total: sum(means, (m) => m.amount),
    yearLabel: year.label,
    number: (P.counters[establishmentId] = (P.counters[establishmentId] ?? 0) + 1),
    opened: false,
    cancellation: null,
    history: [],
  };
  P.payments.push(p);
  const parts = split(means, lines);
  means.forEach((m, k) => {
    const id = randomUUID();
    P.means.push({
      id,
      paymentId: p.id,
      ...m,
      status: isPaper(m) ? 'RECEIVED' : null,
      statusDate: null,
      rejectionReason: null,
      returnReason: null,
    });
    for (const part of parts[k])
      P.lines.push({ meansId: id, ...part, useId: null, released: null });
  });
  p.history.push({ type: 'RECORDED', at, by: person(by) });
  return p;
}

function changeStatus(m, to, by, { date, reason } = {}) {
  if (m.status === to || (to !== 'RECEIVED' && m.status !== 'RECEIVED'))
    return 'cheque.invalidStatus';
  // F-106 AC-27: not while it is at the bank.
  if (to === 'RETURNED' && m.depositedOn) return 'cheque.deposited';
  if (to === 'RECEIVED' && P.refunds.some((r) => !r.cancellation && r.parts[m.id]))
    return 'cheque.refunded';
  const p = paymentOf(m);
  m.status = to;
  m.statusDate = to === 'RECEIVED' ? null : (date ?? today());
  m.rejectionReason = to === 'REJECTED' ? (reason ?? null) : null;
  m.returnReason = to === 'RETURNED' ? (reason ?? null) : null;
  if (to === 'REJECTED' || to === 'RETURNED') release(m, 'status');
  if (to === 'RECEIVED') {
    const all = installments(p.establishmentId, p.familyId);
    for (const l of P.lines.filter((x) => x.meansId === m.id && x.released === 'status')) {
      const i = all.find((x) => x.id === l.installmentId);
      const part = Math.min(l.amount, i ? stateOf(i).left : 0);
      l.released = part > 0 ? null : 'undo';
      if (part > 0) l.amount = part;
    }
  }
  p.version++;
  log(
    p,
    by,
    {
      CLEARED: 'CHEQUE_CLEARED',
      REJECTED: 'CHEQUE_REJECTED',
      RETURNED: 'CHEQUE_RETURNED',
      RECEIVED: 'CHEQUE_PUT_BACK',
    }[to],
    {
      paymentMeansId: m.id,
      date: m.statusDate,
      rejectionReason: m.rejectionReason,
      reason: m.returnReason,
    },
  );
  return null;
}

/** F-106: a date on the cheque; `null` removes it. The caller changes the version. */
function deposit(m, by, date) {
  m.depositedOn = date;
  log(paymentOf(m), by, date ? 'CHEQUE_DEPOSITED' : 'CHEQUE_DEPOSIT_REMOVED', {
    paymentMeansId: m.id,
    date,
  });
}

function cancel(p, by, reason) {
  if (p.cancellation) return 'payment.cancelled';
  const means = P.means.filter((m) => m.paymentId === p.id);
  if (P.refunds.some((r) => !r.cancellation && means.some((m) => r.parts[m.id])))
    return 'payment.refunded';
  means.forEach((m) => release(m, 'cancel'));
  p.cancellation = {
    cancelledAt: new Date().toISOString(),
    cancelledBy: person(by),
    reason,
    samePerson: by === p.recordedBy,
  };
  p.version++;
  log(p, by, 'CANCELLED', { reason });
  return null;
}

/** AC-25: money already cashed before cheques not cleared. */
function spend(e, f, lines, by) {
  const means = familyMeans(e, f)
    .filter((m) => creditOf(m) > 0)
    .sort(
      (a, b) => Number(cashed(b)) - Number(cashed(a)) || (a.date ?? '').localeCompare(b.date ?? ''),
    );
  if (sum(lines, (l) => l.amount) > sum(means, creditOf)) return 'creditUse.exceedsCredit';
  const use = { id: randomUUID(), at: new Date().toISOString(), by };
  P.uses.push(use);
  const rest = lines.map((l) => ({ ...l }));
  for (const m of means) {
    let used = 0;
    for (const l of rest) {
      const part = Math.min(creditOf(m), l.amount);
      if (part <= 0) continue;
      P.lines.push({
        meansId: m.id,
        installmentId: l.installment.id,
        amount: part,
        useId: use.id,
        released: null,
      });
      l.amount -= part;
      used += part;
    }
    if (used > 0) {
      const p = paymentOf(m);
      p.version++;
      log(p, by, 'CREDIT_USED', { amount: money(used) });
    }
  }
  return null;
}

function undo(useId, by) {
  const lines = P.lines.filter((l) => l.useId === useId && !l.released);
  if (lines.length === 0) return 'creditUse.undone';
  lines.forEach((l) => (l.released = 'undo'));
  const p = paymentOf(P.means.find((m) => m.id === lines[0].meansId));
  p.version++;
  log(p, by, 'CREDIT_USE_UNDONE', { amount: money(sum(lines, (l) => l.amount)) });
  return null;
}

function refund(e, f, amount, by, { method = 'CASH', refundDate = today(), reason = '', key }) {
  const means = familyMeans(e, f).filter((m) => cashed(m) && creditOf(m) > 0);
  if (amount > sum(means, creditOf)) return 'refund.exceedsCredit';
  const parts = {};
  for (const m of means) {
    const part = Math.min(amount, creditOf(m));
    if (part > 0) parts[m.id] = part;
    amount -= part;
  }
  const r = {
    id: randomUUID(),
    version: 0,
    key,
    establishmentId: e,
    familyId: f,
    parts,
    method,
    refundDate,
    reason,
    recordedAt: new Date().toISOString(),
    recordedBy: by,
    cancellation: null,
  };
  P.refunds.push(r);
  for (const p of new Set(
    Object.keys(parts).map((id) => paymentOf(P.means.find((m) => m.id === id))),
  )) {
    p.version++;
    log(p, by, 'REFUNDED', {
      amount: money(sum(Object.values(parts), (n) => n)),
      date: refundDate,
      reason,
    });
  }
  return null;
}

function cancelRefund(r, by, reason) {
  if (r.cancellation) return 'refund.cancelled';
  r.cancellation = {
    cancelledAt: new Date().toISOString(),
    cancelledBy: person(by),
    reason,
    samePerson: by === r.recordedBy,
  };
  r.version++;
  for (const id of Object.keys(r.parts)) {
    const p = paymentOf(P.means.find((m) => m.id === id));
    p.version++;
    log(p, by, 'REFUND_CANCELLED', {
      amount: money(sum(Object.values(r.parts), (n) => n)),
      reason,
    });
  }
  return null;
}

/** Runs an action on a copy: what it would change. */
function simulate(e, f, action) {
  const before = { balance: balance(e, f), all: installments(e, f) };
  const old = new Map(before.all.map((i) => [i.id, stateOf(i)]));
  const real = P;
  P = structuredClone(real);
  try {
    const blockedBy = action();
    if (blockedBy) P = structuredClone(real);
    const moved = before.all.map((i) => ({ i, by: old.get(i.id).left - stateOf(i).left }));
    const view = (list) =>
      list.map(({ i, by }) => ({ installment: installmentView(i), amount: money(Math.abs(by)) }));
    const dueAgain = view(moved.filter((x) => x.by < 0));
    const balanceAfter = balance(e, f);
    P = real;
    return {
      balanceBefore: before.balance,
      balanceAfter,
      dueAgain,
      pays: view(moved.filter((x) => x.by > 0)),
      blockedBy,
    };
  } finally {
    P = real;
  }
}

// ------------------------------------------------------------------ requests

const meansOf = (body) =>
  body.means.map((m) => ({
    method: m.method,
    amount: millimes(m.amount),
    bank: m.bank ?? null,
    number: m.number ?? null,
    date: m.date ?? null,
    holderName: m.holderName ?? null,
  }));

/** Lines sent by the user, checked against what is left now; answers the refusal itself. */
function readSharing(res, e, f, sharing, total) {
  const all = installments(e, f);
  const lines = sharing.map((l) => ({
    installment: all.find((i) => i.id === l.installmentId),
    amount: millimes(l.amount),
    seen: l.left,
  }));
  const unknown = lines.findIndex((l) => !l.installment);
  if (unknown >= 0) {
    invalid(res, `sharing[${unknown}].installmentId`, 'payment.otherEstablishment');
    return null;
  }
  if (sum(lines, (l) => l.amount) > total) {
    invalid(res, 'sharing', 'payment.sharingMismatch');
    return null;
  }
  if (lines.some((l) => l.seen !== undefined && l.seen !== money(stateOf(l.installment).left))) {
    problem(res, 409, 'resource.conflict');
    return null;
  }
  const over = lines.findIndex((l) => l.amount > stateOf(l.installment).left);
  if (over >= 0) {
    problem(res, 409, 'payment.exceedsInstallment', {
      errors: [{ field: `sharing[${over}]`, code: 'payment.exceedsInstallment' }],
    });
    return null;
  }
  return lines;
}

const page = (items, url) => {
  const number = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 25);
  return {
    content: items.slice(number * size, (number + 1) * size),
    page: {
      number,
      size,
      totalElements: items.length,
      totalPages: Math.ceil(items.length / size),
    },
  };
};

const texts = (familyId) =>
  [...guardiansOf(familyId), ...childrenOf(familyId)].flatMap((x) => [
    `${x.firstNameFr} ${x.lastNameFr}`,
    `${x.lastNameFr} ${x.firstNameFr}`,
    `${x.firstNameAr} ${x.lastNameAr}`,
    `${x.lastNameAr} ${x.firstNameAr}`,
    x.matricule ?? '',
  ]);
const matches = (familyId, q, extra = []) =>
  !q || [...texts(familyId), ...extra].some((t) => t.toLowerCase().includes(q.toLowerCase()));
const numbers = (p) => {
  const n = String(p.number).padStart(5, '0');
  return [n, `${p.yearLabel} / ${n}`];
};

function possibleDuplicate(e, body, means, can) {
  const mine = P.payments.filter((p) => p.establishmentId === e && !p.cancellation);
  const same = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const cheque = P.means.find(
    (x) =>
      isPaper(x) &&
      x.number &&
      live(x) &&
      paymentOf(x).establishmentId === e &&
      means.some((m) => isPaper(m) && same(m.number, x.number) && same(m.bank, x.bank)),
  );
  const total = sum(means, (m) => m.amount);
  const p = cheque
    ? paymentOf(cheque)
    : mine.find(
        (x) =>
          x.familyId === body.familyId && x.total === total && x.paymentDate === body.paymentDate,
      );
  return (
    p && {
      reason: cheque ? 'SAME_CHEQUE' : 'SAME_AMOUNT_AND_DATE',
      paymentId: p.id,
      receipt: receiptRef(p),
      family: familyView(e, p.familyId, can),
      total: money(p.total),
      recordedAt: p.recordedAt,
      recordedBy: person(p.recordedBy),
    }
  );
}

/** Test seed: a payment of the past, or of somebody else, shared by the usual proposal. */
export function addPayment({ establishmentId, familyId, username, at, paymentDate, means, share }) {
  P = state.payments;
  const user = [...state.users.values()].find((u) => u.username === username);
  const list = meansOf({ means });
  const total = sum(list, (m) => m.amount);
  const when = at ?? new Date().toISOString();
  const p = record({
    establishmentId,
    familyId,
    by: user.id,
    at: when,
    paymentDate: paymentDate ?? dayOf(when),
    means: list,
    lines: propose(establishmentId, familyId, share === undefined ? total : millimes(share)),
  });
  return { id: p.id };
}

/** What the caller may do here. */
function rightsOf(auth, e) {
  const mine = auth.user.memberships.filter((x) => x.tenantId === auth.tenantId);
  const at = (id, roles) =>
    mine.some((x) => roles.includes(x.role) && (!x.establishmentId || x.establishmentId === id));
  const STAFF = ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'];
  return {
    read: (id) => at(id, STAFF),
    cheques: at(e, ['OWNER', 'DIRECTOR', 'ACCOUNTANT']),
    manage: at(e, ['OWNER', 'DIRECTOR']),
    owner: at(e, ['OWNER']),
    suspended: state.organizations.get(auth.tenantId)?.status === 'SUSPENDED',
  };
}

/** The store and its rules, for payment-tracking.mjs (F-106). */
export function paymentKit() {
  P = state.payments;
  return {
    P,
    balance,
    cancel,
    changeStatus,
    childrenOf,
    deposit,
    earliest,
    familyView,
    guardianViews,
    installments,
    installmentView,
    invalid,
    isPaper,
    matches,
    meansActions,
    page,
    paymentOf,
    paymentView,
    person,
    problem,
    readJson,
    receiptRef,
    record,
    rightsOf,
    send,
    stateOf,
    studentView,
    sum,
    today,
  };
}

export async function handlePayments(req, res, url, auth) {
  const [name, m] =
    ROUTES.map(([k, re]) => [k, re.exec(url.pathname)]).find(([, found]) => found) ?? [];
  if (!m) return false;
  P = state.payments;
  const e = m[1];
  const by = auth.user.id;
  if (state.setup.establishments.get(e)?.tenantId !== auth.tenantId)
    return problem(res, 404, 'establishment.notFound');
  const can = rightsOf(auth, e);
  if (!can.read(e)) return problem(res, 403, 'auth.forbidden');
  // Every POST, also a proposal, an effect and a receipt (TenantResolutionFilter).
  if (req.method !== 'GET' && can.suspended) return problem(res, 403, 'organization.suspended');
  const body = req.method === 'GET' ? {} : await readJson(req);
  const q = url.searchParams;
  const answer = (code, view, status = 200) =>
    code ? problem(res, 409, code) : send(res, status, view());

  switch (name) {
    case 'accounts': {
      const found = [...state.students.families.values()]
        .filter((f) => f.tenantId === auth.tenantId && isKnown(e, f.id))
        .filter((f) => matches(f.id, q.get('q')));
      return send(
        res,
        200,
        page(
          found.map((f) => {
            const b = balance(e, f.id);
            return {
              family: familyView(e, f.id, can),
              guardians: guardianViews(f.id),
              left: b.left,
              credit: b.credit,
              former: isFormer(e, f.id),
            };
          }),
          url,
        ),
      );
    }
    case 'account':
    case 'proposal':
    case 'spend':
    case 'refund': {
      const f = m[2];
      if (state.students.families.get(f)?.tenantId !== auth.tenantId || !isKnown(e, f))
        return problem(res, 404, 'family.notFound');
      if (name === 'account') return send(res, 200, accountView(e, f, can));
      if (name === 'proposal') {
        const means = meansOf(body);
        const total = sum(means, (x) => x.amount);
        const lines = body.sharing
          ? readSharing(res, e, f, body.sharing, total)
          : propose(e, f, total);
        if (!lines) return true;
        const shared = sum(lines, (l) => l.amount);
        const before = balance(e, f);
        const parts = split(means, lines);
        const paper = sum(parts.filter((_, k) => isPaper(means[k])).flat(), (l) => l.amount);
        return send(res, 200, {
          total: money(total),
          shared: money(shared),
          credit: money(total - shared),
          lines: lines.map((l) => ({
            installment: installmentView(l.installment),
            amount: money(l.amount),
          })),
          means: means.map((x, k) => ({
            lines: parts[k].map((l) => ({ ...l, amount: money(l.amount) })),
            credit: money(x.amount - sum(parts[k], (l) => l.amount)),
          })),
          balanceBefore: before,
          balanceAfter: {
            ...before,
            paid: money(millimes(before.paid) + shared - paper),
            covered: money(millimes(before.covered) + paper),
            left: money(millimes(before.left) - shared),
            credit: money(millimes(before.credit) + total - shared),
          },
        });
      }
      if (name === 'spend') {
        const hash = JSON.stringify([e, f, body.sharing]);
        const used = P.uses.find((u) => u.key === body.idempotencyKey);
        if (used)
          return used.hash === hash
            ? send(res, 201, accountView(e, f, can))
            : problem(res, 409, 'payment.keyReused');
        const credit = millimes(balance(e, f).credit);
        const lines = readSharing(res, e, f, body.sharing, Number.MAX_SAFE_INTEGER);
        if (!lines) return true;
        if (sum(lines, (l) => l.amount) > credit)
          return problem(res, 409, 'creditUse.exceedsCredit');
        const code = spend(e, f, lines, by);
        if (!code) Object.assign(P.uses.at(-1), { key: body.idempotencyKey, hash });
        return answer(code, () => accountView(e, f, can), 201);
      }
      if (!can.manage) return problem(res, 403, 'auth.forbidden');
      const hash = JSON.stringify([
        e,
        f,
        body.amount,
        body.method,
        body.refundDate,
        body.reason.trim(),
      ]);
      const known = P.refunds.find((r) => r.key === body.idempotencyKey);
      if (known)
        return known.hash === hash
          ? send(res, 201, refundView(known, can))
          : problem(res, 409, 'payment.keyReused');
      const code = refund(e, f, millimes(body.amount), by, { ...body, key: body.idempotencyKey });
      if (!code) P.refunds.at(-1).hash = hash;
      return answer(code, () => refundView(P.refunds.at(-1), can), 201);
    }
    case 'undo': {
      if (!can.manage) return problem(res, 403, 'auth.forbidden');
      const code = undo(m[2], by);
      if (code) return problem(res, 409, code);
      res.writeHead(204).end();
      return true;
    }
    case 'cancelRefund': {
      if (!can.manage) return problem(res, 403, 'auth.forbidden');
      const r = P.refunds.find((x) => x.id === m[2] && x.establishmentId === e);
      if (!r) return problem(res, 404, 'refund.notFound');
      if (body.version !== r.version) return problem(res, 409, 'resource.conflict');
      return answer(cancelRefund(r, by, body.reason), () => refundView(r, can));
    }
    case 'effect':
      return effect(res, e, body, by, can);
    case 'payments': {
      if (req.method === 'POST') return recordRequest(res, e, body, by, can);
      const all = P.payments.filter((p) => p.establishmentId === e);
      const found = all
        .filter(
          (p) =>
            matches(p.familyId, q.get('q'), numbers(p)) &&
            (!q.get('from') || p.paymentDate >= q.get('from')) &&
            (!q.get('to') || p.paymentDate <= q.get('to')) &&
            (!q.get('method') ||
              P.means.some((x) => x.paymentId === p.id && x.method === q.get('method'))) &&
            (!q.get('status') || statusOf(p) === q.get('status')) &&
            (!q.get('person') || p.recordedBy === q.get('person')) &&
            (!q.get('family') || p.familyId === q.get('family')),
        )
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
      return send(res, 200, {
        ...page(
          found.map((p) => ({
            id: p.id,
            paymentDate: p.paymentDate,
            recordedAt: p.recordedAt,
            receipt: receiptRef(p),
            family: familyView(e, p.familyId, can),
            methods: Object.entries(
              Object.groupBy(
                P.means.filter((x) => x.paymentId === p.id),
                (x) => x.method,
              ),
            ).map(([method, list]) => ({ method, count: list.length })),
            status: statusOf(p),
            recordedBy: person(p.recordedBy),
            total: money(p.total),
          })),
          url,
        ),
        people: [...new Set(all.map((p) => p.recordedBy))].map(person),
      });
    }
    case 'reversals': {
      const cancelled = P.payments
        .filter((p) => p.establishmentId === e && p.cancellation)
        .map((p) => ({
          type: 'CANCELLED_PAYMENT',
          paymentId: p.id,
          refundId: null,
          at: p.cancellation.cancelledAt,
          by: p.cancellation.cancelledBy,
          family: familyView(e, p.familyId, can),
          receipt: receiptRef(p),
          method: null,
          amount: money(p.total),
          reason: p.cancellation.reason,
          recordedBy: person(p.recordedBy),
          samePerson: p.cancellation.samePerson,
        }));
      const refunds = P.refunds
        .filter((r) => r.establishmentId === e)
        .map((r) => ({
          type: 'REFUND',
          paymentId: paymentOf(P.means.find((x) => r.parts[x.id])).id,
          refundId: r.id,
          at: r.recordedAt,
          by: person(r.recordedBy),
          family: familyView(e, r.familyId, can),
          receipt: null,
          method: r.method,
          amount: money(sum(Object.values(r.parts), (n) => n)),
          reason: r.reason,
          refundCancelled: !!r.cancellation,
        }));
      const all = [...cancelled, ...refunds];
      const found = all
        .filter(
          (r) =>
            matches(r.family.id, q.get('q')) &&
            (!q.get('from') || dayOf(r.at) >= q.get('from')) &&
            (!q.get('to') || dayOf(r.at) <= q.get('to')) &&
            (!q.get('person') || r.by.userId === q.get('person')) &&
            (!q.get('family') || r.family.id === q.get('family')),
        )
        .sort((a, b) => b.at.localeCompare(a.at));
      return send(res, 200, {
        ...page(found, url),
        people: [...new Set(all.map((r) => r.by.userId))].map(person),
      });
    }
    case 'desk':
      return send(res, 200, deskView(e, q.get('day') ?? today(), by, can, can.cheques));
    default: {
      const p = P.payments.find((x) => x.id === m[2] && x.establishmentId === e);
      if (!p) return problem(res, 404, 'payment.notFound');
      if (name === 'payment') return send(res, 200, paymentView(p, can));
      if (name === 'print') {
        if (body.language === 'ar' && !state.setup.establishments.get(e).nameAr)
          return problem(res, 409, 'receipt.arabicNameMissing');
        const copy = p.opened ? 'DUPLICATE' : 'ORIGINAL';
        p.opened = true;
        P.prints.push({ paymentId: p.id, language: body.language, copy });
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="recu-${p.number}.pdf"`,
          'X-Receipt-Copy': copy,
          'Cache-Control': 'no-store',
        });
        res.end(
          receiptPdf([
            `RECU DE PAIEMENT ${numbers(p)[1]}`,
            copy === 'DUPLICATE' ? 'DUPLICATA' : 'ORIGINAL',
            `Total ${money(p.total)} DT`,
          ]),
        );
        return true;
      }
      if (name === 'cancel') {
        if (!can.manage) return problem(res, 403, 'auth.forbidden');
        if (body.version !== p.version) return problem(res, 409, 'resource.conflict');
        return answer(cancel(p, by, body.reason), () => paymentView(p, can));
      }
      const means = P.means.find((x) => x.id === m[3] && x.paymentId === p.id);
      if (!means) return problem(res, 404, 'paymentMeans.notFound');
      const lead = m[4] === 'return' || m[4] === 'put-back';
      if (lead ? !can.manage : !can.cheques) return problem(res, 403, 'auth.forbidden');
      if (body.version !== p.version) return problem(res, 409, 'resource.conflict');
      if (
        body.date &&
        (body.date > today() ||
          body.date < p.paymentDate ||
          (means.depositedOn && body.date < means.depositedOn))
      )
        return invalid(res, 'date', 'validation.invalid');
      const to = {
        clear: 'CLEARED',
        reject: 'REJECTED',
        return: 'RETURNED',
        'put-back': 'RECEIVED',
      }[m[4]];
      return answer(changeStatus(means, to, by, body), () => paymentView(p, can));
    }
  }
}

/** The Historique of the family (AC-59). */
const audit = (e, familyId, userId, action) =>
  state.students.events.push({
    tenantId: state.setup.establishments.get(e).tenantId,
    targetType: 'PAYMENT',
    targetId: null,
    contextId: familyId,
    action,
    outcome: 'ok',
    actorId: userId,
    occurredAt: new Date().toISOString(),
  });

function recordRequest(res, e, body, by, can) {
  const f = body.familyId;
  if (!isKnown(e, f)) return problem(res, 404, 'family.notFound');
  P.keys.push(body.idempotencyKey);
  const { confirmPossibleDuplicate, ...content } = body;
  const hash = JSON.stringify(content);
  const known = P.payments.find((p) => p.key === body.idempotencyKey);
  if (known) {
    return known.hash === hash
      ? send(res, 201, paymentView(known, can))
      : problem(res, 409, 'payment.keyReused');
  }
  if (body.paymentDate > today() || body.paymentDate < earliest(e, can))
    return invalid(res, 'paymentDate', 'payment.dateNotAllowed');
  const means = meansOf(body);
  const missing = means.findIndex((x) => x.method === 'CHEQUE' && !x.bank);
  if (missing >= 0) return invalid(res, `means[${missing}].bank`, 'validation.required');
  const lines = readSharing(
    res,
    e,
    f,
    body.sharing,
    sum(means, (x) => x.amount),
  );
  if (!lines) return true;
  const duplicate = !confirmPossibleDuplicate && possibleDuplicate(e, body, means, can);
  if (duplicate) return problem(res, 409, 'payment.possibleDuplicate', { duplicate });
  const p = record({
    establishmentId: e,
    familyId: f,
    by,
    at: new Date().toISOString(),
    paymentDate: body.paymentDate,
    means,
    lines,
    payerGuardianId: body.payerGuardianId,
  });
  Object.assign(p, { key: body.idempotencyKey, hash });
  audit(e, f, by, 'payment.recorded');
  return send(res, 201, paymentView(p, can));
}

function effect(res, e, body, by, can) {
  const lead = !['CLEAR_MEANS', 'REJECT_MEANS', 'USE_CREDIT'].includes(body.action);
  const allowed = body.action === 'USE_CREDIT' ? true : lead ? can.manage : can.cheques;
  if (!allowed) return problem(res, 403, 'auth.forbidden');
  const run = (f, action, extra = {}) => send(res, 200, { ...simulate(e, f, action), ...extra });
  const blocking = (ids) => ({
    blockingRefunds: P.refunds
      .filter((r) => !r.cancellation && ids.some((id) => r.parts[id]))
      .map((r) => refundView(r, can)),
  });
  switch (body.action) {
    case 'RELEASE_REVIEW':
      return send(res, 200, releaseEffect(body.feeReviewId));
    case 'CLEAR_MEANS':
    case 'REJECT_MEANS':
    case 'RETURN_MEANS':
    case 'PUT_BACK_MEANS': {
      const id = body.paymentMeansId;
      const to = {
        CLEAR_MEANS: 'CLEARED',
        REJECT_MEANS: 'REJECTED',
        RETURN_MEANS: 'RETURNED',
        PUT_BACK_MEANS: 'RECEIVED',
      }[body.action];
      return run(
        paymentOf(P.means.find((x) => x.id === id)).familyId,
        () =>
          changeStatus(
            P.means.find((x) => x.id === id),
            to,
            by,
          ),
        blocking([id]),
      );
    }
    case 'CANCEL_PAYMENT': {
      const find = () => P.payments.find((p) => p.id === body.paymentId);
      return run(
        find().familyId,
        () => cancel(find(), by, ''),
        blocking(P.means.filter((x) => x.paymentId === body.paymentId).map((x) => x.id)),
      );
    }
    case 'USE_CREDIT': {
      const blocked = (code) => run(body.familyId, () => code);
      if (!body.sharing && millimes(body.amount) > millimes(balance(e, body.familyId).credit))
        return blocked('creditUse.exceedsCredit');
      if (body.sharing) {
        const all = new Map(installments(e, body.familyId).map((i) => [i.id, stateOf(i).left]));
        if (body.sharing.some((l) => millimes(l.amount) > (all.get(l.installmentId) ?? Infinity)))
          return blocked('payment.exceedsInstallment');
        if (
          sum(body.sharing, (l) => millimes(l.amount)) > millimes(balance(e, body.familyId).credit)
        )
          return blocked('creditUse.exceedsCredit');
      }
      const lines = body.sharing
        ? readSharing(res, e, body.familyId, body.sharing, Number.MAX_SAFE_INTEGER)
        : propose(e, body.familyId, millimes(body.amount));
      if (!lines) return true;
      const before = lines.map((l) => ({
        installment: installmentView(l.installment),
        amount: money(l.amount),
      }));
      return run(body.familyId, () => spend(e, body.familyId, lines, by), { pays: before });
    }
    case 'UNDO_CREDIT_USE': {
      const line = P.lines.find((l) => l.useId === body.creditUseId);
      return run(paymentOf(P.means.find((x) => x.id === line.meansId)).familyId, () =>
        undo(body.creditUseId, by),
      );
    }
    case 'REFUND':
      return run(body.familyId, () => refund(e, body.familyId, millimes(body.amount), by, {}));
    case 'CANCEL_REFUND': {
      const find = () => P.refunds.find((r) => r.id === body.refundId);
      return run(find().familyId, () => cancelRefund(find(), by, ''));
    }
    default:
      return invalid(res, 'action', 'validation.invalid');
  }
}

function deskView(e, day, by, can, seesAll) {
  const own = !seesAll;
  const mine = P.payments.filter((p) => p.establishmentId === e && (!own || p.recordedBy === by));
  const recorded = mine.filter((p) => dayOf(p.recordedAt) === day);
  const cancelled = mine.filter((p) => p.cancellation && dayOf(p.cancellation.cancelledAt) === day);
  const refunds = own ? [] : P.refunds.filter((r) => r.establishmentId === e);
  const made = refunds.filter((r) => dayOf(r.recordedAt) === day);
  const back = refunds.filter((r) => r.cancellation && dayOf(r.cancellation.cancelledAt) === day);
  const by_ = (list, method) =>
    sum(
      P.means.filter((x) => x.method === method && list.some((p) => p.id === x.paymentId)),
      (x) => x.amount,
    );
  const amounts = (list) =>
    ['CASH', 'CHEQUE', 'BILL_OF_EXCHANGE', 'TRANSFER']
      .map((method) => ({ method, value: by_(list, method) }))
      .filter((x) => x.value > 0)
      .map(({ method, value }) => ({ method, amount: money(value) }));
  const cash = (list) =>
    sum(
      list.filter((r) => r.method === 'CASH'),
      (r) => sum(Object.values(r.parts), (n) => n),
    );
  const refunded = cash(made) - cash(back);
  const total = (r) => sum(Object.values(r.parts), (n) => n);
  const firstPayment = (r) => paymentOf(P.means.find((x) => r.parts[x.id])).id;
  return {
    day,
    ownOnly: own,
    cash: {
      received: money(by_(recorded, 'CASH')),
      refunded: own ? null : money(refunded),
      cancelled: money(by_(cancelled, 'CASH')),
      net: money(by_(recorded, 'CASH') - refunded - by_(cancelled, 'CASH')),
    },
    people: [...new Set(recorded.map((p) => p.recordedBy))].map((id) => {
      const list = recorded.filter((p) => p.recordedBy === id);
      return {
        person: person(id),
        amounts: amounts(list),
        total: money(sum(list, (p) => p.total)),
      };
    }),
    totals: amounts(recorded),
    total: money(sum(recorded, (p) => p.total)),
    payments: recorded.map((p) => ({
      id: p.id,
      recordedAt: p.recordedAt,
      paymentDate: p.paymentDate,
      receipt: receiptRef(p),
      family: familyView(e, p.familyId, can),
      recordedBy: person(p.recordedBy),
      total: money(p.total),
      cancelledAt: p.cancellation?.cancelledAt ?? null,
    })),
    movements: [
      ...cancelled.map((p) => ({
        type: 'PAYMENT_CANCELLED',
        at: p.cancellation.cancelledAt,
        by: p.cancellation.cancelledBy,
        paymentId: p.id,
        family: familyView(e, p.familyId, can),
        paymentRecordedAt: p.recordedAt,
        method: null,
        amount: money(-p.total),
      })),
      ...made.map((r) => ({
        type: 'REFUND',
        at: r.recordedAt,
        by: person(r.recordedBy),
        paymentId: firstPayment(r),
        family: familyView(e, r.familyId, can),
        paymentRecordedAt: null,
        method: r.method,
        amount: money(-total(r)),
      })),
      ...back.map((r) => ({
        type: 'REFUND_CANCELLED',
        at: r.cancellation.cancelledAt,
        by: r.cancellation.cancelledBy,
        paymentId: firstPayment(r),
        family: familyView(e, r.familyId, can),
        paymentRecordedAt: null,
        method: r.method,
        amount: money(total(r)),
      })),
    ],
  };
}
