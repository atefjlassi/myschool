import 'server-only';
import { getFeePlan } from '@/features/fees/data';
import { listYears } from '@/features/enrollment/data';
import { requireStudentsAccess } from '@/features/students/data';
import { uuid } from '@/features/students/schemas';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import { NO_CLASS } from './links';
import type { OpeningBalanceList } from './types';

type Search = Record<string, string | string[] | undefined>;

async function getBalances(
  session: Session,
  establishmentId: string,
  classId: string | null,
): Promise<OpeningBalanceList | null> {
  const query =
    classId === NO_CLASS ? { withoutClass: true } : classId ? { schoolClassId: classId } : {};
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/opening-balances',
    { params: { path: { establishmentId }, query }, cache: 'no-store' },
  );
  // A class of another year, in an old link.
  if (response.status === 404 && classId) return null;
  if (!data) throw apiError('GET …/opening-balances', response, error);
  return data;
}

/**
 * What both pages need (F-110 AC-1, AC-5, AC-18): the establishment of the URL, and its students of one
 * class. Without a class in the URL, the first one that has students.
 */
export async function loadOpeningBalances(search: Search, withStudents: boolean) {
  const access = await requireStudentsAccess();
  const { session } = access;
  const establishment =
    access.establishments.find((e) => e.id === search.establishment) ??
    access.establishments[0] ??
    null;
  const manages = establishment?.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR') ?? false;
  const base = {
    access,
    establishment,
    manages,
    isOwner: establishment?.roles.includes('OWNER') ?? false,
  };
  if (!establishment || !manages) return { ...base, list: null, classId: null, year: null };
  const asked =
    search.class === NO_CLASS || uuid.safeParse(search.class).success
      ? (search.class as string)
      : null;
  let classId = withStudents ? asked : null;
  let list = await getBalances(session, establishment.id, classId);
  if (!list || (withStudents && !classId && list.planActive)) {
    list = list ?? (await getBalances(session, establishment.id, null));
    const first = list?.classes.find((c) => c.students > 0);
    classId = first ? (first.schoolClassId ?? NO_CLASS) : null;
    if (withStudents && classId) list = await getBalances(session, establishment.id, classId);
  }
  const years = list?.academicYearId ? await listYears(session, establishment.id) : [];
  return {
    ...base,
    list,
    classId,
    year: years.find((y) => y.id === list?.academicYearId) ?? null,
  };
}

export { getFeePlan };
