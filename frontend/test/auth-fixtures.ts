// Shared fixtures for BFF auth tests (server modules, `@vitest-environment node`).
import { vi } from 'vitest';
import { EncryptJWT, SignJWT } from 'jose';

export const TEST_KEY_B64 = Buffer.from('test-only-session-key-0123456789').toString('base64url');
export const OLD_KEY_B64 = Buffer.from('old-test-only-session-key-987654').toString('base64url');
export const TEST_KEY = new Uint8Array(Buffer.from(TEST_KEY_B64, 'base64url'));

export const ISSUER = 'http://localhost:4010/realms/myschool';
export const APP_URL = 'http://localhost:3000';
export const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
export const ORG_B = '0193b1c2-7a00-7000-8000-00000000000b';

export function stubAuthEnv(overrides: Record<string, string> = {}) {
  const env: Record<string, string> = {
    APP_URL,
    BACKEND_URL: 'http://backend.test',
    KEYCLOAK_ISSUER: ISSUER,
    KEYCLOAK_CLIENT_ID: 'myschool-web',
    KEYCLOAK_CLIENT_SECRET: 'test-secret',
    SESSION_SECRET: TEST_KEY_B64,
    ...overrides,
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
}

export const SERVER_METADATA = {
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/protocol/openid-connect/auth`,
  token_endpoint: `${ISSUER}/protocol/openid-connect/token`,
  end_session_endpoint: `${ISSUER}/protocol/openid-connect/logout`,
  jwks_uri: `${ISSUER}/protocol/openid-connect/certs`,
};

/** Unsigned-looking JWT good enough for `decodeJwt` (the BFF never verifies it). */
export async function fakeAccessToken(claims: Record<string, unknown>, ttlSeconds = 300) {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user-1')
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
    .sign(new TextEncoder().encode('not-a-real-signing-key-not-a-real'));
}

export async function makeSession(overrides: Partial<Record<string, unknown>> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    sub: 'user-1',
    accessToken: await fakeAccessToken({ tenant_id: ORG_A }),
    accessTokenExpiresAt: now + 300,
    refreshToken: 'refresh-1',
    refreshTokenExpiresAt: now + 28_800,
    idToken: 'id-token-1',
    activeTenantId: ORG_A as string | null,
    ...overrides,
  };
}

/** Seals with an arbitrary key (tests for rotation/tamper). */
export async function sealWith(payload: Record<string, unknown>, key: Uint8Array, ttl = 3600) {
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .encrypt(key);
}

/** In-memory cookie jar with the subset of Next's cookie API we use. */
export class MemoryJar {
  readonly store = new Map<string, string>();
  readonly writes: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
  constructor(initial: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(initial)) this.store.set(k, v);
  }
  get(name: string) {
    const value = this.store.get(name);
    return value === undefined ? undefined : { name, value };
  }
  set(name: string, value: string, options: Record<string, unknown> = {}) {
    this.writes.push({ name, value, options });
    if (options.maxAge === 0) this.store.delete(name);
    else this.store.set(name, value);
  }
}
