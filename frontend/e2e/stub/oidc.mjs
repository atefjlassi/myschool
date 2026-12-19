// Minimal OpenID provider standing in for Keycloak realm `myschool` in e2e (F-002 §8.7):
// discovery, an auth page listing the seed users, token (code + refresh, RS256), certs, logout.
// Enforces what the BFF must get right: client secret, redirect_uri, PKCE S256, state/nonce echo.
import { createHash, randomBytes } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { state } from './data.mjs';

const PORT = Number(process.env.STUB_PORT ?? 4010);
export const ISSUER = `http://localhost:${PORT}/realms/myschool`;
const CLIENT_ID = process.env.STUB_CLIENT_ID ?? 'myschool-web';
const CLIENT_SECRET = process.env.STUB_CLIENT_SECRET ?? 'e2e-only-client-secret';
const APP_URL = process.env.STUB_APP_URL ?? 'http://localhost:3100';
const REDIRECT_URI = `${APP_URL}/auth/callback`;
const SSO_IDLE = 28_800;
const OIDC = '/realms/myschool/protocol/openid-connect';

const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'stub-key', alg: 'RS256', use: 'sig' };
export { publicKey };

const now = () => Math.floor(Date.now() / 1000);
const random = () => randomBytes(24).toString('base64url');

async function sign(claims, ttl) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'stub-key', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(now() + ttl)
    .sign(privateKey);
}

async function issueTokens(user, { nonce, refreshToken } = {}) {
  const accessClaims = {
    sub: user.id,
    aud: ['myschool-api'],
    azp: CLIENT_ID,
    typ: 'Bearer',
    name: user.name,
    preferred_username: user.username,
    email: user.username,
    locale: user.locale,
    realm_access: { roles: user.platformAdmin ? ['PLATFORM_ADMIN'] : [] },
  };
  // Like the Keycloak mapper: tenant_id comes from the user's *current* attribute.
  if (user.activeTenantId) accessClaims.tenant_id = user.activeTenantId;
  const rt = refreshToken ?? random();
  state.refreshTokens.set(rt, { userId: user.id, revoked: false });
  // Keycloak's `profile` scope puts the stored `locale` in the ID token too (F-007 §4). In the stub it
  // always equals the app preference (PUT /me/preferred-locale writes both), so it is never a switch.
  const idClaims = {
    sub: user.id,
    aud: CLIENT_ID,
    azp: CLIENT_ID,
    name: user.name,
    locale: user.locale,
  };
  if (nonce) idClaims.nonce = nonce;
  const accessToken = await sign(accessClaims, state.accessTokenTtl);
  // Lets specs assert that no token ever reaches the browser (AC-16).
  state.stats.lastAccessToken = accessToken;
  state.stats.lastRefreshToken = rt;
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: state.accessTokenTtl,
    refresh_token: rt,
    refresh_expires_in: SSO_IDLE,
    id_token: await sign(idClaims, 300),
    scope: 'openid profile email',
  };
}

