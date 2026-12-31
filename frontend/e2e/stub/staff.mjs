// F-107 endpoints of the stub (docs/api/openapi.yaml, tag `staff`): staff list, one person, accesses,
// history, invitations sent by a school. Same rules as the backend's StaffAccessRules. The accesses are
// the memberships of the users; an id, a version and a date are added to them when they are first read.
import { randomUUID } from 'node:crypto';
import { computedStatus, newToken, seedInvitation } from './api.mjs';
import { bindingAllows, sha256, state } from './data.mjs';
import { dropTeacherClasses } from './teaching.mjs';

const APP_URL = process.env.STUB_APP_URL ?? 'http://localhost:3100';
const MANAGED = ['DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'];
const LISTED = ['OWNER', ...MANAGED];
const EMAILS_PER_HOUR = 100;
const HOUR = 3_600_000;
const SEEDED_AT = '2026-09-02T08:00:00Z';

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  return true;
}

function problem(res, status, code, extra = {}, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/problem+json', ...headers });
  res.end(JSON.stringify({ type: 'about:blank', title: 'Error', status, code, ...extra }));
  return true;
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------ rights

const at = (m) => m.establishmentId ?? null;
const isOwner = (grants) => grants.some((g) => g.role === 'OWNER');

function mayGive(grants, role, school) {
  if (!MANAGED.includes(role)) return false;
  // F-111 AC-2: a teacher is always in one school.
  if (role === 'TEACHER' && school === null) return false;
  if (isOwner(grants)) return true;
  return (
    role !== 'DIRECTOR' &&
    grants.some((g) => g.role === 'DIRECTOR' && (at(g) === null || at(g) === school))
  );
}

function maySee(grants, role, school) {
  if (mayGive(grants, role, school)) return true;
  if (role === 'OWNER') return isOwner(grants);
  return (
    school === null &&
    MANAGED.includes(role) &&
    role !== 'DIRECTOR' &&
    role !== 'TEACHER' &&
    grants.some((g) => g.role === 'DIRECTOR')
  );
}

const grantsOf = (user, tenantId) => user.memberships.filter((m) => m.tenantId === tenantId);

// ------------------------------------------------------------------ views

const schoolsOf = (tenantId) =>
  [...state.setup.establishments.values()].filter((e) => e.tenantId === tenantId);

function place(id) {
  const e = id && state.setup.establishments.get(id);
  return e ? { id: e.id, nameFr: e.nameFr, nameAr: e.nameAr } : null;
}

const past = (e) => ({ role: e.role, establishment: place(e.school) });

function access(m) {
  m.id ??= randomUUID();
  m.version ??= 0;
  m.since ??= SEEDED_AT;
  return m;
}

const pendingOf = (tenantId) =>
  [...state.invitations.values()].filter(
    (i) => i.organizationId === tenantId && i.status === 'PENDING' && MANAGED.includes(i.role),
  );

/** The person as `who` may see them, or null. */
function member(who, user) {
  const all = grantsOf(user, who.tenantId).filter((m) => LISTED.includes(m.role));
  const seen = all.filter((m) => maySee(who.grants, m.role, at(m))).map(access);
  const stops = state.staffEvents.filter(
    (e) =>
      e.tenantId === who.tenantId &&
      e.userId === user.id &&
      e.action === 'ACCESS_STOPPED' &&
      maySee(who.grants, e.role, e.school),
  );
  if (seen.length === 0 && stops.length === 0) return null;
  const self = user.id === who.user.id;
  const owner = seen.some((m) => m.role === 'OWNER');
  const mine = self || owner ? [] : seen.filter((m) => mayGive(who.grants, m.role, at(m)));
  const left = all.filter((m) => !mine.includes(m));
  const last = stops.at(-1);
  return {
    userId: user.id,
    displayName: user.name === user.username ? null : user.name,
    email: user.username,
    self,
    since: SEEDED_AT,
    accesses: seen
      .sort((a, b) => LISTED.indexOf(a.role) - LISTED.indexOf(b.role))
      .map((m) => ({
        id: m.id,
        role: m.role,
        establishment: place(at(m)),
        since: m.since,
        manageable: !self && mayGive(who.grants, m.role, at(m)),
        version: m.version,
      })),
    stopped:
      seen.length === 0
        ? {
            stoppedAt: last.occurredAt,
            stoppedBy: state.users.get(last.actorId)?.name ?? null,
            accesses: stops.filter((e) => e.occurredAt === last.occurredAt).map(past),
          }
        : null,
    pendingInvitations:
      mine.length === 0
        ? 0
        : pendingOf(who.tenantId).filter(
            (i) => i.sentBy === user.id && !mayGive(left, i.role, i.establishmentId),
          ).length,
    stoppable: mine.length > 0,
  };
}

const invitationView = (who, inv) => ({
  id: inv.id,
  email: inv.email,
  role: inv.role,
  establishment: place(inv.establishmentId),
  language: inv.language,
  status: computedStatus(inv),
  expiresAt: inv.expiresAt,
  sentAt: inv.lastSentAt,
  manageable: mayGive(who.grants, inv.role, inv.establishmentId),
});

const issued = (who, inv, token) => ({
  invitation: invitationView(who, inv),
  invitationUrl: `${APP_URL}/${inv.language}/invitations/${token}`,
  emailDelivery: inv.email.includes('fail') ? 'FAILED' : 'SENT',
});

// ------------------------------------------------------------------ changes

function record(tenantId, actorId, action, { role, school, previous, userId, invitationId, when }) {
  state.staffEvents.push({
    tenantId,
    actorId,
    action,
    role,
    school: school ?? null,
    previous,
    userId,
    invitationId,
    occurredAt: when ?? new Date().toISOString(),
  });
}

/** False when the person has this role here already, or in all the schools. */
function give(user, tenantId, role, school) {
  const same = grantsOf(user, tenantId).filter((m) => m.role === role);
  if (same.some((m) => at(m) === null || at(m) === school)) return false;
  if (school === null) user.memberships = user.memberships.filter((m) => !same.includes(m));
  user.memberships.push({
    tenantId,
    role,
    ...(school ? { establishmentId: school } : {}),
    since: new Date().toISOString(),
  });
  user.activeTenantId ??= tenantId;
  return true;
}

function drop(user, m) {
  user.memberships = user.memberships.filter((x) => x !== m);
  if (m.role === 'TEACHER') dropTeacherClasses(user.id, m.establishmentId);
  user.hadAccess = true;
}

/** AC-25: invitations the person may no longer send. */
function cancelUnsendable(tenantId, user, actorId) {
  const left = grantsOf(user, tenantId);
  for (const inv of pendingOf(tenantId)) {
    if (inv.sentBy !== user.id || mayGive(left, inv.role, inv.establishmentId)) continue;
    inv.status = 'REVOKED';
    inv.revokedAt = new Date().toISOString();
    record(tenantId, actorId, 'INVITATION_CANCELLED', {
      role: inv.role,
      school: inv.establishmentId,
      invitationId: inv.id,
    });
  }
}

/** Accepting a staff invitation: the access is for the place of the invitation (AC-16). */
export function acceptStaffInvitation(user, inv) {
  give(user, inv.organizationId, inv.role, inv.establishmentId);
  record(inv.organizationId, user.id, 'INVITATION_ACCEPTED', {
    role: inv.role,
    school: inv.establishmentId,
    userId: user.id,
    invitationId: inv.id,
  });
}

/** AC-19: may the sender still give this access? */
acceptStaffInvitation.allowed = (inv) => {
  const sender = state.users.get(inv.sentBy);
  return !!sender && mayGive(grantsOf(sender, inv.organizationId), inv.role, inv.establishmentId);
};

/** Control route: every access of a person is stopped by the first owner of the organization. */
export function stopEverywhere(username) {
  const user = [...state.users.values()].find((u) => u.username === username);
  const when = new Date().toISOString();
  for (const m of [...user.memberships]) {
    const owner = [...state.users.values()].find((u) => isOwner(grantsOf(u, m.tenantId)));
    drop(user, m);
    record(m.tenantId, owner.id, 'ACCESS_STOPPED', {
      role: m.role,
      school: at(m),
      userId: user.id,
      when,
    });
  }
}

// ------------------------------------------------------------------ routes

const PATH =
  /^\/api\/v1\/(?:staff|staff-invitations(?:\/([^/]+)\/(resend|revoke))?|staff-members\/([^/]+)(?:\/(stop|history-events|accesses)(?:\/([^/]+)\/(change|remove))?)?)$/;

export async function handleStaff(req, res, url, auth) {
  const path = PATH.exec(url.pathname);
  if (!path) return false;
  const { user, tenantId } = auth;
  const who = { user, tenantId, grants: grantsOf(user, tenantId) };
  if (who.grants.length === 0) return problem(res, 403, 'tenant.forbidden');
  const write = req.method !== 'GET';
  if (write && state.organizations.get(tenantId)?.status === 'SUSPENDED')
    return problem(res, 403, 'organization.suspended');
  if (!who.grants.some((g) => ['OWNER', 'DIRECTOR'].includes(g.role)))
    return problem(res, 403, 'auth.forbidden');

  const [, invitationId, invitationAction, userId, part, accessId, accessAction] = path;
  if (url.pathname === '/api/v1/staff') return list(res, who);
  if (!userId) return invitations(req, res, who, invitationId, invitationAction);

  const person = state.users.get(userId);
  if (write && userId === user.id) return problem(res, 409, 'staff.ownAccess');
  const view = person && member(who, person);
  if (!view) return problem(res, 404, 'staff.memberNotFound');
  if (!part) return send(res, 200, view);
  if (part === 'history-events') return history(res, url, who, person);

  const body = await readJson(req);
  const refused = change(who, person, view, { part, accessId, accessAction, body });
  if (refused) return problem(res, ...refused);
  cancelUnsendable(tenantId, person, user.id);
  return send(res, part === 'accesses' && !accessId ? 201 : 200, member(who, person));
}

function list(res, who) {
  const name = (m) => m.displayName ?? m.email;
  return send(res, 200, {
    severalSchools: schoolsOf(who.tenantId).length > 1,
    mayGiveAllSchools: mayGive(who.grants, 'SECRETARY', null),
    members: [...state.users.values()]
      .map((u) => member(who, u))
      .filter(Boolean)
      .sort((a, b) => name(a).localeCompare(name(b), 'fr')),
    invitations: pendingOf(who.tenantId)
      .filter((i) => maySee(who.grants, i.role, i.establishmentId))
      .sort((a, b) => b.lastSentAt.localeCompare(a.lastSentAt))
      .map((i) => invitationView(who, i)),
  });
}

/** Does the change; returns `[status, code]` when it is refused. */
function change(who, person, view, { part, accessId, accessAction, body }) {
  const { tenantId, user, grants } = who;
  const owner = view.accesses.some((a) => a.role === 'OWNER');
  const school = body.establishmentId ?? null;
  const badPlace = () =>
    !mayGive(grants, body.role, school)
      ? [403, 'staff.accessNotAllowed']
      : school && !schoolsOf(tenantId).some((e) => e.id === school)
        ? [404, 'establishment.notFound']
        : null;
  const stop = (m, when) => {
    drop(person, m);
    record(tenantId, user.id, 'ACCESS_STOPPED', {
      role: m.role,
      school: at(m),
      userId: person.id,
      when,
    });
  };

  if (part === 'stop') {
    if (owner) return [403, 'staff.accessNotAllowed'];
    if (view.accesses.length === 0) return [409, 'staff.accessStopped'];
    if (!view.stoppable) return [403, 'staff.accessNotAllowed'];
    const when = new Date().toISOString();
    for (const m of grantsOf(person, tenantId).filter((x) => mayGive(grants, x.role, at(x))))
      stop(m, when);
    return null;
  }

  if (!accessId) {
    if (owner) return [403, 'staff.accessNotAllowed'];
    const bad = badPlace();
    if (bad) return bad;
    if (!bindingAllows(person, tenantId, body.role)) return [409, 'staff.accountUnavailable'];
    if (!give(person, tenantId, body.role, school)) return [409, 'staff.accessExists'];
    record(tenantId, user.id, 'ACCESS_ADDED', { role: body.role, school, userId: person.id });
    return null;
  }

  const old = grantsOf(person, tenantId).find((m) => m.id === accessId);
  if (!old || old.version !== body.version) return [409, 'resource.conflict'];
  if (!mayGive(grants, old.role, at(old))) return [403, 'staff.accessNotAllowed'];
  if (accessAction === 'remove') {
    stop(old);
    return null;
  }
  const bad = badPlace();
  if (bad) return bad;
  const others = grantsOf(person, tenantId).filter((m) => m !== old && m.role === body.role);
  if (
    (old.role === body.role && at(old) === school) ||
    others.some((m) => at(m) === null || at(m) === school)
  )
    return [409, 'staff.accessExists'];
  drop(person, old);
  give(person, tenantId, body.role, school);
  record(tenantId, user.id, 'ACCESS_CHANGED', {
    role: body.role,
    school,
    previous: { role: old.role, school: at(old) },
    userId: person.id,
  });
  return null;
}

function history(res, url, who, person) {
  if (!isOwner(who.grants)) return problem(res, 403, 'auth.forbidden');
  const accepted = state.staffEvents
    .filter((e) => e.userId === person.id && e.action === 'INVITATION_ACCEPTED')
    .map((e) => e.invitationId);
  const events = state.staffEvents
    .filter(
      (e) =>
        e.tenantId === who.tenantId &&
        (e.userId === person.id || (e.invitationId && accepted.includes(e.invitationId))),
    )
    .reverse();
  const number = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 20);
  return send(res, 200, {
    content: events.slice(number * size, (number + 1) * size).map((e) => {
      const actor = state.users.get(e.actorId);
      return {
        occurredAt: e.occurredAt,
        action: e.action,
        actor: {
          userId: e.actorId,
          displayName: actor?.name ?? null,
          roles: actor ? [...new Set(grantsOf(actor, who.tenantId).map((m) => m.role))] : [],
          former: !actor,
        },
        access: past(e),
        previous: e.previous ? past(e.previous) : null,
      };
    }),
    page: {
      number,
      size,
      totalElements: events.length,
      totalPages: Math.ceil(events.length / size),
    },
  });
}

