// F-106 endpoints of the stub (docs/api/openapi.yaml, tags `payment-grid`, `late-families` and `cheques`), on the
// store and the rules of payments.mjs. The backend tests check the real rules.
import { state } from './data.mjs';
import { millimes, money } from './fee-plans.mjs';
import { paymentKit } from './payments.mjs';

const EST = '/api/v1/establishments/([^/]+)';
const GRID = `${EST}/academic-years/([^/]+)/payment-grid`;
const BOX = `${GRID}/students/([^/]+)/months/([^/]+)`;
const ROUTES = [
  ['grid', new RegExp(`^${GRID}$`)],
  ['gridTotals', new RegExp(`^${GRID}/totals$`)],
  ['box', new RegExp(`^${BOX}$`)],
  ['pay', new RegExp(`^${BOX}/payments$`)],
  ['undoClick', new RegExp(`^${EST}/payments/([^/]+)/undo$`)],
  ['late', new RegExp(`^${EST}/late-families$`)],
  ['cheques', new RegExp(`^${EST}/cheques$`)],
  ['deposit', new RegExp(`^${EST}/cheque-deposits$`)],
  ['undoDeposit', new RegExp(`^${EST}/cheque-deposits/undo$`)],
  ['clear', new RegExp(`^${EST}/cheque-clearings$`)],
  ['overview', new RegExp(`^${EST}/money-overview$`)],
  ['totals', new RegExp(`^${EST}/money-totals$`)],
];
const GROUPS = ['TO_DEPOSIT', 'UPCOMING', 'DEPOSITED', 'REJECTED'];
const UNDO_MS = 10 * 60_000;

