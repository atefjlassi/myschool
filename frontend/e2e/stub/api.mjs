// Stub of the Spring API (contract-shaped, docs/api/openapi.yaml). It verifies the bearer token
// issued by oidc.mjs and derives user + tenant from it, like the real resource server.
import { randomBytes, randomUUID } from 'node:crypto';
import { jwtVerify } from 'jose';
import { accountByEmail, bindingAllows, sha256, state } from './data.mjs';
import { ISSUER, publicKey } from './oidc.mjs';
import { handleEnrollments } from './enrollments.mjs';
import { handleFeePlans } from './fee-plans.mjs';
import { handlePayments } from './payments.mjs';
import { handleOpeningBalances } from './opening-balances.mjs';
import { handleTracking } from './payment-tracking.mjs';
import { handleSetup } from './setup.mjs';
import { acceptStaffInvitation, handleStaff } from './staff.mjs';
import { handleStudentFees } from './student-fees.mjs';
import { handleStudentImports } from './student-imports.mjs';
import { handleStudents, myEstablishments } from './students.mjs';
import { handleSubjects } from './subjects.mjs';
import { handleTeaching, teacherView } from './teaching.mjs';

const APP_URL = process.env.STUB_APP_URL ?? 'http://localhost:3100';
const DAY = 86_400_000;
const INVITATION_VALIDITY = 7 * DAY;
const ACCOUNT_COOLDOWN_MS = 5 * 60_000;
/** F-006 (ADR-0013): the account is bound to another organization. */
const ACCOUNT_IN_OTHER_ORGANIZATION = 'invitation.accountInOtherOrganization';
/** F-004 AC-22: the account has this role in this organization. */
const isMember = (account, tenantId, role) =>
  account?.memberships.some((m) => m.tenantId === tenantId && m.role === role);

function json(res, status, body, type = 'application/json', headers = {}) {
  res.writeHead(status, { 'Content-Type': type, ...headers });
  res.end(JSON.stringify(body));
}

function problem(res, status, code, title, extra = {}, headers = {}) {
  json(
    res,
    status,
    { type: 'about:blank', title, status, code, ...extra },
    'application/problem+json',
    headers,
  );
}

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

async function authenticate(req) {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), publicKey, {
      issuer: ISSUER,
      audience: 'myschool-api',
    });
    const user = state.users.get(payload.sub);
    return user
      ? { user, tenantId: typeof payload.tenant_id === 'string' ? payload.tenant_id : null }
      : null;
  } catch {
    return null;
  }
}

const summary = (o) => ({
  id: o.id,
  legalNameFr: o.legalNameFr,
  legalNameAr: o.legalNameAr,
  status: o.status,
});

