import 'server-only';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';
import { type CurrentUser, getMe } from '@/features/me/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { establishmentsWithRole, type UserEstablishment, WRITE_ROLES } from './access';
import {
  AGE_GROUP_KEYS,
  AGE_GROUPS,
  type AgeGroup,
  CLASS_FILTERS,
  FAMILY_TABS,
  type FamilyListParams,
  type FamilyTab,
  isClassFilter,
  STUDENT_TABS,
  type StudentListParams,
  type StudentTab,
} from './list-params';
import { searchQuery } from './phone';
import type {
  FamilyDetail,
  FamilyListFilter,
  FamilyPage,
  Gender,
  HistoryEventPage,
  MembershipRole,
  StudentDetail,
  StudentNumbering,
  StudentPage,
} from './types';
import { GENDERS } from './types';

/**
 * Server-side reads of F-102 (spec Design §10.1). Every page goes through `requireStudentsAccess`
 * (cosmetic role check, the API is the gate). `getStudent` / `getFamily` write a `viewed` audit
 * event per call (AC-32): they are cached per request so one render writes one event.
 */
export const READ_ROLES: readonly MembershipRole[] = [
  'OWNER',
  'DIRECTOR',
  'SECRETARY',
  'ACCOUNTANT',
];

export type StudentsAccess = {
  session: Session;
  me: CurrentUser;
  tenantId: string;
  isOwner: boolean;
  /** OWNER or DIRECTOR: manual matricule, next-matricule preview. */
  isLead: boolean;
  /** Writer role and organization not suspended (registration, writes). */
  canWrite: boolean;
  suspended: boolean;
  /** Writer role, but the school has no establishment yet: not a read-only account. */
  awaitingSetup: boolean;
  /** Every establishment of the caller's staff grants (display: "2+ establishments" rule). */
  establishments: UserEstablishment[];
  /** Where the caller may register / write students (OWNER, DIRECTOR or SECRETARY there). */
  writableEstablishments: UserEstablishment[];
  /** Targets of "Changer d'établissement" (OWNER there, AC-24). */
  ownedEstablishments: UserEstablishment[];
};

export const requireStudentsAccess = cache(async (): Promise<StudentsAccess> => {
  const session = await requireSession();
  const me = await getMe();
  const roles = me.roles;
  if (!session.activeTenantId || !roles.some((r) => READ_ROLES.includes(r))) {
    redirect(`/${await getLocale()}/forbidden`);
  }
  const suspended = me.activeTenant?.status === 'SUSPENDED';
  return {
    session,
    me,
    tenantId: session.activeTenantId,
    isOwner: roles.includes('OWNER'),
    isLead: roles.includes('OWNER') || roles.includes('DIRECTOR'),
    canWrite:
      !suspended &&
      roles.some((r) => WRITE_ROLES.includes(r)) &&
      establishmentsWithRole(me.establishments ?? [], WRITE_ROLES).length > 0,
    suspended,
    awaitingSetup:
      !suspended &&
      roles.some((r) => WRITE_ROLES.includes(r)) &&
      (me.establishments ?? []).length === 0,
    establishments: me.establishments ?? [],
    writableEstablishments: establishmentsWithRole(me.establishments ?? [], WRITE_ROLES),
    ownedEstablishments: establishmentsWithRole(me.establishments ?? [], ['OWNER']),
  };
});