/** Seconds to wait before another e-mail (AC-15), or 0. */
function waitForEmail(tenantId) {
  const sent = state.staffEvents.filter(
    (e) =>
      e.tenantId === tenantId &&
      ['INVITED', 'INVITATION_RESENT'].includes(e.action) &&
      Date.parse(e.occurredAt) > Date.now() - HOUR,
  );
  if (sent.length < EMAILS_PER_HOUR) return 0;
  return Math.ceil(
    (Date.parse(sent[sent.length - EMAILS_PER_HOUR].occurredAt) + HOUR - Date.now()) / 1000,
  );
}

async function invitations(req, res, who, id, action) {
  const { tenantId, user, grants } = who;
  const hasAccess = (email, role, school) =>
    [...state.users.values()].some(
      (u) =>
        u.username.toLowerCase() === email &&
        grantsOf(u, tenantId).some((m) => m.role === role && (at(m) === null || at(m) === school)),
    );
  const tooMany = () => {
    const wait = waitForEmail(tenantId);
    return (
      wait > 0 && problem(res, 429, 'request.rateLimited', {}, { 'Retry-After': String(wait) })
    );
  };

  if (!id) {
    const body = await readJson(req);
    const school = body.establishmentId ?? null;
    if (!mayGive(grants, body.role, school)) return problem(res, 403, 'staff.accessNotAllowed');
    if (school && !schoolsOf(tenantId).some((e) => e.id === school))
      return problem(res, 404, 'establishment.notFound');
    const email = body.email.trim().toLowerCase();
    if (email === user.username.toLowerCase()) return problem(res, 409, 'staff.ownAccess');
    if (hasAccess(email, body.role, school)) return problem(res, 409, 'invitation.alreadyMember');
    if (pendingOf(tenantId).some((i) => i.email === email && i.role === body.role))
      return problem(res, 409, 'invitation.alreadyPending');
    if (tooMany()) return true;
    const seeded = seedInvitation({
      organizationId: tenantId,
      email,
      language: body.language,
      role: body.role,
      establishmentId: school,
      sentBy: user.id,
    });
    record(tenantId, user.id, 'INVITED', { role: body.role, school, invitationId: seeded.id });
    return send(res, 201, issued(who, state.invitations.get(seeded.id), seeded.token));
  }

  const inv = state.invitations.get(id);
  if (
    !inv ||
    inv.organizationId !== tenantId ||
    inv.role === 'OWNER' ||
    !maySee(grants, inv.role, inv.establishmentId)
  )
    return problem(res, 404, 'invitation.notFound');
  if (!mayGive(grants, inv.role, inv.establishmentId))
    return problem(res, 403, 'staff.accessNotAllowed');
  if (inv.status !== 'PENDING') return problem(res, 409, 'invitation.notPending');
  const about = { role: inv.role, school: inv.establishmentId, invitationId: inv.id };
  if (action === 'revoke') {
    inv.status = 'REVOKED';
    inv.revokedAt = new Date().toISOString();
    record(tenantId, user.id, 'INVITATION_CANCELLED', about);
    return send(res, 200, invitationView(who, inv));
  }
  if (hasAccess(inv.email, inv.role, inv.establishmentId))
    return problem(res, 409, 'invitation.alreadyMember');
  if (tooMany()) return true;
  const token = newToken();
  inv.tokenHash = sha256(token);
  inv.expiresAt = new Date(Date.now() + 7 * 24 * HOUR).toISOString();
  inv.lastSentAt = new Date().toISOString();
  inv.sentCount++;
  inv.sentBy = user.id;
  record(tenantId, user.id, 'INVITATION_RESENT', about);
  return send(res, 200, issued(who, inv, token));
}
