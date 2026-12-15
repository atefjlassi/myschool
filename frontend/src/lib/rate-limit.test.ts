// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientIp, createRateLimiter } from './rate-limit';

describe('rate-limit (F-004 §6.6, BFF per-IP limit)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('allows `limit` hits per sliding window, then answers the wait in seconds', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
    const t0 = 1_000_000;
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 1_000).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 2_000).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 3_000)).toEqual({ allowed: false, retryAfterSeconds: 57 });
    // Another address has its own window.
    expect(limiter.check('5.6.7.8', t0 + 3_000).allowed).toBe(true);
    // The first hit leaves the window after 60 s: one more is allowed.
    expect(limiter.check('1.2.3.4', t0 + 60_001).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 60_002).allowed).toBe(false);
  });

  it('refused hits do not extend the window', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10_000 });
    expect(limiter.check('ip', 0).allowed).toBe(true);
    for (let t = 1_000; t < 10_000; t += 1_000) expect(limiter.check('ip', t).allowed).toBe(false);
    expect(limiter.check('ip', 10_001).allowed).toBe(true);
  });

  it('reset() forgets every key', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.check('ip', 0);
    limiter.reset();
    expect(limiter.check('ip', 1).allowed).toBe(true);
  });

  it('clientIp: counts trusted hops from the right, ignores X-Real-IP, else "unknown"', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 10.0.0.1 , 172.16.0.1' }), 1)).toBe(
      '172.16.0.1',
    );
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.0.0.1, 172.16.0.1' }), 2)).toBe(
      '10.0.0.1',
    );
    expect(clientIp(new Headers({ 'x-forwarded-for': '172.16.0.1' }), 3)).toBe('172.16.0.1');
    expect(clientIp(new Headers({ 'x-real-ip': '10.0.0.2' }), 1)).toBe('unknown');
    expect(clientIp(new Headers())).toBe('unknown');
  });

  it('clientIp: a spoofed leftmost X-Forwarded-For entry does not change the key', () => {
    const real = '203.0.113.7';
    const keys = ['1.2.3.4', '5.6.7.8', '9.9.9.9'].map((spoofed) =>
      clientIp(new Headers({ 'x-forwarded-for': `${spoofed}, ${real}` }), 1),
    );
    expect(new Set(keys)).toEqual(new Set([real]));
  });

  it('limits come from the environment when set (e2e), with the designed defaults', async () => {
    vi.resetModules();
    const defaults = await import('./rate-limit');
    const preview = defaults.invitationPreviewLimiter();
    for (let i = 0; i < 30; i++) expect(preview.check('x', 1).allowed).toBe(true);
    expect(preview.check('x', 1).allowed).toBe(false);
    const account = defaults.invitationAccountLimiter();
    for (let i = 0; i < 5; i++) expect(account.check('x', 1).allowed).toBe(true);
    expect(account.check('x', 1).allowed).toBe(false);

    vi.resetModules();
    vi.stubEnv('INVITATION_ACCOUNT_RATE_LIMIT', '2');
    const configured = await import('./rate-limit');
    const limited = configured.invitationAccountLimiter();
    expect(limited.check('y', 1).allowed).toBe(true);
    expect(limited.check('y', 1).allowed).toBe(true);
    expect(limited.check('y', 1).allowed).toBe(false);
  });
});
