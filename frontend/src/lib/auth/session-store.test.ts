// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { makeSession, MemoryJar, TEST_KEY } from '../../../test/auth-fixtures';
import { sealSession } from './session';
import {
  CHUNK_SIZE,
  chunkCookies,
  CookieSessionStore,
  readChunked,
  SESSION_COOKIE,
} from './session-store';

describe('CookieSessionStore (AC-16)', () => {
  it('writes __Host- cookies: HttpOnly, Secure, SameSite=Lax, Path=/, Max-Age = session lifetime', async () => {
    const jar = new MemoryJar();
    const store = new CookieSessionStore(jar, jar, [TEST_KEY]);
    await store.set(await makeSession());

    expect(jar.writes.length).toBeGreaterThan(0);
    for (const write of jar.writes) {
      expect(write.name.startsWith('__Host-myschool_session')).toBe(true);
      expect(write.options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
      expect(write.options).not.toHaveProperty('domain');
      expect(write.options.maxAge).toBeGreaterThan(28_000);
      expect(write.options.maxAge).toBeLessThanOrEqual(43_200);
    }
  });

  it('chunks a realistic (~4.5 KB) session into __Host-myschool_session.0..n and reads it back', async () => {
    const big = 'x'.repeat(1500);
    const session = await makeSession({ idToken: `id.${big}`, refreshToken: `rt.${big}` });
    const jar = new MemoryJar();
    const store = new CookieSessionStore(jar, jar, [TEST_KEY]);
    await store.set(session);

    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    expect(jar.get(`${SESSION_COOKIE}.0`)?.value.length).toBe(CHUNK_SIZE);
    expect(jar.get(`${SESSION_COOKIE}.1`)).toBeDefined();
    await expect(new CookieSessionStore(jar, null, [TEST_KEY]).get()).resolves.toEqual(session);
  });

  it('removes stale chunks when the value shrinks back to one cookie', async () => {
    const sealed = await sealSession(await makeSession(), [TEST_KEY]);
    const jar = new MemoryJar({ [`${SESSION_COOKIE}.0`]: 'a', [`${SESSION_COOKIE}.1`]: 'b' });
    const cookies = chunkCookies(SESSION_COOKIE, sealed, jar);

    expect(cookies.filter((c) => !c.deleted).map((c) => c.name)).toEqual([SESSION_COOKIE]);
    expect(cookies.filter((c) => c.deleted).map((c) => c.name)).toEqual([
      `${SESSION_COOKIE}.0`,
      `${SESSION_COOKIE}.1`,
    ]);
  });

  it('destroy() expires every chunk with the same __Host- attributes', async () => {
    const jar = new MemoryJar({ [`${SESSION_COOKIE}.0`]: 'a', [`${SESSION_COOKIE}.1`]: 'b' });
    await new CookieSessionStore(jar, jar, [TEST_KEY]).destroy();

    expect(jar.writes.map((w) => w.name)).toEqual([
      SESSION_COOKIE,
      `${SESSION_COOKIE}.0`,
      `${SESSION_COOKIE}.1`,
    ]);
    for (const write of jar.writes) {
      expect(write.options).toMatchObject({ maxAge: 0, secure: true, path: '/', httpOnly: true });
    }
    expect(readChunked(jar, SESSION_COOKIE)).toBeUndefined();
  });

  it('returns null without cookies and refuses writes when read-only', async () => {
    const store = new CookieSessionStore(new MemoryJar(), null, [TEST_KEY]);
    await expect(store.get()).resolves.toBeNull();
    await expect(store.set(await makeSession())).rejects.toThrow('read-only');
  });
});
