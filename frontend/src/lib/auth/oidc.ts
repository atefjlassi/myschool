import 'server-only';
import * as client from 'openid-client';
import { type AuthEnv, isLocalHttp } from './env';
import { type AuthTransaction, type Session, nowSeconds, SESSION_MAX_AGE_SECONDS } from './session';
import { accessTokenClaims } from './token-claims';

/** OIDC relying party for Keycloak (ADR-0008): openid-client v6, confidential client + PKCE S256. */

export const CALLBACK_PATH = '/auth/callback';
const SCOPE = 'openid profile email';

let discovered: { key: string; config: Promise<client.Configuration> } | undefined;

/** Discovery is memoised per issuer/client; a failed discovery is retried on the next call. */
export function oidcConfig(env: AuthEnv): Promise<client.Configuration> {
  const key = `${env.issuer.href}|${env.clientId}`;
  if (discovered?.key === key) return discovered.config;
  const config = client
    .discovery(
      env.issuer,
      env.clientId,
      env.clientSecret,
      undefined,
      // Plain http only for a localhost issuer (dev, e2e); env.ts rejects any other http issuer.
      isLocalHttp(env.issuer) ? { execute: [client.allowInsecureRequests] } : undefined,
    )
    .catch((e: unknown) => {
      discovered = undefined;
      throw e;
    });
  discovered = { key, config };
  return config;
}

/** Test hook: forget the memoised discovery. */
export function resetOidcConfig(): void {
  discovered = undefined;
}

export async function startLogin(
  env: AuthEnv,
  options: { returnTo: string | null; locale: string | null },
): Promise<{ url: URL; transaction: AuthTransaction }> {
  const config = await oidcConfig(env);
  const codeVerifier = client.randomPKCECodeVerifier();
  const transaction: AuthTransaction = {
    state: client.randomState(),
    nonce: client.randomNonce(),
    codeVerifier,
    returnTo: options.returnTo,
    locale: options.locale,
  };
  const params: Record<string, string> = {
    redirect_uri: env.appUrl + CALLBACK_PATH,
    scope: SCOPE,
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    state: transaction.state,
    nonce: transaction.nonce,
  };
  if (options.locale) params.ui_locales = options.locale;
  return { url: client.buildAuthorizationUrl(config, params), transaction };
}

type Tokens = client.TokenEndpointResponse & client.TokenEndpointResponseHelpers;

function toSession(tokens: Tokens, previous?: Session): Session {
  const now = nowSeconds();
  const { exp, tenantId } = accessTokenClaims(tokens.access_token);
  const refreshExpiresIn = tokens['refresh_expires_in'];
  const sub = tokens.claims()?.sub ?? previous?.sub;
  const refreshToken = tokens.refresh_token ?? previous?.refreshToken;
  const idToken = tokens.id_token ?? previous?.idToken;
  if (!sub || !refreshToken || !idToken) {
    throw new Error('Token response is missing sub, refresh_token or id_token');
  }
  return {
    sub,
    accessToken: tokens.access_token,
    accessTokenExpiresAt: exp ?? now + (tokens.expires_in ?? 60),
    refreshToken,
    refreshTokenExpiresAt:
      typeof refreshExpiresIn === 'number' && refreshExpiresIn > 0
        ? now + refreshExpiresIn
        : (previous?.refreshTokenExpiresAt ?? now + SESSION_MAX_AGE_SECONDS),
    idToken,
    activeTenantId: tenantId,
  };
}

/**
 * Code grant with state, nonce and PKCE checks. `callbackUrl` is rebuilt on APP_URL.
 * `idTokenLocale` is the validated ID-token `locale` claim (Keycloak's stored user locale, F-007
 * §4), raw and unchecked: the caller allow-lists it. It is not kept in the session.
 */
export async function completeLogin(
  env: AuthEnv,
  callbackUrl: URL,
  transaction: AuthTransaction,
): Promise<{ session: Session; idTokenLocale: unknown }> {
  const config = await oidcConfig(env);
  const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: transaction.codeVerifier,
    expectedState: transaction.state,
    expectedNonce: transaction.nonce,
    idTokenExpected: true,
  });
  return { session: toSession(tokens), idTokenLocale: tokens.claims()?.locale };
}

/** Refresh grant. `activeTenantId` of the result is the new token's `tenant_id` claim. */
export async function refreshSession(env: AuthEnv, session: Session): Promise<Session> {
  const config = await oidcConfig(env);
  const tokens = await client.refreshTokenGrant(config, session.refreshToken);
  return toSession(tokens, session);
}

/** RP-initiated logout URL (id_token_hint: no Keycloak confirmation page). */
export async function endSessionUrl(env: AuthEnv, idToken: string | undefined): Promise<URL> {
  const config = await oidcConfig(env);
  const params: Record<string, string> = { post_logout_redirect_uri: env.appUrl + '/' };
  if (idToken) params.id_token_hint = idToken;
  else params.client_id = env.clientId;
  return client.buildEndSessionUrl(config, params);
}

/** The refresh token is revoked/expired (Keycloak answers 400 invalid_grant). */
export function isInvalidGrant(error: unknown): boolean {
  return error instanceof client.ResponseBodyError && error.error === 'invalid_grant';
}
