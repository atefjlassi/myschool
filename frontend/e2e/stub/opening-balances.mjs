// F-110 endpoints of the stub (docs/api/openapi.yaml, tags `opening-balances` and `opening-balance-files`).
// The balances are kept and shown on the page of the student; the payments of the stub do not know them: the
// sums are tested in the backend. An Excel file is not parsed: any `.xlsx` gives the same lines, or a refusal
// chosen by its name (`autre-mois.xlsx`, `autre.xlsx`). State: `state.openings`.
import { state } from './data.mjs';
import { millimes, money } from './fee-plans.mjs';
import { installmentsOf } from './student-fees.mjs';

const PATH =
  /^\/api\/v1\/establishments\/([^/]+)\/opening-balance(s|-effects|-changes|-files|-file-previews)$/;

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': status < 400 ? 'application/json' : 'application/problem+json',
  });
  res.end(JSON.stringify(body));
  return true;
}
const problem = (res, status, code, errors) =>
  send(res, status, {
    type: 'about:blank',
    title: 'Error',
    status,
    code,
    ...(errors && { errors }),
  });

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/** The active plan that charges first, as in the backend. */
const startOf = (establishmentId) =>
  [...state.feePlans.values()]
    .filter((p) => p.establishmentId === establishmentId && p.status === 'ACTIVE')
    .sort((a, b) => a.billingStartMonth.localeCompare(b.billingStartMonth))[0];

const keyOf = (establishmentId, studentId) => `${establishmentId}/${studentId}`;
const view = (o) =>
  o?.kind ? { kind: o.kind, amount: o.amount, recordedAt: o.at, recordedBy: o.by } : null;

/** `openingBalance` of the fees of a student. */
export function openingOf(establishmentId, studentId) {
  const o = view(state.openings.get(keyOf(establishmentId, studentId)));
  if (!o) return null;
  const owed = o.kind === 'OWED';
  const start = startOf(establishmentId)?.billingStartMonth;
  return {
    ...o,
    left: owed ? o.amount : '0.000',
    dueDate: owed && start ? dayBefore(`${start}-01`) : null,
    label: owed ? 'LATE' : null,
  };
}

const dayBefore = (date) => {
  const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const day = new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
  return day < today ? day : today;
};

function effect(enrollment, { studentId, kind, amount }) {
  let rest = kind === 'PAID_AHEAD' ? millimes(amount) : 0;
  const months = [];
  for (const row of enrollment ? installmentsOf(enrollment) : []) {
    const month = row.periodKey ?? row.key ?? row.startDate.slice(0, 7);
    if (rest <= 0 || !/^\d{4}-\d{2}$/.test(month)) continue;
    const paid = Math.min(rest, row.amount);
    months.push({ month, amount: money(paid), settled: paid === row.amount });
    rest -= paid;
  }
  return { studentId, late: kind === 'OWED' ? amount : '0.000', months, credit: money(rest) };
}

const refOf = (e) => {
  const s = state.students.students.get(e.studentId);
  return {
    id: s.id,
    matricule: s.matricule,
    lastNameFr: s.lastNameFr,
    firstNameFr: s.firstNameFr,
    lastNameAr: s.lastNameAr,
    firstNameAr: s.firstNameAr,
    className: state.setup.classes.get(e.placements[0].classId)?.name ?? null,
  };
};

