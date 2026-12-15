import 'server-only';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { z } from 'zod';

/** BFF session (ADR-0008, F-002 §8.2). Times are epoch seconds. Lives only in an encrypted cookie. */
export const sessionSchema = z.object({
  sub: z.string().min(1),
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.number().int(),
  refreshToken: z.string().min(1),
  refreshTokenExpiresAt: z.number().int(),
  idToken: z.string().min(1),
  activeTenantId: z.string().nullable(),
});

export type Session = z.infer<typeof sessionSchema>;

/** Login transaction kept between /auth/login and /auth/callback (10 min). */
export const authTransactionSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  returnTo: z.string().nullable(),
  locale: z.string().nullable(),
});

export type AuthTransaction = z.infer<typeof authTransactionSchema>;

/** Hard cap of a session: Keycloak SSO max lifespan (12 h, Decision 1). */
export const SESSION_MAX_AGE_SECONDS = 43_200;

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** Encrypts `payload` as a JWE (dir + A256GCM) with the first key. */
export async function seal(
  payload: Record<string, unknown>,
  keys: Uint8Array[],
  ttlSeconds: number,
): Promise<string> {
  if (keys.length === 0) throw new Error('No session key configured');
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(nowSeconds() + Math.max(1, Math.floor(ttlSeconds)))
    .encrypt(keys[0]);
}

/**
 * Decrypts with each key in turn (rotation). Tampered, expired, undecryptable or malformed values
 * yield `null`: they count as "no session", never as an error.
 */
export async function unseal<T>(
  token: string | undefined,
  keys: Uint8Array[],
  shape: z.ZodType<T>,
): Promise<T | null> {
  if (!token) return null;
  for (const key of keys) {
    try {
      const { payload } = await jwtDecrypt(token, key, {
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      });
      const parsed = shape.safeParse(payload);
      return parsed.success ? parsed.data : null;
    } catch {
      // Try the next key.
    }
  }
  return null;
}

export function sealSession(session: Session, keys: Uint8Array[]): Promise<string> {
  return seal(sessionSchema.parse(session), keys, sessionTtl(session));
}

export async function unsealSession(
  token: string | undefined,
  keys: Uint8Array[],
): Promise<Session | null> {
  const session = await unseal(token, keys, sessionSchema);
  if (!session || session.refreshTokenExpiresAt <= nowSeconds()) return null;
  return session;
}

/** Cookie/JWE lifetime: the refresh-token lifetime, capped at the SSO max (ADR-0008). */
export function sessionTtl(session: Session): number {
  return Math.max(
    0,
    Math.min(SESSION_MAX_AGE_SECONDS, session.refreshTokenExpiresAt - nowSeconds()),
  );
}
