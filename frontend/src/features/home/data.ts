import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { listFamilies, listStudents } from '@/features/students/data';
import type { StudentListItem, StudentPage } from '@/features/students/types';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import type { Session } from '@/lib/auth/session';

type AcademicOverview = components['schemas']['AcademicOverview'];

/** What the home page shows (F-102 AC-37), in the caller's scope; `null` = that part failed to load. */
export type HomeData = {
  counts: StudentPage['counts'] | null;
  /** The 5 most recent active students, newest first. */
  latest: StudentListItem[] | null;
  /** The first 3 incomplete files, by name. */
  incomplete: StudentListItem[] | null;
  familyCount: number | null;
  classCount: number | null;
  academicYearLabel: string | null;
};

const LATEST_SIZE = 5;
const INCOMPLETE_SIZE = 3;

/** Each part loads on its own: one failure never hides the rest of the page. */
export async function getHomeData(session: Session, locale: string): Promise<HomeData> {
  const [latest, incomplete, families, overview] = await Promise.all([
    settle(() =>
      listStudents(session, { tab: 'ACTIVE', page: 0 }, locale, {
        size: LATEST_SIZE,
        sort: 'createdAt,desc',
      }),
    ),
    settle(() =>
      listStudents(session, { tab: 'INCOMPLETE', page: 0 }, locale, { size: INCOMPLETE_SIZE }),
    ),
    settle(() => listFamilies(session, { page: 0, size: 1 }, locale)),
    settle(() => getAcademicOverview(session)),
  ]);
  return {
    counts: latest?.counts ?? incomplete?.counts ?? null,
    latest: latest?.content ?? null,
    incomplete: incomplete?.content ?? null,
    familyCount: families?.counts.withActiveStudents ?? null,
    classCount: overview?.activeClassCount ?? null,
    academicYearLabel: overview?.academicYearLabel ?? null,
  };
}

async function settle<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (e) {
    // A login redirect (401) and other Next control flow must pass through.
    unstable_rethrow(e);
    console.error('Failed to load a part of the home page', e instanceof Error ? e.message : e);
    return null;
  }
}

/** School year, levels and classes of the caller's establishments (home, settings, wizard). */
export async function getAcademicOverview(session: Session): Promise<AcademicOverview> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/academic-overview', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/academic-overview', response, error);
  return data;
}
