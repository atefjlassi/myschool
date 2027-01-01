import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { getMe } from '@/features/me/data';
import { isUuid } from '@/features/setup/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import type {
  LevelPath,
  LevelSubjectOverview,
  LevelSubjects,
  ReadOnly,
  Subject,
  UsualSubjects,
  YearPath,
} from './types';

/** Settings pages have no other place that says it: the API refuses every change (AC-12, AC-24). */
export async function readOnlyReason(open: boolean): Promise<ReadOnly> {
  const me = await getMe();
  if (me.activeTenant?.status === 'SUSPENDED') return 'suspended';
  return open ? null : 'ended';
}

export type SubjectsPage = { overview: LevelSubjectOverview; usual: UsualSubjects[] };

/** `null` when it could not be loaded: the page says so. */
export async function loadSubjectsPage(
  session: Session,
  path: YearPath,
): Promise<SubjectsPage | null> {
  try {
    const base = '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}';
    const [overview, usual] = await Promise.all([
      apiFor(session).GET(`${base}/level-subjects`, { params: { path }, cache: 'no-store' }),
      apiFor(session).GET(`${base}/usual-subjects`, { params: { path }, cache: 'no-store' }),
    ]);
    if (!overview.data) throw apiError('GET …/level-subjects', overview.response, overview.error);
    if (!usual.data) throw apiError('GET …/usual-subjects', usual.response, usual.error);
    return { overview: overview.data, usual: usual.data.content };
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load subjects', e instanceof Error ? e.message : 'error');
    return null;
  }
}

/** `null`: unknown, inactive or preschool level. */
export async function getLevelSubjects(
  session: Session,
  path: LevelPath,
): Promise<LevelSubjects | null> {
  if (!isUuid(path.offeredLevelId)) return null;
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}/subjects',
    { params: { path }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/offered-levels/{offeredLevelId}/subjects', response, error);
  return data;
}

export async function listSubjects(session: Session, establishmentId: string): Promise<Subject[]> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/subjects',
    { params: { path: { establishmentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/subjects', response, error);
  return data.content;
}
