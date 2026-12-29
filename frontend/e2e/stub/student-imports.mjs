// F-109 endpoints of the stub (docs/api/openapi.yaml, tag `student-imports`). The file is not parsed: the
// preview answers the same lines for any file, or a refusal chosen by its name (`vide.xlsx`,
// `sans-noms.xlsx`). Saving creates real families and students of the stub. State: `state.imports`.
import { randomUUID } from 'node:crypto';
import { state } from './data.mjs';
import { insertStudent, lookupFamily, normalizePhone } from './students.mjs';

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

const line = (rowNumber, firstNameAr, fatherNameAr, lastNameAr, over = {}) => ({
  rowNumber,
  originalName: [firstNameAr, fatherNameAr, lastNameAr].filter(Boolean).join(' '),
  firstNameAr,
  fatherNameAr,
  lastNameAr,
  nameUncertain: false,
  gender: 'MALE',
  birthDate: null,
  phones: [],
  addressText: 'أريانة',
  knownFamily: null,
  possibleDuplicate: false,
  ...over,
});

/** The traits of a real school file, with invented people. */
const FILE = [
  line(2, 'لينا', 'سامي', 'الزواري', {
    gender: 'FEMALE',
    birthDate: '2018-09-05',
    phones: ['+21624118602', '+21629118603'],
  }),
  line(3, 'يوسف', 'سامي', 'الزواري', { phones: ['+21624118602'] }),
  line(4, 'محمد أمين', 'علي', 'العياري', { nameUncertain: true, phones: ['+21622456781'] }),
  line(5, 'فرح', null, 'السعيدي', {
    nameUncertain: true,
    gender: 'FEMALE',
    phones: ['+21655604118'],
  }),
  line(6, 'سارة', 'كمال', 'الساسي', { gender: 'FEMALE', phones: ['+21698330145'] }),
  line(7, 'ريان', 'كمال', 'الساسي'),
  line(8, 'آدم', 'حاتم', 'الماجري', { gender: null, addressText: null }),
  // The phone of the Ben Salah family of the seed.
  line(9, 'آمنة', 'محمد', 'بن صالح', { gender: 'FEMALE', phones: ['+21620000101'] }),
  line(10, 'ياسين', 'محمد', 'بن صالح', { phones: ['+21620000101'], possibleDuplicate: true }),
];

const PATH =
  /^\/api\/v1\/establishments\/([^/]+)\/(student-import-previews|student-imports)(?:\/([^/]+)\/undo)?$/;

export async function handleStudentImports(req, res, url, auth) {
  const m = PATH.exec(url.pathname);
  if (!m) return false;
  const [, establishmentId, kind, importId] = m;
  const can = (roles) =>
    auth.user.memberships.some(
      (x) =>
        x.tenantId === auth.tenantId &&
        roles.includes(x.role) &&
        (!x.establishmentId || x.establishmentId === establishmentId),
    );
  if (!can(importId ? ['OWNER', 'DIRECTOR'] : ['OWNER', 'DIRECTOR', 'SECRETARY']))
    return problem(res, 403, 'auth.forbidden');
  const students = state.students;

  if (kind === 'student-import-previews') {
    const body = await readBody(req);
    const fileName = /filename="([^"]+)"/.exec(body)?.[1] ?? 'eleves.xlsx';
    const refused = { 'vide.xlsx': 'import.empty', 'sans-noms.xlsx': 'import.noNameColumn' }[
      fileName
    ];
    if (refused) return problem(res, 400, 'request.invalid', [{ field: 'file', code: refused }]);
    return send(res, 200, {
      fileName,
      rows: FILE.map((r) => ({ ...r, knownFamily: lookupFamily(auth, r.phones[0]) })),
      ignoredRows: [
        { rowNumber: 11, text: 'سبتمبر' },
        { rowNumber: 12, text: 'rest a payer' },
      ],
    });
  }

  const view = (i) => ({
    ...i,
    records: undefined,
    canUndo: !i.undoneAt && can(['OWNER', 'DIRECTOR']),
  });
  if (req.method === 'GET') {
    const items = state.imports.filter((i) => i.establishmentId === establishmentId).reverse();
    return send(res, 200, {
      content: items.map(view),
      page: { number: 0, size: 20, totalElements: items.length, totalPages: items.length ? 1 : 0 },
    });
  }
  if (importId) {
    const item = state.imports.find((i) => i.id === importId);
    if (!item) return problem(res, 404, 'import.notFound');
    if (item.undoneAt) return problem(res, 409, 'import.alreadyUndone');
    const own = item.records.students.map((id) => students.students.get(id));
    if (own.some((s) => !s || s.version > 0)) return problem(res, 409, 'import.changedSince');
    for (const s of own) students.students.delete(s.id);
    for (const id of item.records.families) {
      students.families.delete(id);
      for (const g of [...students.guardians.values()])
        if (g.familyId === id) students.guardians.delete(g.id);
    }
    item.undoneAt = new Date().toISOString();
    return send(res, 200, view(item));
  }

  const body = JSON.parse(await readBody(req));
  const errors = body.families.flatMap((f, i) => {
    const phone = f.guardian?.phone && normalizePhone(f.guardian.phone);
    return phone && lookupFamily(auth, phone)
      ? [{ field: `families[${i}].guardian.phone`, code: 'guardian.phoneInUse' }]
      : [];
  });
  if (errors.length) return problem(res, 409, 'import.changed', errors);
  const at = new Date().toISOString();
  const records = { families: [], students: [] };
  let withoutPhoneCount = 0;
  for (const f of body.families) {
    let familyId = f.existingFamilyId;
    if (!familyId) {
      familyId = randomUUID();
      records.families.push(familyId);
      const base = { tenantId: auth.tenantId, version: 0, createdAt: at, updatedAt: at };
      students.families.set(familyId, {
        id: familyId,
        ...base,
        addressText: f.addressText ?? null,
      });
      const id = randomUUID();
      students.guardians.set(id, {
        id,
        ...base,
        familyId,
        lastNameFr: null,
        firstNameFr: null,
        email: null,
        relationship: 'FATHER',
        primary: true,
        ...f.guardian,
      });
      if (!f.guardian.phone) withoutPhoneCount += f.students.length;
    }
    for (const s of f.students) {
      const created = insertStudent(
        auth,
        { birthDate: null, notes: null, ...s, gender: s.gender ?? null, establishmentId },
        familyId,
      );
      records.students.push(created.id);
    }
  }
  const item = {
    id: randomUUID(),
    establishmentId,
    fileName: body.fileName,
    createdAt: at,
    createdBy: auth.user.name,
    studentCount: records.students.length,
    newFamilyCount: records.families.length,
    joinedFamilyCount: new Set(body.families.map((f) => f.existingFamilyId).filter(Boolean)).size,
    withoutPhoneCount,
    undoneAt: null,
    records,
  };
  state.imports.push(item);
  return send(res, 201, view(item));
}