const monthOf = (i) => (/^\d{4}-\d{2}$/.test(i.key) ? i.key : i.dueDate.slice(0, 7));
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const nextMonth = (m) => {
  const [y, n] = m.split('-').map(Number);
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`;
};

export async function handleTracking(req, res, url, auth) {
  const [name, m] =
    ROUTES.map(([k, re]) => [k, re.exec(url.pathname)]).find(([, found]) => found) ?? [];
  if (!m) return false;
  const k = paymentKit();
  const { problem, send, sum, stateOf, P } = k;
  const e = m[1];
  const by = auth.user.id;
  if (state.setup.establishments.get(e)?.tenantId !== auth.tenantId)
    return problem(res, 404, 'establishment.notFound');
  const can = k.rightsOf(auth, e);
  if (!can.read(e)) return problem(res, 403, 'auth.forbidden');
  if (req.method !== 'GET' && can.suspended) return problem(res, 403, 'organization.suspended');
  const body = req.method === 'GET' ? {} : await k.readJson(req);
  const q = url.searchParams;
  const today = k.today();

  // ---------------------------------------------------------------- who owes what

  const families = [...state.students.families.values()].filter(
    (f) => f.tenantId === auth.tenantId,
  );
  const yearNow = [...state.setup.years.values()]
    .filter((y) => y.establishmentId === e)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .findLast((y) => y.startDate <= today);
  const enrollmentOf = (studentId, yearId) =>
    [...state.enrollments.values()].find(
      (x) => x.studentId === studentId && x.establishmentId === e && x.academicYearId === yearId,
    );
  const placeOf = (studentId, yearId) => {
    const p = enrollmentOf(studentId, yearId)?.placements[0];
    return {
      levelId: p?.levelId ?? null,
      classId: p?.classId ?? null,
      className: state.setup.classes.get(p?.classId)?.name ?? null,
      levelShortCode: state.setup.offeredLevels.get(p?.levelId)?.shortCode ?? null,
    };
  };
  const isLate = (i) => i.dueDate < today && stateOf(i).left > 0;
  /** Installments a cheque paid until it was rejected. */
  const rejected = new Set(
    P.lines
      .filter((l) => l.released === 'status')
      .filter((l) => {
        const means = P.means.find((x) => x.id === l.meansId);
        return means.status === 'REJECTED' && !k.paymentOf(means).cancellation;
      })
      .map((l) => l.installmentId),
  );
  const isFormer = (s, yearId) =>
    s.status === 'ARCHIVED' || s.establishmentId !== e || !!enrollmentOf(s.id, yearId)?.endedOn;

  const owing = () =>
    families.flatMap((f) => {
      const open = k.installments(e, f.id).filter((i) => stateOf(i).left > 0);
      const late = open.filter(isLate);
      if (late.length === 0) return [];
      const left = (items) => sum(items, (i) => stateOf(i).left);
      const since = late.map((i) => i.dueDate).sort()[0];
      const family = k.familyView(e, f.id, can);
      const guardian = k.guardianViews(f.id)[0];
      const phone = [...state.students.guardians.values()].find((g) => g.id === guardian.id).phone;
      const students = k
        .childrenOf(f.id)
        .filter((s) => family.students.some((x) => x.id === s.id))
        .map((s) => {
          const place = placeOf(s.id, yearNow?.id);
          return {
            place,
            view: {
              student: k.studentView(s, can),
              className: place.className,
              levelShortCode: place.levelShortCode,
              late: money(left(late.filter((i) => i.student.id === s.id))),
              former: isFormer(s, yearNow?.id),
            },
          };
        });
      return [
        {
          id: f.id,
          amount: left(late),
          students,
          view: {
            family,
            guardians: k.guardianViews(f.id),
            contact: family.visible ? { guardian, phone: phone ?? null } : null,
            students: students.map((s) => s.view),
            late: money(left(late)),
            lateSince: since,
            lateDays: days(since, today),
            lateOfEarlierYears: money(
              left(late.filter((i) => i.year.startDate < yearNow.startDate)),
            ),
            toCome: money(left(open.filter((i) => !isLate(i)))),
            credit: k.balance(e, f.id).credit,
            rejectedCheque: late.some((i) => rejected.has(i.id)),
          },
        },
      ];
    });
  const isOwing = (s) => millimes(s.view.late) > 0;
  const filtered = (all) => {
    const range = q.get('lateDays');
    return all.filter(
      (f) =>
        k.matches(f.id, q.get('q')) &&
        (!q.get('offeredLevelId') ||
          f.students.some((s) => isOwing(s) && s.place.levelId === q.get('offeredLevelId'))) &&
        (!q.get('schoolClassId') ||
          f.students.some((s) => isOwing(s) && s.place.classId === q.get('schoolClassId'))) &&
        (!range ||
          (range === 'UP_TO_30'
            ? f.view.lateDays <= 30
            : range === 'OVER_60'
              ? f.view.lateDays > 60
              : f.view.lateDays > 30 && f.view.lateDays <= 60)) &&
        (q.get('rejectedCheque') !== 'true' || f.view.rejectedCheque) &&
        (q.get('former') !== 'true' || f.students.some((s) => isOwing(s) && s.view.former)),
    );
  };

  // ---------------------------------------------------------------- cheques

  const groupOf = (x) =>
    x.status === 'REJECTED'
      ? 'REJECTED'
      : x.status !== 'RECEIVED'
        ? null
        : x.depositedOn
          ? 'DEPOSITED'
          : x.date <= today
            ? 'TO_DEPOSIT'
            : 'UPCOMING';
  const papers = P.means.filter(
    (x) => k.isPaper(x) && k.paymentOf(x).establishmentId === e && !k.paymentOf(x).cancellation,
  );
  const inGroup = (g, list = papers) => list.filter((x) => groupOf(x) === g);
  const counts = (list = papers) =>
    GROUPS.map((group) => ({ group, count: inGroup(group, list).length }));

  // ---------------------------------------------------------------- the table

  const gridRow = (s, yearId) => {
    const all = k.installments(e, s.familyId).filter((i) => i.student.id === s.id);
    const year = state.setup.years.get(yearId);
    const months = Map.groupBy(
      all.filter((i) => i.year.id === yearId),
      monthOf,
    );
    const before = all.filter((i) => i.year.startDate < year.startDate && isLate(i));
    const cells = [
      ...(before.length ? [cellView('before', before)] : []),
      ...[...months].sort(([a], [b]) => a.localeCompare(b)).map(([mm, list]) => cellView(mm, list)),
    ];
    return {
      student: k.studentView(s, can),
      familyId: s.familyId,
      schoolClassId: placeOf(s.id, yearId).classId,
      former: isFormer(s, yearId),
      rejectedCheque: all.some((i) => isLate(i) && rejected.has(i.id)),
      late: money(
        sum(
          all.filter((i) => isLate(i) && i.year.startDate <= year.startDate),
          (i) => stateOf(i).left,
        ),
      ),
      credit: k.balance(e, s.familyId).credit,
      cells,
    };
  };
  function cellView(month, items) {
    const states = items.map(stateOf);
    const total = sum(items, (i) => i.amount);
    const [paid, covered, left] = ['paid', 'covered', 'left'].map((f) => sum(states, (s) => s[f]));
    const kinds = new Set(states.flatMap((s) => s.by));
    let label = null;
    if (total > 0) {
      if (left <= 0)
        label =
          covered === 0
            ? 'PAID'
            : kinds.size === 2
              ? 'COVERED_BY_BOTH'
              : kinds.has('CHEQUE')
                ? 'COVERED_BY_CHEQUE'
                : 'COVERED_BY_BILL';
      else if (items.some(isLate)) label = 'LATE';
      else label = paid + covered > 0 ? 'PARTIAL' : 'UPCOMING';
    }
    return {
      month,
      label,
      total: money(total),
      paid: money(paid),
      covered: money(covered),
      left: money(left),
    };
  }
  const gridStudents = (yearId) =>
    [...state.enrollments.values()]
      .filter((x) => x.establishmentId === e && x.academicYearId === yearId)
      .filter(
        (x) =>
          (!q.get('offeredLevelId') || x.placements[0].levelId === q.get('offeredLevelId')) &&
          (!q.get('schoolClassId') || x.placements[0].classId === q.get('schoolClassId')),
      )
      .map((x) => state.students.students.get(x.studentId))
      .sort((a, b) =>
        `${a.lastNameFr ?? a.lastNameAr} ${a.firstNameFr ?? ''}`.localeCompare(
          `${b.lastNameFr ?? b.lastNameAr} ${b.firstNameFr ?? ''}`,
          'fr',
        ),
      )
      .map((s) => gridRow(s, yearId))
      .filter(
        (r) => !r.former || r.cells.some((c) => c.month !== 'before' && millimes(c.left) > 0),
      );

  const undoUntil = (p) => new Date(new Date(p.recordedAt).getTime() + UNDO_MS).toISOString();
  const canUndo = (p) =>
    p.oneClick &&
    p.recordedBy === by &&
    !p.cancellation &&
    !p.opened &&
    undoUntil(p) > new Date().toISOString();

  switch (name) {
    case 'grid':
    case 'gridTotals': {
      const year = state.setup.years.get(m[2]);
      if (year?.establishmentId !== e) return problem(res, 404, 'academicYear.notFound');
      if (name === 'gridTotals' && !can.owner) return problem(res, 403, 'auth.forbidden');
      if (!q.get('offeredLevelId') && !q.get('schoolClassId'))
        return k.invalid(res, 'offeredLevelId', 'validation.required');
      const students = gridStudents(year.id);
      const cells = students.flatMap((s) => s.cells);
      if (name === 'gridTotals') {
        const late = sum(students, (s) => millimes(s.late));
        return send(res, 200, {
          late: money(late),
          lateStudents: students.filter((s) => millimes(s.late) > 0).length,
          toCome: money(sum(cells, (c) => millimes(c.left)) - late),
          covered: money(sum(cells, (c) => millimes(c.covered))),
        });
      }
      const used = [...new Set(cells.map((c) => c.month))].filter((x) => x !== 'before').sort();
      const months = [];
      for (let x = used[0]; x && x <= used.at(-1); x = nextMonth(x)) months.push(x);
      const classes = [...state.setup.classes.values()]
        .filter((c) => students.some((s) => s.schoolClassId === c.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      const rank = (s) => {
        const at = classes.findIndex((c) => c.id === s.schoolClassId);
        return at < 0 ? classes.length : at;
      };
      return send(res, 200, {
        academicYearId: year.id,
        academicYearLabel: year.label,
        closed: year.endDate < today,
        months,
        currentMonth: today.slice(0, 7),
        earliestPaymentDate: k.earliest(e, can),
        classes: classes.map((c) => ({
          id: c.id,
          name: c.name,
          levelShortCode: state.setup.offeredLevels.get(c.offeredLevelId).shortCode,
        })),
        students: students.sort((a, b) => rank(a) - rank(b)),
      });
    }
    case 'box':
    case 'pay': {
      const [, , yearId, studentId, month] = m;
      const year = state.setup.years.get(yearId);
      if (year?.establishmentId !== e) return problem(res, 404, 'academicYear.notFound');
      const s = state.students.students.get(studentId);
      if (!s || !enrollmentOf(studentId, yearId)) return problem(res, 404, 'student.notFound');
      const items = k
        .installments(e, s.familyId)
        .filter((i) => i.student.id === s.id)
        .filter((i) =>
          month === 'before'
            ? i.year.startDate < year.startDate && isLate(i)
            : i.year.id === yearId && monthOf(i) === month,
        );
      if (name === 'box') {
        const ids = new Set(items.map((i) => i.id));
        const on = (p) =>
          k.paymentView(p, can).means.flatMap((view) => {
            const lines = [...view.lines, ...view.creditUses.flatMap((u) => u.lines)];
            const here = lines.filter((l) => ids.has(l.installmentId));
            if (here.length === 0) return [];
            const alone = P.means.filter((x) => x.paymentId === p.id).length === 1;
            return [
              {
                paymentId: p.id,
                paymentVersion: p.version,
                receipt: k.receiptRef(p),
                paymentDate: p.paymentDate,
                recordedBy: k.person(p.recordedBy),
                means: view,
                amountHere: money(
                  sum(
                    here.filter((l) => l.live),
                    (l) => millimes(l.amount),
                  ),
                ),
                onlyThisMonth:
                  alone &&
                  lines.every((l) => ids.has(l.installmentId)) &&
                  millimes(view.credit) === 0,
                undoUntil: canUndo(p) ? undoUntil(p) : null,
                canCancel: can.manage,
              },
            ];
          });
        return send(res, 200, {
          student: k.studentView(s, can),
          familyId: s.familyId,
          cell: cellView(month, items),
          installments: items.map(k.installmentView),
          payments: P.payments
            .filter((p) => p.establishmentId === e && p.familyId === s.familyId && !p.cancellation)
            .flatMap(on),
        });
      }
      const answer = (p) =>
        send(res, 201, {
          paymentId: p.id,
          paymentVersion: p.version,
          receipt: k.receiptRef(p),
          amount: money(p.total),
          undoUntil: undoUntil(p),
          row: gridRow(s, yearId),
        });
      P.keys.push(body.idempotencyKey);
      const known = P.payments.find((p) => p.key === body.idempotencyKey);
      if (known) return answer(known);
      if (body.paymentDate > today || body.paymentDate < k.earliest(e, can))
        return k.invalid(res, 'paymentDate', 'payment.dateNotAllowed');
      const open = items.filter((i) => stateOf(i).left > 0);
      const left = sum(open, (i) => stateOf(i).left);
      if (left === 0 || left !== millimes(body.left)) return problem(res, 409, 'resource.conflict');
      if (millimes(k.balance(e, s.familyId).credit) > 0)
        return problem(res, 409, 'payment.creditAvailable');
      const p = k.record({
        establishmentId: e,
        familyId: s.familyId,
        by,
        at: new Date().toISOString(),
        paymentDate: body.paymentDate,
        means: [
          { method: 'CASH', amount: left, bank: null, number: null, date: null, holderName: null },
        ],
        lines: open.map((i) => ({ installment: i, amount: stateOf(i).left })),
      });
      Object.assign(p, { key: body.idempotencyKey, oneClick: true });
      return answer(p);
    }
    case 'undoClick': {
      const p = P.payments.find((x) => x.id === m[2] && x.establishmentId === e);
      if (!p) return problem(res, 404, 'payment.notFound');
      if (!canUndo(p)) return problem(res, 409, 'payment.undoNotAllowed');
      if (body.version !== p.version) return problem(res, 409, 'resource.conflict');
      const code = k.cancel(p, by, body.reason);
      return code ? problem(res, 409, code) : send(res, 200, k.paymentView(p, can));
    }
    case 'late': {
      const oldest = q.get('sort') === 'lateSince,asc';
      const found = filtered(owing()).sort(
        (a, b) =>
          (oldest ? a.view.lateSince.localeCompare(b.view.lateSince) : b.amount - a.amount) ||
          a.view.lateSince.localeCompare(b.view.lateSince) ||
          a.id.localeCompare(b.id),
      );
      return send(
        res,
        200,
        k.page(
          found.map((f) => f.view),
          url,
        ),
      );
    }
    case 'cheques': {
      const list = papers
        .filter((x) => groupOf(x))
        .filter(
          (x) =>
            (!q.get('method') || x.method === q.get('method')) &&
            (!q.get('bank') || x.bank === q.get('bank')) &&
            (!q.get('from') || x.date >= q.get('from')) &&
            (!q.get('to') || x.date <= q.get('to')) &&
            k.matches(k.paymentOf(x).familyId, q.get('q'), [x.number ?? '']),
        );
      const group = q.get('group');
      const field = { DEPOSITED: 'depositedOn', REJECTED: 'statusDate' }[group] ?? 'date';
      const found = inGroup(group, list).sort((a, b) =>
        group === 'REJECTED' ? b[field].localeCompare(a[field]) : a[field].localeCompare(b[field]),
      );
      const views = found.map((x) => {
        const p = k.paymentOf(x);
        return {
          id: x.id,
          paymentId: p.id,
          paymentVersion: p.version,
          receipt: k.receiptRef(p),
          family: k.familyView(e, p.familyId, can),
          method: x.method,
          amount: money(x.amount),
          bank: x.bank,
          number: x.number,
          date: x.date,
          holderName: x.holderName,
          paymentDate: p.paymentDate,
          depositedOn: x.depositedOn ?? null,
          statusDate: x.statusDate,
          rejectionReason: x.rejectionReason,
          familyLate:
            group === 'REJECTED'
              ? money(sum(k.installments(e, p.familyId).filter(isLate), (i) => stateOf(i).left))
              : null,
          allowedActions: k.meansActions(x, p, can),
        };
      });
      return send(res, 200, {
        ...k.page(views, url),
        counts: counts(list),
        banks: [...new Set(papers.filter((x) => groupOf(x) && x.bank).map((x) => x.bank))].sort(),
      });
    }
    case 'deposit':
    case 'undoDeposit':
    case 'clear': {
      if (!can.cheques) return problem(res, 403, 'auth.forbidden');
      const chosen = body.cheques.map((c) => ({ ...c, means: papers.find((x) => x.id === c.id) }));
      if (chosen.some((c) => !c.means && !P.means.some((x) => x.id === c.id)))
        return problem(res, 404, 'paymentMeans.notFound');
      const errors = chosen.flatMap(({ version, means: x }, i) => {
        const ok =
          x?.status === 'RECEIVED' &&
          (name === 'clear' || (name === 'deposit' ? !x.depositedOn : !!x.depositedOn));
        const code = !x
          ? 'payment.cancelled'
          : k.paymentOf(x).version !== version
            ? 'resource.conflict'
            : ok
              ? null
              : 'cheque.invalidStatus';
        return code ? [{ field: `cheques[${i}]`, code }] : [];
      });
      if (errors.length) return problem(res, 409, errors[0].code, { errors });
      const early = (x) =>
        body.date < k.paymentOf(x).paymentDate || (x.depositedOn && body.date < x.depositedOn);
      if (body.date && (body.date > today || chosen.some((c) => early(c.means))))
        return k.invalid(res, 'date', 'validation.invalid');
      const versions = new Map(chosen.map((c) => [k.paymentOf(c.means), c.version + 1]));
      for (const { means: x } of chosen) {
        if (name === 'clear') k.changeStatus(x, 'CLEARED', by, { date: body.date });
        else k.deposit(x, by, name === 'deposit' ? body.date : null);
      }
      for (const [p, version] of versions) p.version = version;
      return send(res, 200, { changed: chosen.length });
    }
    case 'overview': {
      const all = families.flatMap((f) => k.installments(e, f.id));
      const next = all
        .filter((i) => i.dueDate >= today && stateOf(i).left > 0)
        .map((i) => i.dueDate)
        .sort()[0];
      return send(res, 200, {
        charged: all.length > 0,
        yearCharged: !yearNow || all.some((i) => i.year.id === yearNow.id),
        lateFamilies: owing().length,
        nextDueDate: next ?? null,
        cheques: counts(),
        anyCheque: P.means.some((x) => k.isPaper(x) && k.paymentOf(x).establishmentId === e),
        unpricedStudents: state.unpricedStudents ?? 0,
      });
    }
    case 'totals': {
      if (!can.owner) return problem(res, 403, 'auth.forbidden');
      const all = owing();
      const open = families.flatMap((f) => k.installments(e, f.id));
      const ofYear = open.filter((i) => i.year.id === yearNow?.id);
      const total = (items, f) => money(sum(items, (i) => stateOf(i)[f]));
      const filters = [...q.keys()].some((x) => q.get(x) !== 'false');
      return send(res, 200, {
        late: money(sum(all, (f) => f.amount)),
        lateFamilies: all.length,
        lateOfEarlierYears: money(sum(all, (f) => millimes(f.view.lateOfEarlierYears))),
        toCome: total(
          open.filter((i) => !isLate(i)),
          'left',
        ),
        cheques: GROUPS.map((group) => ({
          group,
          count: inGroup(group).length,
          total: money(sum(inGroup(group), (x) => x.amount)),
        })),
        foundLate: filters ? money(sum(filtered(all), (f) => f.amount)) : null,
        year: yearNow
          ? {
              academicYearLabel: yearNow.label,
              charged: money(sum(ofYear, (i) => i.amount)),
              paid: total(ofYear, 'paid'),
              covered: total(ofYear, 'covered'),
              late: total(ofYear.filter(isLate), 'left'),
              toCome: total(
                ofYear.filter((i) => !isLate(i)),
                'left',
              ),
            }
          : null,
      });
    }
  }
}