// ------------------------------------------------------------------ list params

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** URL search params of the list → API query (invalid values fall back to the defaults). */
export function studentListParams(
  sp: Record<string, string | string[] | undefined>,
): StudentListParams {
  const q = one(sp.q)?.trim();
  const tab = one(sp.status) as StudentTab | undefined;
  const establishment = one(sp.establishment);
  const level = one(sp.level);
  const schoolClass = one(sp.class);
  const age = one(sp.age) as AgeGroup | undefined;
  const gender = one(sp.gender) as Gender | undefined;
  const page = Number(one(sp.page) ?? 0);
  return {
    q: q && q.length >= 2 ? q.slice(0, 100) : undefined,
    tab: tab && STUDENT_TABS.includes(tab) ? tab : 'ACTIVE',
    establishment: isUuid(establishment) ? establishment : undefined,
    level: isUuid(level) ? level : undefined,
    schoolClass: isUuid(schoolClass) || isClassFilter(schoolClass) ? schoolClass : undefined,
    age: age && AGE_GROUP_KEYS.includes(age) ? age : undefined,
    gender: gender && GENDERS.includes(gender) ? gender : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

export function familyListParams(
  sp: Record<string, string | string[] | undefined>,
): FamilyListParams {
  const q = one(sp.q)?.trim();
  const tab = one(sp.filter) as FamilyTab | undefined;
  const establishment = one(sp.establishment);
  const page = Number(one(sp.page) ?? 0);
  return {
    q: q && q.length >= 2 ? q.slice(0, 100) : undefined,
    tab: tab && FAMILY_TABS.includes(tab) ? tab : 'WITH_ACTIVE_STUDENTS',
    establishment: isUuid(establishment) ? establishment : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** Lists sort by last name in the UI language (AC-17). */
const studentSort = (locale: string) => (locale === 'ar' ? 'lastNameAr,asc' : 'lastNameFr,asc');
const familySort = (locale: string) => (locale === 'ar' ? 'nameAr,asc' : 'nameFr,asc');

// ------------------------------------------------------------------ reads

export async function listStudents(
  session: Session,
  params: StudentListParams,
  locale: string,
  { size = 25, sort = studentSort(locale) }: { size?: number; sort?: string } = {},
): Promise<StudentPage> {
  const incomplete = params.tab === 'INCOMPLETE';
  const { data, error, response } = await apiFor(session).GET('/api/v1/students', {
    params: {
      query: {
        q: params.q,
        status: params.tab === 'INCOMPLETE' ? 'ACTIVE' : params.tab,
        incomplete: incomplete || undefined,
        establishment: params.establishment,
        gender: params.gender,
        catalogLevel: params.level,
        ...(isClassFilter(params.schoolClass)
          ? { enrollment: CLASS_FILTERS[params.schoolClass] }
          : { schoolClass: params.schoolClass }),
        ...(params.age && AGE_GROUPS[params.age]),
        page: params.page,
        size,
        sort,
      },
    },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/students', response, error);
  return data;
}

/** Active students of a class, in its own year (F-103 AC-15). */
export async function listClassStudents(
  session: Session,
  params: { schoolClassId: string; academicYearId: string; q?: string; page: number },
  locale: string,
): Promise<StudentPage> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/students', {
    params: {
      query: {
        status: 'ACTIVE',
        schoolClass: params.schoolClassId,
        academicYear: params.academicYearId,
        q: params.q && searchQuery(params.q),
        page: params.page,
        size: 50,
        sort: studentSort(locale),
      },
    },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/students', response, error);
  return data;
}

export async function listFamilies(
  session: Session,
  params: {
    q?: string;
    /** Every family when left out. */
    tab?: FamilyListFilter;
    establishment?: string;
    page: number;
    size?: number;
  },
  locale: string,
): Promise<FamilyPage> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/families', {
    params: {
      query: {
        q: params.q,
        filter: params.tab,
        establishment: params.establishment,
        page: params.page,
        size: params.size ?? 25,
        sort: familySort(locale),
      },
    },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/families', response, error);
  return data;
}

/** The student (writes `student.viewed`), or `null` → 404 page (unknown or out of scope, AC-28). */
export const getStudent = cache(async (id: string): Promise<StudentDetail | null> => {
  if (!isUuid(id)) return null;
  const { session } = await requireStudentsAccess();
  const { data, error, response } = await apiFor(session).GET('/api/v1/students/{studentId}', {
    params: { path: { studentId: id } },
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/students/{id}', response, error);
  return data;
});

/** The family (writes `family.viewed`), or `null` → 404 page. */
export const getFamily = cache(async (id: string): Promise<FamilyDetail | null> => {
  if (!isUuid(id)) return null;
  const { session } = await requireStudentsAccess();
  const { data, error, response } = await apiFor(session).GET('/api/v1/families/{familyId}', {
    params: { path: { familyId: id } },
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/families/{id}', response, error);
  return data;
});

export async function listStudentHistory(id: string, page: number): Promise<HistoryEventPage> {
  const { session } = await requireStudentsAccess();
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/students/{studentId}/history-events',
    { params: { path: { studentId: id }, query: { page, size: 20 } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/students/{id}/history-events', response, error);
  return data;
}

export async function listFamilyHistory(id: string, page: number): Promise<HistoryEventPage> {
  const { session } = await requireStudentsAccess();
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/families/{familyId}/history-events',
    { params: { path: { familyId: id }, query: { page, size: 20 } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/families/{id}/history-events', response, error);
  return data;
}

/** Next-matricule preview and settings (OWNER, DIRECTOR). */
export async function getStudentNumbering(session: Session): Promise<StudentNumbering> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/student-numbering', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/student-numbering', response, error);
  return data;
}