export async function handleOpeningBalances(req, res, url, auth) {
  const match = PATH.exec(url.pathname);
  if (!match) return false;
  const [, establishmentId, part] = match;
  const manages = auth.user.memberships.some(
    (m) =>
      m.tenantId === auth.tenantId &&
      ['OWNER', 'DIRECTOR'].includes(m.role) &&
      (!m.establishmentId || m.establishmentId === establishmentId),
  );
  if (!manages) return problem(res, 403, 'auth.forbidden');
  const plan = startOf(establishmentId);
  const enrolled = plan
    ? [...state.enrollments.values()].filter(
        (e) => e.academicYearId === plan.academicYearId && !e.endedOn,
      )
    : [];
  const of = (e) => state.openings.get(keyOf(establishmentId, e.studentId));
  const classId = url.searchParams.get('schoolClassId');
  const chosen = enrolled.filter((e) =>
    url.searchParams.get('withoutClass') === 'true'
      ? !e.placements[0].classId
      : e.placements[0].classId === classId,
  );

  if (part === 's' && req.method === 'GET') {
    if (!plan) return send(res, 200, { planActive: false, classes: [], students: [] });
    const count = (items) => ({
      students: items.length,
      balances: items.filter((e) => of(e)?.kind).length,
    });
    const none = enrolled.filter((e) => !e.placements[0].classId);
    return send(res, 200, {
      planActive: true,
      academicYearId: plan.academicYearId,
      firstMonth: plan.billingStartMonth,
      classes: [
        ...[...state.setup.classes.values()]
          .filter((c) => c.academicYearId === plan.academicYearId)
          .map((c) => ({
            schoolClassId: c.id,
            name: c.name,
            ...count(enrolled.filter((e) => e.placements[0].classId === c.id)),
          })),
        ...(none.length ? [{ schoolClassId: null, name: null, ...count(none) }] : []),
      ],
      students: chosen
        .map((e) => ({
          student: refOf(e),
          version: of(e)?.version ?? null,
          balance: view(of(e)),
          effect: of(e)?.kind ? effect(e, { studentId: e.studentId, ...of(e) }) : null,
        }))
        .sort((a, b) =>
          (a.student.lastNameFr ?? '').localeCompare(b.student.lastNameFr ?? '', 'fr'),
        ),
    });
  }
  if (part === '-changes') {
    const ids = new Set(chosen.map((e) => e.studentId));
    const content = state.openingChanges
      .filter((c) => c.establishmentId === establishmentId && ids.has(c.student.id))
      .map((c) => ({ ...c, establishmentId: undefined }))
      .reverse();
    return send(res, 200, {
      content,
      page: { number: 0, size: 100, totalElements: content.length, totalPages: 1 },
    });
  }
  if (!plan) return problem(res, 409, 'feePlan.notActive');

  if (part === '-files') {
    await readBody(req);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    res.end(Buffer.from('PK'));
    return true;
  }
  if (part === '-file-previews') {
    const fileName = /filename="([^"]+)"/.exec(await readBody(req))?.[1] ?? 'soldes.xlsx';
    const refused = {
      'autre-mois.xlsx': 'openingBalance.otherStart',
      'autre.xlsx': 'openingBalance.notTheFile',
    }[fileName];
    if (refused) return problem(res, 400, 'request.invalid', [{ field: 'file', code: refused }]);
    // Two months of 280: paid in part, not readable, empty, paid ahead; then a wrong matricule.
    const line = (e, i, over) => ({
      line: i + 3,
      matricule: e ? refOf(e).matricule : '99999',
      name: e ? `${refOf(e).lastNameFr} ${refOf(e).firstNameFr}` : 'Hamdi Farah',
      student: e ? refOf(e) : null,
      problems: e ? [] : ['UNKNOWN_STUDENT'],
      empty: false,
      monthly: '280.000',
      months: ['2026-11', '2026-12'].map((month) => ({ month, counts: true, received: '280.000' })),
      otherOwed: null,
      paidAhead: null,
      unreadable: [],
      kind: null,
      amount: null,
      version: e ? (of(e)?.version ?? null) : null,
      current: e ? view(of(e)) : null,
      ...over,
    });
    const month = (received, extra = {}) => [
      { month: '2026-11', counts: true, received: '280.000' },
      { month: '2026-12', counts: true, received, ...extra },
    ];
    const [a, b, c, d] = enrolled;
    return send(res, 200, {
      fileName,
      firstMonth: plan.billingStartMonth,
      rows: [
        line(a, 0, { months: month(null), kind: 'OWED', amount: '280.000' }),
        line(b, 1, { months: month(null, { unreadable: '28O' }), problems: ['AMOUNT'] }),
        line(c, 2, {
          empty: true,
          months: month(null).map((m) => ({ ...m, received: null })),
        }),
        line(d, 3, { paidAhead: '560.000', kind: 'PAID_AHEAD', amount: '560.000' }),
        line(null, 4, {}),
      ],
    });
  }

  const { rows, source } = JSON.parse(await readBody(req));
  const byId = new Map(enrolled.map((e) => [e.studentId, e]));
  if (rows.some((r) => !byId.has(r.studentId))) return problem(res, 404, 'student.notFound');
  if (part === '-effects') {
    return send(
      res,
      200,
      rows.map((r) => effect(byId.get(r.studentId), r)),
    );
  }
  const now = (r) => state.openings.get(keyOf(establishmentId, r.studentId));
  const changed = rows.filter(
    (r) => (now(r)?.kind ?? null) !== r.kind || (now(r)?.amount ?? null) !== r.amount,
  );
  const stale = rows.flatMap((r, i) =>
    changed.includes(r) && (now(r)?.version ?? null) !== r.version
      ? [{ field: `rows[${i}]`, code: 'resource.conflict' }]
      : [],
  );
  if (stale.length) return problem(res, 409, 'resource.conflict', stale);
  const at = new Date().toISOString();
  const by = { userId: auth.user.id, displayName: auth.user.name ?? null };
  for (const r of changed) {
    const before = now(r);
    state.openingChanges.push({
      establishmentId,
      student: refOf(byId.get(r.studentId)),
      at,
      by,
      source,
      kindBefore: before?.kind ?? null,
      amountBefore: before?.amount ?? null,
      kindAfter: r.kind,
      amountAfter: r.amount,
    });
    state.openings.set(keyOf(establishmentId, r.studentId), {
      version: before ? before.version + 1 : 0,
      kind: r.kind,
      amount: r.amount,
      at,
      by,
    });
  }
  const count = (kind) => changed.filter((r) => r.kind === kind).length;
  return send(res, 200, {
    owed: count('OWED'),
    paidAhead: count('PAID_AHEAD'),
    removed: count(null),
    unchanged: rows.length - changed.length,
  });
}
