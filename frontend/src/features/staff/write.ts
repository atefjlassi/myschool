import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { retryAfterSeconds } from '@/features/invitations/data';
import { apiFor } from '@/lib/api/client';
import { fieldErrorsOf, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import type { ActionFailure, ActionResult } from './types';

export const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };

type Api = ReturnType<typeof apiFor>;

/** One write: the session of the page, the call, then the pages that show the staff. */
export async function write<T>(
  tenantId: unknown,
  operation: string,
  run: (api: Api) => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<ActionResult<T>> {
  const session: Session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  try {
    const { data, error, response } = await run(
      apiFor(session, { handledForbiddenCodes: ['auth.forbidden', 'staff.accessNotAllowed'] }),
    );
    if (!response.ok || data === undefined) return failure(response, error);
    revalidatePath('/[locale]/settings/staff', 'layout');
    return { ok: true, data };
  } catch (e) {
    unstable_rethrow(e);
    // Never the e-mail, the name nor the link.
    console.error(`${operation} failed`, e instanceof Error ? e.name : 'error');
    return { ok: false, code: 'server.error' };
  }
}

function failure(response: Response, error: unknown): ActionFailure {
  const fieldErrors = fieldErrorsOf(error);
  const code = isProblemDetail(error)
    ? toErrorCode(error.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  const retry = retryAfterSeconds(response.headers.get('Retry-After'));
  return {
    ok: false,
    ...(code === 'request.invalid' && Object.keys(fieldErrors).length > 0
      ? { fieldErrors }
      : { code }),
    ...(retry === undefined ? {} : { retryAfterSeconds: retry }),
  };
}
