import 'server-only';
import { type Session, sealSession, sessionTtl, unsealSession } from './session';

export const SESSION_COOKIE = '__Host-myschool_session';
export const AUTH_COOKIE = '__Host-myschool_auth';
/** Max bytes per cookie value; browsers cap a cookie (name + value + attributes) at ~4096. */
export const CHUNK_SIZE = 3800;
/** Upper bound of chunks we read/clean, so a hostile Cookie header cannot make us loop. */
const MAX_CHUNKS = 8;

export type CookieOptions = {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
};

/**
 * `__Host-` cookies must be Secure, Path=/ and have no Domain (otherwise browsers reject them,
 * including deletions). Browsers treat http://localhost as secure, so this works in dev and e2e.
 */
export function cookieOptions(maxAge: number): CookieOptions {
  return { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge };
}

/** What we need from Next's cookie APIs (`cookies()`, `request.cookies`, `response.cookies`). */
export interface CookieReader {
  get(name: string): { value: string } | undefined;
}
export interface CookieWriter {
  set(name: string, value: string, options: CookieOptions): unknown;
}

/** Session storage behind an interface so a server-side store (Redis) can replace it (ADR-0008). */
export interface SessionStore {
  get(): Promise<Session | null>;
  set(session: Session): Promise<void>;
  destroy(): Promise<void>;
}

/** Reads a possibly chunked value: `name` alone, or `name.0`, `name.1`, ... */
export function readChunked(reader: CookieReader, name: string): string | undefined {
  const single = reader.get(name)?.value;
  if (single) return single;
  let value = '';
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const part = reader.get(`${name}.${i}`)?.value;
    if (!part) break;
    value += part;
  }
  return value || undefined;
}

/** Splits `value` into cookies; returns the cookies to set, including deletions of stale chunks. */
export function chunkCookies(
  name: string,
  value: string,
  existing: CookieReader,
): Array<{ name: string; value: string; deleted: boolean }> {
  const out: Array<{ name: string; value: string; deleted: boolean }> = [];
  if (value.length <= CHUNK_SIZE) {
    out.push({ name, value, deleted: false });
    for (let i = 0; i < MAX_CHUNKS; i++) {
      if (existing.get(`${name}.${i}`))
        out.push({ name: `${name}.${i}`, value: '', deleted: true });
    }
    return out;
  }
  const count = Math.ceil(value.length / CHUNK_SIZE);
  if (count > MAX_CHUNKS) throw new Error(`Cookie ${name} is too large (${value.length} bytes)`);
  for (let i = 0; i < count; i++) {
    out.push({
      name: `${name}.${i}`,
      value: value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
      deleted: false,
    });
  }
  if (existing.get(name)) out.push({ name, value: '', deleted: true });
  for (let i = count; i < MAX_CHUNKS; i++) {
    if (existing.get(`${name}.${i}`)) out.push({ name: `${name}.${i}`, value: '', deleted: true });
  }
  return out;
}

/** Deletes `name` and all its chunks (Max-Age=0 with the same `__Host-` attributes). */
export function deleteChunked(reader: CookieReader, writer: CookieWriter, name: string): void {
  writer.set(name, '', cookieOptions(0));
  for (let i = 0; i < MAX_CHUNKS; i++) {
    if (reader.get(`${name}.${i}`)) writer.set(`${name}.${i}`, '', cookieOptions(0));
  }
}

export class CookieSessionStore implements SessionStore {
  constructor(
    private readonly reader: CookieReader,
    private readonly writer: CookieWriter | null,
    private readonly keys: Uint8Array[],
  ) {}

  async get(): Promise<Session | null> {
    return unsealSession(readChunked(this.reader, SESSION_COOKIE), this.keys);
  }

  async set(session: Session): Promise<void> {
    const sealed = await sealSession(session, this.keys);
    this.writeSealed(sealed, sessionTtl(session));
  }

  /** Writes an already sealed value (the proxy also copies it onto the downstream request). */
  writeSealed(sealed: string, maxAge: number): Array<{ name: string; value: string }> {
    const writer = this.requireWriter();
    const cookies = chunkCookies(SESSION_COOKIE, sealed, this.reader);
    for (const c of cookies) writer.set(c.name, c.value, cookieOptions(c.deleted ? 0 : maxAge));
    return cookies.filter((c) => !c.deleted);
  }

  async destroy(): Promise<void> {
    deleteChunked(this.reader, this.requireWriter(), SESSION_COOKIE);
  }

  private requireWriter(): CookieWriter {
    if (!this.writer) throw new Error('Cookies are read-only here (Server Component render)');
    return this.writer;
  }
}
