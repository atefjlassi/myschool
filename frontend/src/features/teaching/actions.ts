'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { idSchema } from '@/features/staff/schemas';
import type { ActionResult } from '@/features/staff/types';
import { INVALID, write } from '@/features/staff/write';
import { apiFor } from '@/lib/api/client';
import { apiError, isProblemDetail } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { TeacherClasses, TeacherIn } from './types';

const teacherSchema = z.object({ userId: idSchema, establishmentId: idSchema });
/** The API takes 50 classes at once. */
const classIdsSchema = z.array(idSchema).min(1).max(50);

/** AC-6 to AC-8. */
export async function addTeacherClasses(
  tenantId: string,
  teacher: TeacherIn,
  schoolClassIds: string[],
): Promise<ActionResult<TeacherClasses>> {
  const path = teacherSchema.safeParse(teacher);
  const ids = classIdsSchema.safeParse(schoolClassIds);
  if (!path.success || !ids.success) return INVALID;
  return write(tenantId, 'Add teacher classes', (api) =>
    api.POST('/api/v1/establishments/{establishmentId}/teachers/{userId}/classes', {
      params: { path: path.data },
      body: { schoolClassIds: ids.data },
    }),
  );
}

export async function removeTeacherClass(
  tenantId: string,
  teacher: TeacherIn,
  schoolClassId: string,
): Promise<ActionResult<TeacherClasses>> {
  const path = teacherSchema.safeParse(teacher);
  if (!path.success || !idSchema.safeParse(schoolClassId).success) return INVALID;
  return write(tenantId, 'Remove teacher class', (api) =>
    api.POST(
      '/api/v1/establishments/{establishmentId}/teachers/{userId}/classes/{schoolClassId}/remove',
      { params: { path: { ...path.data, schoolClassId } } },
    ),
  );
}

/** AC-17: names of the classes that go with an access, read when the question is asked. `null`: unknown. */
export async function teacherClassNames(
  tenantId: string,
  userId: string,
  establishmentIds: string[],
): Promise<string[] | null> {
  const session = await requireSession();
  const schools = z.array(idSchema).max(50).safeParse(establishmentIds);
  if (
    session.activeTenantId !== tenantId ||
    !idSchema.safeParse(userId).success ||
    !schools.success
  ) {
    return null;
  }
  try {
    const names = await Promise.all(
      schools.data.map(async (establishmentId) => {
        const { data, error, response } = await apiFor(session, {
          handledForbiddenCodes: ['auth.forbidden'],
        }).GET('/api/v1/establishments/{establishmentId}/teachers/{userId}/classes', {
          params: { path: { establishmentId, userId } },
          cache: 'no-store',
        });
        // Stopped by somebody else in the meantime: no class is left.
        if (isProblemDetail(error) && error.code === 'teacher.noAccess') return [];
        if (!data) throw apiError('GET …/teachers/{userId}/classes', response, error);
        return data.classes.map((c) => c.name);
      }),
    );
    return names.flat();
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load teacher classes', e instanceof Error ? e.name : 'error');
    return null;
  }
}
