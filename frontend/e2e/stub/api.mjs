// Stub of the Spring API (contract-shaped, docs/api/openapi.yaml). It verifies the bearer token
// issued by oidc.mjs and derives user + tenant from it, like the real resource server.
import { jwtVerify } from 'jose';
import { ORGANIZATIONS, state } from './data.mjs';
import { ISSUER, publicKey } from './oidc.mjs';

function json(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(JSON.stringify(body));
}

function problem(res, status, code, title) {
  json(res, status, { type: 'about:blank', title, status, code }, 'application/problem+json');
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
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

function currentUser({ user, tenantId }) {
  const roles = user.memberships.filter((m) => m.tenantId === tenantId).map((m) => m.role);
  const orgIds = [...new Set(user.memberships.map((m) => m.tenantId))];
  return {
    user: {
      id: user.id,
      displayName: user.name,
      email: user.username,
      preferredLocale: user.locale,
      platformAdmin: user.platformAdmin,
    },
    activeTenant: roles.length > 0 ? ORGANIZATIONS[tenantId] : null,
    roles: [...new Set(roles)],
    organizations: orgIds
      .map((id) => ORGANIZATIONS[id])
      .sort((a, b) => a.legalNameFr.localeCompare(b.legalNameFr, 'fr')),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const auth = await authenticate(req);
  if (!auth) return (problem(res, 401, 'auth.unauthenticated', 'Unauthorized'), true);

  const forced = state.failures.get(route);
  if (forced) return (problem(res, forced.status, forced.code, 'Forced by stub'), true);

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
