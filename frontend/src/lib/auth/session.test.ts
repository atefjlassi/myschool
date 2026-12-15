// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeSession, OLD_KEY_B64, sealWith, TEST_KEY } from '../../../test/auth-fixtures';
import { sealSession, sessionTtl, unsealSession } from './session';

const OLD_KEY = new Uint8Array(Buffer.from(OLD_KEY_B64, 'base64url'));

describe('session seal/unseal (AC-16, ADR-0008)', () => {
  afterEach(() => vi.useRealTimers());

  it('round-trips a session through a JWE (dir + A256GCM)', async () => {
    const session = await makeSession();
    const sealed = await sealSession(session, [TEST_KEY]);

    expect(sealed.split('.')).toHaveLength(5); // compact JWE
    const header = JSON.parse(Buffer.from(sealed.split('.')[0], 'base64url').toString());
    expect(header).toEqual({ alg: 'dir', enc: 'A256GCM' });
    expect(sealed).not.toContain(session.refreshToken);
    await expect(unsealSession(sealed, [TEST_KEY])).resolves.toEqual(session);
  });

  it('decrypts with an older key after rotation, encrypts with the first key', async () => {
    const session = await makeSession();
    const sealedWithOld = await sealSession(session, [OLD_KEY]);

    await expect(unsealSession(sealedWithOld, [TEST_KEY, OLD_KEY])).resolves.toEqual(session);
    const sealedNew = await sealSession(session, [TEST_KEY, OLD_KEY]);
    await expect(unsealSession(sealedNew, [TEST_KEY])).resolves.toEqual(session);
    await expect(unsealSession(sealedNew, [OLD_KEY])).resolves.toBeNull();
  });

  it('treats a tampered value as no session', async () => {
    const sealed = await sealSession(await makeSession(), [TEST_KEY]);
    const parts = sealed.split('.');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    ciphertext[0] ^= 0xff;
    parts[3] = ciphertext.toString('base64url');

    await expect(unsealSession(parts.join('.'), [TEST_KEY])).resolves.toBeNull();
    await expect(unsealSession('garbage', [TEST_KEY])).resolves.toBeNull();
    await expect(unsealSession(undefined, [TEST_KEY])).resolves.toBeNull();
  });

  it('treats an unknown key, a wrong shape or an expired JWE as no session', async () => {
    const session = await makeSession();
    await expect(
      unsealSession(await sealSession(session, [OLD_KEY]), [TEST_KEY]),
    ).resolves.toBeNull();
    await expect(
      unsealSession(await sealWith({ sub: 'x' }, TEST_KEY), [TEST_KEY]),
    ).resolves.toBeNull();
    await expect(
      unsealSession(await sealWith(session, TEST_KEY, -10), [TEST_KEY]),
    ).resolves.toBeNull();
  });

  it('treats a session whose refresh token expired as no session', async () => {
    const session = await makeSession({ refreshTokenExpiresAt: Math.floor(Date.now() / 1000) - 1 });
    await expect(unsealSession(await sealWith(session, TEST_KEY), [TEST_KEY])).resolves.toBeNull();
  });

  it('lives as long as the refresh token, capped at the 12 h SSO max', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect(sessionTtl(await makeSession({ refreshTokenExpiresAt: now + 600 }))).toBeCloseTo(
      600,
      -1,
    );
    expect(sessionTtl(await makeSession({ refreshTokenExpiresAt: now + 90_000 }))).toBe(43_200);
  });
});
