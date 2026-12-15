import 'server-only';
import { apiFor } from '@/lib/api/client';
import { ApiError, apiError } from '@/lib/api/problem';
import type { AuthEnv } from './env';
import { refreshSession } from './oidc';
import type { Session } from './session';

/**
 * Tenant switch (F-002 §6, Decision 3): the backend records the user's next active tenant as a
 * Keycloak user attribute, then a refresh grant issues a token with the new `tenant_id`. One extra
 * refresh absorbs a Keycloak cache delay; after that the switch fails with `tenant.switchFailed`.
 * Returns the new session; the caller persists it.
 */
export async function switchActiveTenant(
  env: AuthEnv,
  session: Session,
  organizationId: string,
): Promise<Session> {
  const { response, error } = await apiFor(session, {
    handledForbiddenCodes: ['tenant.forbidden'],
  }).POST('/api/v1/me/active-tenant', { body: { organizationId } });
  if (!response.ok) throw apiError('POST /api/v1/me/active-tenant', response, error);

  let next = await refreshSession(env, session);
  if (next.activeTenantId !== organizationId) next = await refreshSession(env, next);
  if (next.activeTenantId !== organizationId) {
    throw new ApiError(409, 'tenant.switchFailed', 'tenant switch refresh');
  }
  return next;
}