function json(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function oauthError(res, status, error, description) {
  json(res, status, { error, error_description: description });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function authPage(params) {
  const locale = params.get('ui_locales') === 'ar' ? 'ar' : 'fr';
  const hidden = ['redirect_uri', 'state', 'nonce', 'code_challenge']
    .map((k) => `<input type="hidden" name="${k}" value="${escapeHtml(params.get(k) ?? '')}">`)
    .join('');
  const buttons = [...state.users.values()]
    .map(
      (u) =>
        `<li><form method="post" action="${OIDC}/auth">${hidden}` +
        `<input type="hidden" name="user" value="${u.id}">` +
        `<button type="submit">${escapeHtml(u.username)}</button></form></li>`,
    )
    .join('');
  return `<!doctype html><html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><head>
<meta charset="utf-8"><title>Stub Keycloak login</title></head><body>
<h1 id="stub-login">Stub Keycloak login</h1><p data-testid="ui-locales">${locale}</p>
<ul>${buttons}</ul></body></html>`;
}

async function readForm(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return new URLSearchParams(body);
}

function clientAuthenticated(req, form) {
  const basic = req.headers.authorization;
  if (basic?.startsWith('Basic ')) {
    const [id, secret] = Buffer.from(basic.slice(6), 'base64')
      .toString()
      .split(':')
      .map(decodeURIComponent);
    return id === CLIENT_ID && secret === CLIENT_SECRET;
  }
  return form.get('client_id') === CLIENT_ID && form.get('client_secret') === CLIENT_SECRET;
}

/** Returns true when the request was handled. */
export async function handleOidc(req, res, url) {
  const path = url.pathname;

  if (req.method === 'GET' && path === '/realms/myschool/.well-known/openid-configuration') {
    json(res, 200, {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/protocol/openid-connect/auth`,
      token_endpoint: `${ISSUER}/protocol/openid-connect/token`,
      jwks_uri: `${ISSUER}/protocol/openid-connect/certs`,
      end_session_endpoint: `${ISSUER}/protocol/openid-connect/logout`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      scopes_supported: ['openid', 'profile', 'email'],
    });
    return true;
  }

  if (req.method === 'GET' && path === `${OIDC}/certs`) {
    json(res, 200, { keys: [jwk] });
    return true;
  }

  if (req.method === 'GET' && path === `${OIDC}/auth`) {
    const p = url.searchParams;
    const problems = [];
    if (p.get('client_id') !== CLIENT_ID) problems.push('client_id');
    if (p.get('response_type') !== 'code') problems.push('response_type');
    if (p.get('redirect_uri') !== REDIRECT_URI) problems.push('redirect_uri');
    if (p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge'))
      problems.push('pkce');
    if (!p.get('state') || !p.get('nonce')) problems.push('state/nonce');
    if (!(p.get('scope') ?? '').split(' ').includes('openid')) problems.push('scope');
    if (problems.length) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end(`Invalid authorization request: ${problems.join(', ')}`);
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(authPage(p));
    return true;
  }

  if (req.method === 'POST' && path === `${OIDC}/auth`) {
    const form = await readForm(req);
    const user = state.users.get(form.get('user'));
    if (!user || form.get('redirect_uri') !== REDIRECT_URI) {
      res.writeHead(400).end('unknown user or redirect_uri');
      return true;
    }
    const code = random();
    state.codes.set(code, {
      userId: user.id,
      nonce: form.get('nonce'),
      codeChallenge: form.get('code_challenge'),
      redirectUri: form.get('redirect_uri'),
      expiresAt: now() + 60,
    });
    const target = new URL(REDIRECT_URI);
    target.searchParams.set('code', code);
    target.searchParams.set('state', form.get('state') ?? '');
    res.writeHead(302, { Location: target.href });
    res.end();
    return true;
  }

  if (req.method === 'POST' && path === `${OIDC}/token`) {
    const form = await readForm(req);
    if (!clientAuthenticated(req, form))
      return (oauthError(res, 401, 'invalid_client', 'bad client'), true);

    if (form.get('grant_type') === 'authorization_code') {
      const entry = state.codes.get(form.get('code') ?? '');
      state.codes.delete(form.get('code') ?? '');
      if (!entry || entry.expiresAt < now())
        return (oauthError(res, 400, 'invalid_grant', 'code'), true);
      if (form.get('redirect_uri') !== entry.redirectUri) {
        return (oauthError(res, 400, 'invalid_grant', 'redirect_uri'), true);
      }
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (challenge !== entry.codeChallenge)
        return (oauthError(res, 400, 'invalid_grant', 'PKCE'), true);
      json(res, 200, await issueTokens(state.users.get(entry.userId), { nonce: entry.nonce }));
      return true;
    }

    if (form.get('grant_type') === 'refresh_token') {
      state.stats.refreshGrants++;
      const rt = form.get('refresh_token') ?? '';
      const entry = state.refreshTokens.get(rt);
      if (!entry || entry.revoked)
        return (oauthError(res, 400, 'invalid_grant', 'Token is not active'), true);
      // revokeRefreshToken=false in the realm: the same refresh token stays valid.
      json(res, 200, await issueTokens(state.users.get(entry.userId), { refreshToken: rt }));
      return true;
    }

    oauthError(res, 400, 'unsupported_grant_type', form.get('grant_type') ?? '');
    return true;
  }

  if (req.method === 'GET' && path === `${OIDC}/logout`) {
    const redirect = url.searchParams.get('post_logout_redirect_uri');
    state.stats.logouts++;
    state.stats.lastLogout = {
      idTokenHint: Boolean(url.searchParams.get('id_token_hint')),
      postLogoutRedirectUri: redirect,
    };
    // End the "SSO session": every refresh token is revoked.
    for (const entry of state.refreshTokens.values()) entry.revoked = true;
    if (redirect !== `${APP_URL}/`) {
      res.writeHead(400).end('invalid post_logout_redirect_uri');
      return true;
    }
    res.writeHead(302, { Location: redirect });
    res.end();
    return true;
  }

  return false;
}
