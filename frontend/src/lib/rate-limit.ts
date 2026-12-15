import 'server-only';

/**
 * In-memory sliding-window rate limiter keyed by client IP (F-004 §6.6, BFF layer). Per Next
 * instance: good enough to slow down token guessing and email flooding from one address; the
 * backend adds its own per-invitation and global limits.
 */
export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export type RateLimiter = {
  check(key: string, now?: number): RateLimitResult;
  reset(): void;
};

/** Upper bound of tracked keys, so a flood of spoofed addresses cannot exhaust memory. */
const MAX_KEYS = 10_000;

export function createRateLimiter(options: { limit: number; windowMs: number }): RateLimiter {
  const hits = new Map<string, number[]>();

  return {
    check(key, now = Date.now()) {
      const since = now - options.windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > since);
      if (recent.length >= options.limit) {
        hits.set(key, recent);
        const retryAfterMs = recent[0] + options.windowMs - now;
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
      }
      recent.push(now);
      // Re-insert so Map order is "least recently used first" for eviction.
      hits.delete(key);
      hits.set(key, recent);
      if (hits.size > MAX_KEYS) {
        const oldest = hits.keys().next().value;
        if (oldest !== undefined) hits.delete(oldest);
      }
      return { allowed: true };
    },
    reset() {
      hits.clear();
    },
  };
}

/**
 * Client IP, never logged (personal data). The leftmost `X-Forwarded-For` entries are client
 * controlled, so we count from the right: each trusted proxy appends the address it saw, and
 * `TRUSTED_PROXY_HOPS` (default 1: the nearest proxy, or Next itself) says how many entries from
 * the right to go back. `X-Real-IP` is client controlled unless an edge overwrites it, so it is
 * ignored.
 */
export function clientIp(headers: Headers, trustedHops = trustedProxyHops()): string {
  const entries = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) return 'unknown';
  return entries[Math.max(0, entries.length - trustedHops)];
}

function trustedProxyHops(): number {
  return limitFromEnv('TRUSTED_PROXY_HOPS', 1);
}

function limitFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

let previewLimiter: RateLimiter | undefined;
let accountLimiter: RateLimiter | undefined;

/** Public invitation preview page: 30 requests per minute and IP (override: env, e2e only). */
export function invitationPreviewLimiter(): RateLimiter {
  previewLimiter ??= createRateLimiter({
    limit: limitFromEnv('INVITATION_PREVIEW_RATE_LIMIT', 30),
    windowMs: 60_000,
  });
  return previewLimiter;
}

/** "Create my account" action: 5 requests per minute and IP. */
export function invitationAccountLimiter(): RateLimiter {
  accountLimiter ??= createRateLimiter({
    limit: limitFromEnv('INVITATION_ACCOUNT_RATE_LIMIT', 5),
    windowMs: 60_000,
  });
  return accountLimiter;
}
