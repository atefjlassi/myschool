import 'server-only';
import type { components } from './schema';

export type ProblemDetail = components['schemas']['ProblemDetail'];

/** Error codes the frontend translates (`errors.codes.*`). Backend codes plus BFF-only ones. */
export const KNOWN_CODES = [
  'auth.unauthenticated',
  'auth.forbidden',
  'auth.providerUnavailable',
  'auth.loginFailed',
  'tenant.missing',
  'tenant.forbidden',
  'tenant.switchFailed',
  'tenant.changed',
  'identity.providerUnavailable',
  'request.invalid',
  'request.malformed',
  'server.error',
] as const;

export type ErrorCode = (typeof KNOWN_CODES)[number] | 'unknown';

export function toErrorCode(code: unknown): ErrorCode {
  return typeof code === 'string' && (KNOWN_CODES as readonly string[]).includes(code)
    ? (code as ErrorCode)
    : 'unknown';
}

export function isProblemDetail(value: unknown): value is ProblemDetail {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ProblemDetail).status === 'number' &&
    typeof (value as ProblemDetail).code === 'string'
  );
}

/** Reads the ProblemDetail of a response without consuming it. */
export async function readProblem(response: Response): Promise<ProblemDetail | null> {
  try {
    const body: unknown = await response.clone().json();
    return isProblemDetail(body) ? body : null;
  } catch {
    return null;
  }
}

/** A failed API call with its HTTP status and translated-on-the-client `code`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    operation: string,
  ) {
    super(`${operation} failed with HTTP ${status} (${code})`);
    this.name = 'ApiError';
  }
}

export function apiError(operation: string, response: Response, problem: unknown): ApiError {
  const code = isProblemDetail(problem)
    ? toErrorCode(problem.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  return new ApiError(response.status, code, operation);
}
