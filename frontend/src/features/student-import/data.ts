import 'server-only';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import type { StudentImportPage } from './types';

/** Imports of an establishment, most recent first (F-109 AC-11). */
export async function listImports(
  session: Session,
  establishmentId: string,
): Promise<StudentImportPage> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/student-imports',
    {
      params: { path: { establishmentId }, query: { page: 0, size: 20 } },
      cache: 'no-store',
    },
  );
  if (!data) throw apiError('GET …/student-imports', response, error);
  return data;
}
