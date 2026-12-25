import 'server-only';
import { revalidatePath } from 'next/cache';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { failureOf, unreachable } from './problem-map';
import type { ActionFailure } from './types';

/** Shared by the Server Actions on students, families and enrollments. */
export const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };
export const HANDLED = { handledForbiddenCodes: ['auth.forbidden'] } as const;

/** Session of the action, or the failure when the form belongs to another organization. */
export async function guard(tenantId: unknown): Promise<Session | ActionFailure> {
  const session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  return session;
}

export const isFailure = (v: unknown): v is ActionFailure =>
  typeof v === 'object' && v !== null && (v as ActionFailure).ok === false;

export function revalidate() {
  revalidatePath('/[locale]/students', 'layout');
  revalidatePath('/[locale]/families', 'layout');
  revalidatePath('/[locale]/classes', 'layout');
  // An archive or a move can leave a decision or make a credit (F-105 AC-30, AC-31).
  revalidatePath('/[locale]/fee-reviews', 'layout');
  revalidatePath('/[locale]/payments', 'layout');
}

export async function call<T>(
  operation: string,
  run: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<{ ok: true; data: T } | ActionFailure> {
  try {
    const { data, error, response } = await run();
    if (!response.ok) return failureOf(response, error);
    return { ok: true, data: data as T };
  } catch (e) {
    return unreachable(e, operation);
  }
}
