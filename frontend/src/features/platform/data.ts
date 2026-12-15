import 'server-only';
import { redirect } from 'next/navigation';
import { getMe } from '@/features/me/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import type {
  AuditEventPage,
  AuditQuery,
  InvitationPage,
  OrganizationDetail,
  OrganizationListQuery,
  OrganizationPage,
} from './types';

/**
 * Server-side guard of the platform console (layout, pages and every Server Action): a session
 * and the `PLATFORM_ADMIN` realm role (from `GET /me`). The backend enforces it again on every
 * `/api/v1/platform/**` call (AC-12); this check only keeps tenant users out of the UI.
 */
export async function requirePlatformAdmin(): Promise<Session> {
  const session = await requireSession();
  const me = await getMe();
  if (!me.user.platformAdmin) redirect('/fr/forbidden');
  return session;
}

export async function listOrganizations(
  session: Session,
  query: OrganizationListQuery,
): Promise<OrganizationPage> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/platform/organizations', {
    params: {
      query: {
        status: query.status.length > 0 ? query.status : undefined,
        q: query.q ?? undefined,
        page: query.page,
        size: query.size,
        sort: query.sort,
      },
    },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/platform/organizations', response, error);
  return data;
}

/** The organization, or `null` when it does not exist (404 `organization.notFound`). */
export async function getOrganization(
  session: Session,
  organizationId: string,
): Promise<OrganizationDetail | null> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/platform/organizations/{organizationId}',
    { params: { path: { organizationId } }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/platform/organizations/{id}', response, error);
  return data;
}

export async function listInvitations(
  session: Session,
  organizationId: string,
  page = 0,
): Promise<InvitationPage> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/platform/organizations/{organizationId}/invitations',
    { params: { path: { organizationId }, query: { page, size: 50 } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/platform/organizations/{id}/invitations', response, error);
  return data;
}

export async function listAuditEvents(
  session: Session,
  query: AuditQuery,
): Promise<AuditEventPage> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/platform/audit-events', {
    params: {
      query: {
        organizationId: query.organizationId ?? undefined,
        action: query.action ?? undefined,
        from: query.from ?? undefined,
        to: query.to ?? undefined,
        page: query.page,
        size: query.size,
      },
    },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/platform/audit-events', response, error);
  return data;
}
