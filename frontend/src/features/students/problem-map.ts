import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { fieldErrorsOf, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import type { ActionFailure, DuplicateStudent } from './types';

/**
 * ProblemDetail → action failure (spec Design §10.1 "problem-map"): the translated code, field
 * errors keyed by the API's (indexed) paths, and the matches of `student.possibleDuplicate`.
 * A 400 that carries field errors shows them on the inputs only.
 */
export function failureOf(response: Response, error: unknown): ActionFailure {
  const fieldErrors = fieldErrorsOf(error);
  const code = isProblemDetail(error)
    ? toErrorCode(error.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  const hasFields = Object.keys(fieldErrors).length > 0;
  const raw = (error as { duplicates?: unknown } | null)?.duplicates;
  const duplicates =
    isProblemDetail(error) && Array.isArray(raw) ? (raw as DuplicateStudent[]) : [];
  return {
    ok: false,
    ...(code === 'request.invalid' && hasFields ? {} : { code }),
    ...(hasFields ? { fieldErrors } : {}),
    ...(duplicates.length > 0 ? { duplicates } : {}),
  };
}

/** Network failure towards the backend (redirects thrown by the API client are rethrown). */
export function unreachable(e: unknown, operation: string): ActionFailure {
  unstable_rethrow(e);
  // Operation name only: never bodies, names, phones or search terms (AC-34).
  console.error(`${operation} failed`, e instanceof Error ? e.name : 'error');
  return { ok: false, code: 'server.error' };
}
