// E2E stub backend (F-002 §8.7): one Node server on STUB_PORT (default 4010) serving
//   /realms/myschool/...  minimal OIDC provider (oidc.mjs) instead of Keycloak
//   /api/v1/...           Spring API stub (api.mjs)
//   /__stub/...           test control: reset, config, revoke-refresh, fail, stats
// Next runs with KEYCLOAK_ISSUER=http://localhost:4010/realms/myschool and BACKEND_URL=http://localhost:4010.
import { createServer } from 'node:http';
import { handleApi, seedInvitation } from './api.mjs';
import { reset, state } from './data.mjs';
import { seedPlan } from './fee-plans.mjs';
import { handleOidc } from './oidc.mjs';
import { addPayment } from './payments.mjs';
import { stopEverywhere } from './staff.mjs';
import { addReview, subscribeCanteen } from './student-fees.mjs';
import { seedSubjects } from './subjects.mjs';

const port = Number(process.env.STUB_PORT ?? 4010);

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body ? JSON.parse(body) : {};
}

async function handleControl(req, res, url) {
  const send = (body) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body ?? { ok: true }));
  };
  switch (`${req.method} ${url.pathname}`) {
    case 'GET /health':
      return send({ status: 'UP' });
    case 'POST /__stub/reset':
      reset();
      return send();
    case 'POST /__stub/config': {
      const body = await readJson(req);
      if (typeof body.accessTokenTtl === 'number') state.accessTokenTtl = body.accessTokenTtl;
      return send();
    }
    case 'POST /__stub/revoke-refresh':
      for (const entry of state.refreshTokens.values()) entry.revoked = true;
      return send();
    case 'POST /__stub/fail': {
      // { method, path, status, code }: every matching API call answers this ProblemDetail.
      const body = await readJson(req);
      state.failures.set(`${body.method} ${body.path}`, { status: body.status, code: body.code });
      return send();
    }
    case 'GET /__stub/stats':
      return send(state.stats);
    case 'POST /__stub/invitations': {
      // F-004: { organizationId, email, language?, state: VALID|EXPIRED|ACCEPTED|REVOKED } → { token, id }
      return send(seedInvitation(await readJson(req)));
    }
    case 'POST /__stub/staff/stop': {
      // F-107: { username }: every access of this person is stopped, by the owner of the organization.
      stopEverywhere((await readJson(req)).username);
      return send();
    }
    case 'POST /__stub/organizations/status': {
      // F-004: { organizationId, status } — e.g. suspend organization A for the banner specs.
      const body = await readJson(req);
      const org = state.organizations.get(body.organizationId);
      if (!org) return send({ ok: false });
      org.status = body.status;
      org.version++;
      return send();
    }
    case 'POST /__stub/organizations/plan': {
      // F-004: { organizationId, expiresOn?, maxStudents? } (F-102: plan-limit notice)
      const body = await readJson(req);
      const org = state.organizations.get(body.organizationId);
      if (org && body.expiresOn) org.planExpiresOn = body.expiresOn;
      if (org && typeof body.maxStudents === 'number') org.planMaxStudents = body.maxStudents;
      return send();
    }
    case 'GET /__stub/activation':
      // F-104: the body of the last fee plan activation.
      return send({ request: state.lastActivation });
    case 'POST /__stub/fee-plan':
      // F-104: a plan with prices, active unless `status` says otherwise.
      seedPlan(await readJson(req));
      return send();
    case 'POST /__stub/subjects':
      // F-201: { levels: ['7B'], teacher?: { userId, className, subjects } }: the usual list, and who gives what.
      seedSubjects(await readJson(req));
      return send();
    case 'POST /__stub/fee-review':
      // F-104: { type, studentId, months?, eventDate? }
      addReview(await readJson(req));
      return send();
    case 'POST /__stub/payment':
      // F-105: { establishmentId, familyId, username, means, at?, paymentDate?, share? } → { id }
      return send(addPayment(await readJson(req)));
    case 'POST /__stub/unpriced':
      // F-106 AC-36: { students }: enrolled at a level without a price.
      state.unpricedStudents = (await readJson(req)).students;
      return send();
    case 'POST /__stub/payment-age': {
      // F-106 AC-52: { id, minutes }: a click of some minutes ago.
      const body = await readJson(req);
      const p = state.payments.payments.find((x) => x.id === body.id);
      p.recordedAt = new Date(Date.now() - body.minutes * 60_000).toISOString();
      return send();
    }
    case 'GET /__stub/payments':
      // F-105: the PDFs asked and the keys of the payments received.
      return send({ prints: state.payments.prints, keys: state.payments.keys });
    case 'POST /__stub/receipt-names': {
      // F-105: { organizationId?, taxId?, establishmentId?, nameAr? }: what prints on a receipt.
      const body = await readJson(req);
      if (body.organizationId) state.organizations.get(body.organizationId).taxId = body.taxId;
      if (body.establishmentId)
        state.setup.establishments.get(body.establishmentId).nameAr = body.nameAr;
      return send();
    }
    case 'POST /__stub/canteen': {
      // F-105: { studentId, from }: the example of the spec has the canteen from October.
      const body = await readJson(req);
      subscribeCanteen(body.studentId, body.from);
      return send();
    }
    case 'POST /__stub/former-student': {
      // F-105: { studentId, establishmentId }: in another school now, the enrollment here stays.
      const body = await readJson(req);
      state.students.students.get(body.studentId).establishmentId = body.establishmentId;
      return send();
    }
    case 'POST /__stub/change-family': {
      // F-105: { studentId, familyId }: what the family of before paid stays paid.
      const body = await readJson(req);
      state.students.students.get(body.studentId).familyId = body.familyId;
      return send();
    }
    case 'GET /__stub/moves':
      // F-104, F-105: bodies of the last change of class, change of establishment and archive.
      return send({
        placement: state.lastPlacement,
        move: state.lastMove,
        archive: state.lastArchive,
      });
    case 'GET /__stub/platform':
      // F-004: audit rows and request ids seen on platform calls.
      return send({ audit: state.audit, requestIds: state.requestIds });
    default:
      return false;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  try {
    if ((await handleControl(req, res, url)) !== false) return;
    if (await handleOidc(req, res, url)) return;
    if (await handleApi(req, res, url)) return;
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end(`No stub for ${req.method} ${url.pathname}`);
  } catch (e) {
    console.error(e);
    res.writeHead(500).end('stub error');
  }
});

server.listen(port, () => console.log(`e2e stub (OIDC + API) on http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
