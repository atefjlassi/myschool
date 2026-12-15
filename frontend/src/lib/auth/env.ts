import 'server-only';
import { z } from 'zod';

/**
 * Server-only configuration of the BFF (F-002 §8.5). Never `NEXT_PUBLIC_*`: none of these values
 * may reach the browser. Parsed on every call (cheap) so a missing variable fails at request time,
 * not during `next build`, and tests can change the environment.
 */
const schema = z.object({
  APP_URL: z.url(),
  BACKEND_URL: z.url(),
  KEYCLOAK_ISSUER: z.url(),
  KEYCLOAK_CLIENT_ID: z.string().min(1),
  KEYCLOAK_CLIENT_SECRET: z.string().min(1),
  SESSION_SECRET: z.string().min(1),
});

export type AuthEnv = {
  appUrl: string;
  backendUrl: string;
  issuer: URL;
  clientId: string;
  clientSecret: string;
  /** First key encrypts, all keys decrypt (rotation). */
  sessionKeys: Uint8Array[];
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalHttp(url: URL): boolean {
  return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
}

function decodeKey(raw: string, index: number): Uint8Array {
  const key = Buffer.from(raw.trim(), 'base64url');
  if (key.length !== 32) {
    throw new Error(`SESSION_SECRET key #${index + 1} must be 32 bytes, base64url-encoded.`);
  }
  return new Uint8Array(key);
}

export function authEnv(): AuthEnv {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only: never echo values (secrets).
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))];
    throw new Error(
      `Invalid BFF environment: ${names.join(', ')}. See frontend/.env.example (server-only variables).`,
    );
  }
  const env = parsed.data;
  const issuer = new URL(env.KEYCLOAK_ISSUER);
  if (issuer.protocol !== 'https:' && !isLocalHttp(issuer)) {
    throw new Error('KEYCLOAK_ISSUER must use https (plain http is accepted for localhost only).');
  }
  return {
    appUrl: env.APP_URL.replace(/\/+$/, ''),
    backendUrl: env.BACKEND_URL.replace(/\/+$/, ''),
    issuer,
    clientId: env.KEYCLOAK_CLIENT_ID,
    clientSecret: env.KEYCLOAK_CLIENT_SECRET,
    sessionKeys: env.SESSION_SECRET.split(',')
      .filter((k) => k.trim() !== '')
      .map(decodeKey),
  };
}
