import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';
import { getMe } from '@/features/me/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { todayInTunis } from '@/lib/dates';
import { currentYear } from './current-year';
import type {
  AcademicYear,
  Catalog,
  Establishment,
  OfferedLevel,
  OrganizationProfile,
  SchoolClass,
  SchoolService,
  SetupProgress,
} from './types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export type SetupAccess = {
  session: Session;
  isOwner: boolean;
  tenantId: string;
};

/**
 * Server-side guard of the wizard and the Settings pages (design §8.1, AC-10): a session and the
 * `OWNER` or `DIRECTOR` role in the active organization. Hiding UI is cosmetic; the API decides.
 */
export const requireSetupAccess = cache(async (): Promise<SetupAccess> => {
  const session = await requireSession();
  const me = await getMe();
  const isOwner = me.roles.includes('OWNER');
  if ((!isOwner && !me.roles.includes('DIRECTOR')) || !session.activeTenantId) {
    redirect(`/${await getLocale()}/forbidden`);
  }
  return { session, isOwner, tenantId: session.activeTenantId };
});

/** `OWNER`-only pages (organization, establishment identity). */
export async function requireOwner(): Promise<SetupAccess> {
  const access = await requireSetupAccess();
  if (!access.isOwner) redirect(`/${await getLocale()}/forbidden`);
  return access;
}

export async function fetchSetupProgress(session: Session): Promise<SetupProgress> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/setup-progress', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/setup-progress', response, error);
  return data;
}

/** Progress of the current request (one call per render). */
export const getSetupProgress = cache(async (): Promise<SetupProgress> => {
  const { session } = await requireSetupAccess();
  return fetchSetupProgress(session);
});

/** The national catalog (global, read-only), cached per request (design §8.1). */
export const getCatalog = cache(async (): Promise<Catalog> => {
  const { session } = await requireSetupAccess();
  const { data, error, response } = await apiFor(session).GET('/api/v1/catalog/cycles', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/catalog/cycles', response, error);
  return data;
});

export const getOrganizationProfile = cache(async (): Promise<OrganizationProfile> => {
  const { session } = await requireSetupAccess();
  const { data, error, response } = await apiFor(session).GET('/api/v1/organization', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/organization', response, error);
  return data;
});

/** Every establishment visible to the caller, oldest first (all pages). */
export const listEstablishments = cache(async (): Promise<Establishment[]> => {
  const { session } = await requireSetupAccess();
  const out: Establishment[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error, response } = await apiFor(session).GET('/api/v1/establishments', {
      params: { query: { page, size: 100, sort: 'createdAt,asc' } },
      cache: 'no-store',
    });
    if (!data) throw apiError('GET /api/v1/establishments', response, error);
    out.push(...data.content);
    if (page + 1 >= data.page.totalPages) break;
  }
  return out;
});

export const getEstablishment = cache(async (id: string): Promise<Establishment | null> => {
  const { session } = await requireSetupAccess();
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}',
    { params: { path: { establishmentId: id } }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/establishments/{id}', response, error);
  return data;
});

export const listAcademicYears = cache(async (establishmentId: string): Promise<AcademicYear[]> => {
  const { session } = await requireSetupAccess();
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years',
    { params: { path: { establishmentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/establishments/{id}/academic-years', response, error);
  return data.content;
});

export const listOfferedLevels = cache(
  async (establishmentId: string, academicYearId: string): Promise<OfferedLevel[]> => {
    const { session } = await requireSetupAccess();
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels',
      { params: { path: { establishmentId, academicYearId } }, cache: 'no-store' },
    );
    if (!data) throw apiError('GET …/offered-levels', response, error);
    return data.content;
  },
);

export const listSchoolClasses = cache(
  async (establishmentId: string, academicYearId: string): Promise<SchoolClass[]> => {
    const { session } = await requireSetupAccess();
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes',
      { params: { path: { establishmentId, academicYearId } }, cache: 'no-store' },
    );
    if (!data) throw apiError('GET …/school-classes', response, error);
    return data.content;
  },
);

export const listSchoolServices = cache(
  async (establishmentId: string): Promise<SchoolService[]> => {
    const { session } = await requireSetupAccess();
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/school-services',
      { params: { path: { establishmentId } }, cache: 'no-store' },
    );
    if (!data) throw apiError('GET …/school-services', response, error);
    return data.content;
  },
);

export type EstablishmentContext = {
  access: SetupAccess;
  progress: SetupProgress;
  establishment: Establishment;
  years: AcademicYear[];
  year: AcademicYear | null;
};

/**
 * Establishment pages (design §8.2): the id must be one of the caller's establishments in the
 * scoped progress (`notFound()` otherwise, also for another establishment of a DIRECTOR); loads the
 * establishment, its years and the current year.
 */
export async function establishmentContext(establishmentId: string): Promise<EstablishmentContext> {
  if (!isUuid(establishmentId)) notFound();
  const access = await requireSetupAccess();
  const progress = await getSetupProgress();
  if (!progress.establishments.some((e) => e.establishmentId === establishmentId)) notFound();
  const establishment = await getEstablishment(establishmentId);
  if (!establishment) notFound();
  const years = await listAcademicYears(establishmentId);
  return {
    access,
    progress,
    establishment,
    years,
    year: currentYear(years, todayInTunis()),
  };
}
