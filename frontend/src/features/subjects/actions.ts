'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { problemFailure, unreachable } from '@/features/setup/mutations';
import type { ActionFailure } from '@/features/setup/types';
import { apiFor } from '@/lib/api/client';
import { requireSession } from '@/lib/auth/get-session';
import type {
  LevelPath,
  LevelSubjectOverview,
  LevelSubjects,
  Subject,
  SubjectTeacher,
  YearPath,
} from './types';
import type { LevelInput } from './level-form';

/**
 * Server Actions of "Matières" (F-201): session, tenant of the page, zod, API. The role is checked by the backend; the
 * rules of a name and of a coefficient too, their codes come back on the fields.
 */
export type Result<T> = { ok: true; data: T } | ActionFailure;

const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };
const id = z.string().uuid();
const yearSchema = z.object({ establishmentId: id, academicYearId: id });
const levelSchema = yearSchema.extend({ offeredLevelId: id });
const nameSchema = z.string().max(200);
const version = z.number().int().min(0);
const levelInputSchema = z.object({
  version,
  subjects: z
    .array(
      z.object({ subjectId: id, counted: z.boolean(), coefficient: z.string().max(5).nullable() }),
    )
    .max(60),
  confirmedWithdrawals: z.array(id).max(60),
});

type Api = ReturnType<typeof apiFor>;

async function call<T>(
  tenantId: unknown,
  operation: string,
  run: (api: Api) => Promise<{ data?: T; error?: unknown; response: Response }>,
  write = true,
): Promise<Result<T>> {
  const session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  try {
    const { data, error, response } = await run(
      apiFor(session, { handledForbiddenCodes: ['auth.forbidden'] }),
    );
    if (!response.ok || data === undefined) return problemFailure(response, error);
    if (write) revalidatePath('/[locale]', 'layout');
    return { ok: true, data };
  } catch (e) {
    return unreachable(e, operation);
  }
}

/** AC-2. */
export async function fillUsualSubjects(
  tenantId: string,
  path: YearPath,
  offeredLevelIds: string[],
): Promise<Result<LevelSubjectOverview>> {
  const year = yearSchema.safeParse(path);
  const ids = z.array(id).min(1).max(50).safeParse(offeredLevelIds);
  if (!year.success || !ids.success) return INVALID;
  return call(tenantId, 'Fill usual subjects', (api) =>
    api.POST(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/usual-subjects',
      { params: { path: year.data }, body: { offeredLevelIds: ids.data } },
    ),
  );
}

/** AC-4, AC-7 to AC-12. */
export async function saveLevelSubjects(
  tenantId: string,
  path: LevelPath,
  input: LevelInput,
): Promise<Result<LevelSubjects>> {
  const level = levelSchema.safeParse(path);
  const body = levelInputSchema.safeParse(input);
  if (!level.success || !body.success) return INVALID;
  return call(tenantId, 'Save level subjects', (api) =>
    api.PUT(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}/subjects',
      { params: { path: level.data }, body: body.data },
    ),
  );
}

/** AC-10: what is saved now, to compare with what is typed. */
export async function readLevelSubjects(
  tenantId: string,
  path: LevelPath,
): Promise<Result<LevelSubjects>> {
  const level = levelSchema.safeParse(path);
  if (!level.success) return INVALID;
  return call(
    tenantId,
    'Read level subjects',
    (api) =>
      api.GET(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}/subjects',
        { params: { path: level.data }, cache: 'no-store' },
      ),
    false,
  );
}

/** AC-11: who has the subject, read when the question is asked. */
export async function subjectTeachers(
  tenantId: string,
  path: LevelPath,
  levelSubjectId: string,
): Promise<Result<SubjectTeacher[]>> {
  const level = levelSchema.safeParse(path);
  const subject = id.safeParse(levelSubjectId);
  if (!level.success || !subject.success) return INVALID;
  const result = await call(
    tenantId,
    'Read subject teachers',
    (api) =>
      api.GET(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}/subjects/{levelSubjectId}/teachers',
        {
          params: { path: { ...level.data, levelSubjectId: subject.data } },
          cache: 'no-store',
        },
      ),
    false,
  );
  return result.ok ? { ok: true, data: result.data.content } : result;
}

/** AC-5. */
export async function createSubject(
  tenantId: string,
  establishmentId: string,
  names: { nameFr: string; nameAr: string },
): Promise<Result<Subject>> {
  const school = id.safeParse(establishmentId);
  const body = z.object({ nameFr: nameSchema, nameAr: nameSchema }).safeParse(names);
  if (!school.success || !body.success) return INVALID;
  return call(tenantId, 'Create subject', (api) =>
    api.POST('/api/v1/establishments/{establishmentId}/subjects', {
      params: { path: { establishmentId: school.data } },
      body: body.data,
    }),
  );
}

/** AC-6. */
export async function renameSubject(
  tenantId: string,
  establishmentId: string,
  subject: { id: string; version: number; nameFr: string; nameAr: string },
): Promise<Result<Subject>> {
  const school = id.safeParse(establishmentId);
  const body = z.object({ id, version, nameFr: nameSchema, nameAr: nameSchema }).safeParse(subject);
  if (!school.success || !body.success) return INVALID;
  const { id: subjectId, ...rest } = body.data;
  return call(tenantId, 'Rename subject', (api) =>
    api.PATCH('/api/v1/establishments/{establishmentId}/subjects/{subjectId}', {
      params: { path: { establishmentId: school.data, subjectId } },
      body: rest,
    }),
  );
}