function currentUser({ user, tenantId }) {
  const active = state.organizations.get(tenantId);
  const usable = active && active.status !== 'ARCHIVED';
  const roles = usable
    ? user.memberships.filter((m) => m.tenantId === tenantId).map((m) => m.role)
    : [];
  const orgIds = [...new Set(user.memberships.map((m) => m.tenantId))];
  return {
    user: {
      id: user.id,
      displayName: user.name,
      email: user.username,
      preferredLocale: user.locale,
      platformAdmin: user.platformAdmin,
    },
    activeTenant: roles.length > 0 ? summary(active) : null,
    roles: [...new Set(roles)],
    organizations: orgIds
      .map((id) => state.organizations.get(id))
      .filter((o) => o && o.status !== 'ARCHIVED')
      .sort((a, b) => a.legalNameFr.localeCompare(b.legalNameFr, 'fr'))
      .map(summary),
    activeTenantPlan: roles.includes('OWNER')
      ? { maxStudents: active.planMaxStudents, expiresOn: active.planExpiresOn }
      : null,
    // F-102: establishments covered by the caller's staff grants, oldest first.
    establishments: roles.length > 0 ? myEstablishments(user, tenantId) : [],
    // F-107 AC-23: the last access was stopped
    accessStopped: user.memberships.length === 0 && !!user.hadAccess,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const PHONE = /^\+[1-9][0-9]{7,14}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** AC-7 state machine (the real one is `OrganizationStatus.canTransitionTo`). */
const TRANSITIONS = {
  TRIAL: ['ACTIVE', 'SUSPENDED'],
  ACTIVE: ['SUSPENDED'],
  SUSPENDED: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: ['SUSPENDED'],
};

const detail = (o) => ({ ...o, allowedTransitions: TRANSITIONS[o.status] });

function listItem(o) {
  return {
    id: o.id,
    slug: o.slug,
    legalNameFr: o.legalNameFr,
    legalNameAr: o.legalNameAr,
    status: o.status,
    planMaxStudents: o.planMaxStudents,
    planExpiresOn: o.planExpiresOn,
    activeStudents: o.activeStudents,
    createdAt: o.createdAt,
  };
}

function page(items, url) {
  const number = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size') ?? 20) || 20));
  return {
    content: items.slice(number * size, (number + 1) * size),
    page: {
      number,
      size,
      totalElements: items.length,
      totalPages: Math.ceil(items.length / size),
    },
  };
}

function slugify(name) {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'org';
  const taken = new Set([...state.organizations.values()].map((o) => o.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export function computedStatus(inv) {
  return inv.status === 'PENDING' && Date.parse(inv.expiresAt) <= Date.now()
    ? 'EXPIRED'
    : inv.status;
}

function invitationSummary(inv) {
  return {
    id: inv.id,
    organizationId: inv.organizationId,
    email: inv.email,
    role: inv.role,
    language: inv.language,
    status: computedStatus(inv),
    expiresAt: inv.expiresAt,
    sentCount: inv.sentCount,
    lastSentAt: inv.lastSentAt,
    acceptedAt: inv.acceptedAt,
    revokedAt: inv.revokedAt,
    createdAt: inv.createdAt,
  };
}

export function newToken() {
  return randomBytes(32).toString('base64url');
}

function findByToken(token) {
  if (!TOKEN.test(token)) return null;
  const hash = sha256(token);
  return [...state.invitations.values()].find((i) => i.tokenHash === hash) ?? null;
}

/** Seeds an invitation in a given state (control route `POST /__stub/invitations`). */
export function seedInvitation({
  organizationId,
  email,
  language = 'fr',
  state: wanted = 'VALID',
  role = 'OWNER',
  establishmentId = null,
  sentBy = null,
}) {
  const token = newToken();
  const now = Date.now();
  const inv = {
    id: randomUUID(),
    organizationId,
    email: email.toLowerCase(),
    role,
    establishmentId,
    sentBy,
    language,
    status: wanted === 'ACCEPTED' ? 'ACCEPTED' : wanted === 'REVOKED' ? 'REVOKED' : 'PENDING',
    tokenHash: sha256(token),
    expiresAt: new Date(now + (wanted === 'EXPIRED' ? -DAY : INVITATION_VALIDITY)).toISOString(),
    sentCount: 1,
    lastSentAt: new Date(now).toISOString(),
    acceptedAt: wanted === 'ACCEPTED' ? new Date(now).toISOString() : null,
    acceptedBy: null,
    revokedAt: wanted === 'REVOKED' ? new Date(now).toISOString() : null,
    accountEmailSentAt: null,
    createdAt: new Date(now).toISOString(),
  };
  state.invitations.set(inv.id, inv);
  return { token, id: inv.id };
}

function audit(req, entry) {
  state.audit.push({
    id: randomUUID(),
    occurredAt: new Date().toISOString(),
    actorType: entry.actor ? 'USER' : 'ANONYMOUS',
    actorUserId: entry.actor?.id ?? null,
    platformScope: entry.platformScope ?? true,
    organizationId: entry.tenantId ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    outcome: entry.outcome ?? 'ok',
    reason: entry.reason ?? null,
    errorCode: entry.errorCode ?? null,
    requestId: req.headers['x-request-id'] ?? null,
  });
}

function validateOrganization(body, { partial }) {
  const errors = [];
  const check = (field, ok, code = 'validation.format') => {
    if (!ok) errors.push({ field, code });
  };
  const present = (f) => Object.prototype.hasOwnProperty.call(body, f);
  if (!partial || present('legalNameFr')) {
    if (typeof body.legalNameFr !== 'string' || body.legalNameFr.trim() === '')
      errors.push({ field: 'legalNameFr', code: 'validation.required' });
  }
  if (!partial || present('phone')) check('phone', PHONE.test(body.phone ?? ''));
  if (!partial || present('planMaxStudents'))
    check(
      'planMaxStudents',
      Number.isInteger(body.planMaxStudents) &&
        body.planMaxStudents >= 1 &&
        body.planMaxStudents <= 100_000,
    );
  if (!partial || present('planExpiresOn'))
    check('planExpiresOn', DATE.test(body.planExpiresOn ?? ''));
  if (present('email') && body.email !== null) check('email', EMAIL.test(body.email));
  if (present('slug')) check('slug', SLUG.test(body.slug ?? ''));
  return errors;
}

const EDITABLE = [
  'legalNameFr',
  'legalNameAr',
  'taxId',
  'phone',
  'email',
  'addressFr',
  'addressAr',
  'planMaxStudents',
  'planExpiresOn',
];

function issue(inv, token) {
  return {
    invitation: invitationSummary(inv),
    invitationUrl: `${APP_URL}/${inv.language}/invitations/${token}`,
    emailDelivery: inv.email.includes('fail') ? 'FAILED' : 'SENT',
  };
}

/** `/api/v1/platform/**` (PLATFORM_ADMIN only, AC-12). */
async function handlePlatform(req, res, url, auth) {
  const { user } = auth;
  if (!user.platformAdmin) {
    audit(req, {
      actor: user,
      action: 'platform.access',
      outcome: 'denied',
      reason: 'http',
      errorCode: 'auth.forbidden',
    });
    return problem(res, 403, 'auth.forbidden', 'Forbidden');
  }
  state.requestIds.push(req.headers['x-request-id'] ?? null);
  const parts = url.pathname.split('/').slice(4); // after /api/v1/platform
  const method = req.method;

  if (parts[0] === 'audit-events' && parts.length === 1 && method === 'GET') {
    const org = url.searchParams.get('organizationId');
    const action = url.searchParams.get('action');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    // The list call itself adds a `started` row (like runAsPlatform).
    audit(req, {
      actor: user,
      action: 'platform.access',
      outcome: 'started',
      reason: 'platform console: audit',
    });
    const events = [...state.audit]
      .reverse()
      .filter(
        (e) =>
          (!org ||
            e.organizationId === org ||
            (e.targetType === 'ORGANIZATION' && e.targetId === org)) &&
          (!action || e.action === action) &&
          (!from || Date.parse(e.occurredAt) >= Date.parse(from)) &&
          (!to || Date.parse(e.occurredAt) < Date.parse(to)),
      )
      .map((e) => ({
        ...e,
        organizationName: e.organizationId
          ? (state.organizations.get(e.organizationId)?.legalNameFr ?? null)
          : null,
      }));
    return json(res, 200, page(events, url));
  }

  if (parts[0] !== 'organizations') return problem(res, 404, 'request.invalid', 'Not Found');

  if (parts.length === 1 && method === 'GET') {
    const statuses = url.searchParams.getAll('status');
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const [field, dir] = (url.searchParams.get('sort') ?? 'createdAt,desc').split(',');
    if (
      !['createdAt', 'legalNameFr', 'planExpiresOn'].includes(field) ||
      !['asc', 'desc'].includes(dir)
    ) {
      return problem(res, 400, 'request.invalid', 'Bad Request');
    }
    const items = [...state.organizations.values()]
      .filter((o) => statuses.length === 0 || statuses.includes(o.status))
      .filter(
        (o) =>
          !q ||
          o.legalNameFr.toLowerCase().includes(q) ||
          (o.legalNameAr ?? '').includes(q) ||
          o.slug.includes(q),
      )
      .sort(
        (a, b) => String(a[field]).localeCompare(String(b[field]), 'fr') * (dir === 'asc' ? 1 : -1),
      )
      .map(listItem);
    return json(res, 200, page(items, url));
  }

  if (parts.length === 1 && method === 'POST') {
    const body = await readJson(req);
    if (!body) return problem(res, 400, 'request.malformed', 'Bad Request');
    const errors = validateOrganization(body, { partial: false });
    if (errors.length) return problem(res, 400, 'request.invalid', 'Bad Request', { errors });
    const now = new Date().toISOString();
    const org = {
      id: randomUUID(),
      slug: slugify(body.legalNameFr),
      legalNameFr: body.legalNameFr.trim(),
      legalNameAr: body.legalNameAr ?? null,
      taxId: body.taxId ?? null,
      phone: body.phone,
      email: body.email ?? null,
      addressFr: body.addressFr ?? null,
      addressAr: body.addressAr ?? null,
      status: 'TRIAL',
      planMaxStudents: body.planMaxStudents,
      planExpiresOn: body.planExpiresOn,
      activeStudents: 0,
      statusChangedAt: now,
      createdAt: now,
      updatedAt: now,
      version: 0,
    };
    state.organizations.set(org.id, org);
    audit(req, {
      actor: user,
      action: 'organization.created',
      tenantId: org.id,
      targetType: 'ORGANIZATION',
      targetId: org.id,
    });
    return json(res, 201, detail(org), 'application/json', {
      Location: `/api/v1/platform/organizations/${org.id}`,
    });
  }

  const org = UUID.test(parts[1] ?? '') ? state.organizations.get(parts[1]) : undefined;
  if (!org) return problem(res, 404, 'organization.notFound', 'Not Found');

  if (parts.length === 2 && method === 'GET') return json(res, 200, detail(org));

  if (parts.length === 2 && method === 'PATCH') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version))
      return problem(res, 400, 'request.invalid', 'Bad Request');
    const errors = validateOrganization(body, { partial: true });
    if (errors.length) return problem(res, 400, 'request.invalid', 'Bad Request', { errors });
    if (body.version !== org.version) return problem(res, 409, 'resource.conflict', 'Conflict');
    if (org.status === 'ARCHIVED') return problem(res, 409, 'organization.readOnly', 'Conflict');
    if ('slug' in body && body.slug !== org.slug) {
      if (org.status !== 'TRIAL') return problem(res, 409, 'organization.slugLocked', 'Conflict');
      if ([...state.organizations.values()].some((o) => o.slug === body.slug))
        return problem(res, 409, 'organization.slugTaken', 'Conflict');
      org.slug = body.slug;
    }
    for (const key of EDITABLE) if (key in body) org[key] = body[key];
    org.version++;
    org.updatedAt = new Date().toISOString();
    audit(req, {
      actor: user,
      action: 'organization.updated',
      tenantId: org.id,
      targetType: 'ORGANIZATION',
      targetId: org.id,
    });
    return json(res, 200, detail(org));
  }

  if (parts.length === 3 && parts[2] === 'status' && method === 'POST') {
    const body = await readJson(req);
    if (!body || !Number.isInteger(body.version) || !(body.status in TRANSITIONS))
      return problem(res, 400, 'request.invalid', 'Bad Request');
    const reason = `${org.status}->${body.status}`;
    const fail = (code) => {
      audit(req, {
        actor: user,
        action: 'organization.statusChanged',
        tenantId: org.id,
        targetType: 'ORGANIZATION',
        targetId: org.id,
        outcome: 'error',
        reason,
        errorCode: code,
      });
      return problem(res, 409, code, 'Conflict');
    };
    if (body.version !== org.version) return fail('resource.conflict');
    if (!TRANSITIONS[org.status].includes(body.status))
      return fail('organization.invalidTransition');
    org.status = body.status;
    org.version++;
    org.statusChangedAt = org.updatedAt = new Date().toISOString();
    audit(req, {
      actor: user,
      action: 'organization.statusChanged',
      tenantId: org.id,
      targetType: 'ORGANIZATION',
      targetId: org.id,
      reason,
    });
    return json(res, 200, detail(org));
  }

  if (parts[2] === 'invitations') {
    if (parts.length === 3 && method === 'GET') {
      const items = [...state.invitations.values()]
        // F-107: the console sees the invitations of owners only
        .filter((i) => i.organizationId === org.id && i.role === 'OWNER')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(invitationSummary);
      return json(res, 200, page(items, url));
    }
    if (parts.length === 3 && method === 'POST') {
      const body = await readJson(req);
      const errors = [];
      if (!body || typeof body.email !== 'string' || !EMAIL.test(body.email))
        errors.push({ field: 'email', code: 'validation.format' });
      if (!body || !['fr', 'ar'].includes(body.language))
        errors.push({ field: 'language', code: 'validation.required' });
      if (!body || body.role !== 'OWNER')
        errors.push({ field: 'role', code: 'validation.invalid' });
      if (errors.length) return problem(res, 400, 'request.invalid', 'Bad Request', { errors });
      if (!['TRIAL', 'ACTIVE'].includes(org.status))
        return problem(res, 409, 'invitation.organizationUnavailable', 'Conflict');
      const email = body.email.toLowerCase();
      const account = accountByEmail(email);
      if (account && !bindingAllows(account, org.id, body.role)) {
        // F-006 AC-8: nothing stored, no email sent.
        audit(req, {
          actor: user,
          action: 'invitation.sent',
          tenantId: org.id,
          outcome: 'denied',
          errorCode: ACCOUNT_IN_OTHER_ORGANIZATION,
        });
        return problem(res, 409, ACCOUNT_IN_OTHER_ORGANIZATION, 'Conflict');
      }
      if (isMember(account, org.id, body.role))
        return problem(res, 409, 'invitation.alreadyMember', 'Conflict');
      if (
        [...state.invitations.values()].some(
          (i) =>
            i.organizationId === org.id &&
            i.email === email &&
            i.role === body.role &&
            i.status === 'PENDING',
        )
      )
        return problem(res, 409, 'invitation.alreadyPending', 'Conflict');
      const { token, id } = seedInvitation({
        organizationId: org.id,
        email,
        language: body.language,
      });
      const inv = state.invitations.get(id);
      audit(req, {
        actor: user,
        action: 'invitation.sent',
        tenantId: org.id,
        targetType: 'INVITATION',
        targetId: id,
      });
      return json(res, 201, issue(inv, token));
    }
    const inv = state.invitations.get(parts[3] ?? '');
    if (!inv || inv.organizationId !== org.id || inv.role !== 'OWNER')
      return problem(res, 404, 'invitation.notFound', 'Not Found');
    if (
      parts.length === 5 &&
      method === 'POST' &&
      (parts[4] === 'resend' || parts[4] === 'revoke')
    ) {
      if (inv.status !== 'PENDING') return problem(res, 409, 'invitation.notPending', 'Conflict');
      const now = new Date();
      if (parts[4] === 'revoke') {
        inv.status = 'REVOKED';
        inv.revokedAt = now.toISOString();
        audit(req, {
          actor: user,
          action: 'invitation.revoked',
          tenantId: org.id,
          targetType: 'INVITATION',
          targetId: inv.id,
        });
        return json(res, 200, invitationSummary(inv));
      }
      const account = accountByEmail(inv.email);
      if (account && !bindingAllows(account, org.id, inv.role)) {
        // F-006 AC-8: no rotation, no email.
        audit(req, {
          actor: user,
          action: 'invitation.resent',
          tenantId: org.id,
          targetType: 'INVITATION',
          targetId: inv.id,
          outcome: 'denied',
          errorCode: ACCOUNT_IN_OTHER_ORGANIZATION,
        });
        return problem(res, 409, ACCOUNT_IN_OTHER_ORGANIZATION, 'Conflict');
      }
      if (isMember(account, org.id, inv.role))
        return problem(res, 409, 'invitation.alreadyMember', 'Conflict');
      const token = newToken(); // rotates: the old link dies
      inv.tokenHash = sha256(token);
      inv.expiresAt = new Date(now.getTime() + INVITATION_VALIDITY).toISOString();
      inv.sentCount++;
      inv.lastSentAt = now.toISOString();
      inv.accountEmailSentAt = null;
      audit(req, {
        actor: user,
        action: 'invitation.resent',
        tenantId: org.id,
        targetType: 'INVITATION',
        targetId: inv.id,
      });
      return json(res, 200, issue(inv, token));
    }
  }
  return problem(res, 404, 'request.invalid', 'Not Found');
}

/** Public `/api/v1/invitations/{token}` and `/account` (no bearer). */
async function handlePublicInvitation(req, res, token, action) {
  const inv = findByToken(token);
  if (!inv)
    return problem(res, 404, 'invitation.notFound', 'Not Found', {
      instance: '/api/v1/invitations/:token',
    });
  const org = state.organizations.get(inv.organizationId);
  const status = computedStatus(inv);
  const orgAvailable = org && ['TRIAL', 'ACTIVE'].includes(org.status);
  const previewState =
    status === 'PENDING' ? (orgAvailable ? 'VALID' : 'ORGANIZATION_UNAVAILABLE') : status;

  if (action === undefined) {
    return json(res, 200, {
      state: previewState,
      role: inv.role,
      language: inv.language,
      organization:
        previewState === 'VALID'
          ? { legalNameFr: org.legalNameFr, legalNameAr: org.legalNameAr }
          : null,
      expiresAt: previewState === 'VALID' ? inv.expiresAt : null,
    });
  }

  // POST .../account
  const gone = {
    EXPIRED: 'invitation.expired',
    ACCEPTED: 'invitation.alreadyUsed',
    REVOKED: 'invitation.revoked',
  };
  if (gone[previewState]) return problem(res, 410, gone[previewState], 'Gone');
  if (previewState !== 'VALID')
    return problem(res, 409, 'invitation.organizationUnavailable', 'Conflict');
  const since = inv.accountEmailSentAt ? Date.now() - Date.parse(inv.accountEmailSentAt) : Infinity;
  if (since < ACCOUNT_COOLDOWN_MS) {
    return problem(
      res,
      429,
      'request.rateLimited',
      'Too Many Requests',
      {},
      {
        'Retry-After': String(Math.ceil((ACCOUNT_COOLDOWN_MS - since) / 1000)),
      },
    );
  }
  inv.accountEmailSentAt = new Date().toISOString();
  audit(req, {
    action: 'invitation.accountRequested',
    tenantId: inv.organizationId,
    targetType: 'INVITATION',
    targetId: inv.id,
    platformScope: false,
  });
  res.writeHead(202).end();
}

/** `POST /api/v1/invitations/{token}/accept` (authenticated, AC-3/AC-4). */
function acceptInvitation(req, res, token, { user }) {
  const inv = findByToken(token);
  if (!inv) return problem(res, 404, 'invitation.notFound', 'Not Found');
  const org = state.organizations.get(inv.organizationId);
  const fail = (status, code, outcome = 'error') => {
    audit(req, {
      actor: user,
      action: 'invitation.accepted',
      tenantId: inv.organizationId,
      targetType: 'INVITATION',
      targetId: inv.id,
      outcome,
      errorCode: code,
      platformScope: false,
    });
    return problem(res, status, code, 'Error');
  };
  if (inv.status === 'REVOKED') return fail(410, 'invitation.revoked');
  if (inv.status === 'ACCEPTED') {
    if (inv.acceptedBy === user.id)
      return json(res, 200, { organizationId: inv.organizationId, role: inv.role });
    return fail(410, 'invitation.alreadyUsed');
  }
  if (computedStatus(inv) === 'EXPIRED') return fail(410, 'invitation.expired');
  if (!org || !['TRIAL', 'ACTIVE'].includes(org.status))
    return fail(409, 'invitation.organizationUnavailable');
  if (user.username.toLowerCase() !== inv.email)
    return fail(403, 'invitation.emailMismatch', 'denied');
  // F-107 AC-19: the sender may no longer give this access.
  if (inv.role !== 'OWNER' && !acceptStaffInvitation.allowed(inv))
    return fail(409, 'invitation.noLongerValid', 'denied');
  // F-006 AC-6: nothing written, the invitation stays PENDING.
  if (!bindingAllows(user, inv.organizationId, inv.role))
    return fail(409, ACCOUNT_IN_OTHER_ORGANIZATION, 'denied');
  if (inv.role !== 'OWNER') acceptStaffInvitation(user, inv);
  else if (
    !user.memberships.some((m) => m.tenantId === inv.organizationId && m.role === inv.role)
  ) {
    user.memberships.push({ tenantId: inv.organizationId, role: inv.role });
  }
  inv.status = 'ACCEPTED';
  inv.acceptedAt = new Date().toISOString();
  inv.acceptedBy = user.id;
  audit(req, {
    actor: user,
    action: 'invitation.accepted',
    tenantId: inv.organizationId,
    targetType: 'INVITATION',
    targetId: inv.id,
    platformScope: false,
  });
  return json(res, 200, { organizationId: inv.organizationId, role: inv.role });
}

const INVITATION_PATH = /^\/api\/v1\/invitations\/([^/]+)(?:\/(account|accept))?$/;

/** Returns true when the request was handled. */
export async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  if (!url.pathname.startsWith('/api/v1/')) return false;

  if (route === 'GET /api/v1/system/info') {
    json(res, 200, {
      name: 'myschool-backend',
      version: '9.9.9-e2e',
      buildTime: '2026-12-05T00:00:00Z',
    });
    return true;
  }

  const invitationPath = INVITATION_PATH.exec(url.pathname);
  if (invitationPath) {
    const [, token, action] = invitationPath;
    const masked = `${req.method} /api/v1/invitations/:token${action ? `/${action}` : ''}`;
    const forced = state.failures.get(masked);
    if (forced) return (problem(res, forced.status, forced.code, 'Forced by stub'), true);
    if ((req.method === 'GET' && !action) || (req.method === 'POST' && action === 'account')) {
      await handlePublicInvitation(req, res, token, action);
      return true;
    }
    if (req.method === 'POST' && action === 'accept') {
      const auth = await authenticate(req);
      if (!auth) return (problem(res, 401, 'auth.unauthenticated', 'Unauthorized'), true);
      acceptInvitation(req, res, token, auth);
      return true;
    }
  }

  const auth = await authenticate(req);
  if (!auth) return (problem(res, 401, 'auth.unauthenticated', 'Unauthorized'), true);

  const forced = state.failures.get(route);
  if (forced) return (problem(res, forced.status, forced.code, 'Forced by stub'), true);

  if (url.pathname.startsWith('/api/v1/platform/')) {
    await handlePlatform(req, res, url, auth);
    return true;
  }

  // F-101: organization profile, catalog, establishments, academic structure, setup progress.
  if (await handleStaff(req, res, url, auth)) return true;
  if (await handleSubjects(req, res, url, auth, teacherView)) return true;
  if (await handleTeaching(req, res, url, auth)) return true;
  if (await handleEnrollments(req, res, url, auth)) return true;
  if (await handleFeePlans(req, res, url, auth)) return true;
  if (await handleStudentFees(req, res, url, auth)) return true;
  if (await handleTracking(req, res, url, auth)) return true;
  if (await handleOpeningBalances(req, res, url, auth)) return true;
  if (await handlePayments(req, res, url, auth)) return true;
  if (await handleStudentImports(req, res, url, auth)) return true;
  if (await handleSetup(req, res, url, auth)) return true;

  // F-102: students, families, guardians, phone lookup, history, matricule numbering.
  if (await handleStudents(req, res, url, auth)) return true;

  if (route === 'GET /api/v1/me') {
    json(res, 200, currentUser(auth));
    return true;
  }

  if (route === 'POST /api/v1/me/active-tenant') {
    const body = await readJson(req);
    if (!body || typeof body.organizationId !== 'string' || !UUID.test(body.organizationId)) {
      return (problem(res, 400, 'request.invalid', 'Bad Request'), true);
    }
    if (!auth.user.memberships.some((m) => m.tenantId === body.organizationId)) {
      return (problem(res, 403, 'tenant.forbidden', 'Forbidden'), true);
    }
    if (state.organizations.get(body.organizationId)?.status === 'ARCHIVED') {
      return (problem(res, 403, 'organization.archived', 'Forbidden'), true);
    }
    auth.user.activeTenantId = body.organizationId; // the "Keycloak user attribute"
    res.writeHead(204).end();
    return true;
  }

  if (route === 'PUT /api/v1/me/preferred-locale') {
    const body = await readJson(req);
    if (!body || !['fr', 'ar'].includes(body.locale)) {
      return (problem(res, 400, 'request.invalid', 'Bad Request'), true);
    }
    auth.user.locale = body.locale;
    res.writeHead(204).end();
    return true;
  }

  problem(res, 404, 'request.invalid', 'Not Found');
  return true;
}
