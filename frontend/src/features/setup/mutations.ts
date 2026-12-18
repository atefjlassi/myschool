import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { apiFor } from '@/lib/api/client';
import { fieldErrorsOf, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import type {
  AcademicYearInput,
  ClassBatchInput,
  EstablishmentInput,
  OfferedLevelSelectionInput,
  ServiceInput,
} from './schemas';
import type {
  AcademicYear,
  ActionFailure,
  Establishment,
  EstablishmentUpdateRequest,
  OfferedLevel,
  OfferedLevelUpdateRequest,
  OrganizationProfileUpdateRequest,
  SchoolClass,
  SchoolClassUpdateRequest,
  SchoolService,
  SchoolServiceType,
  SchoolServiceUpdateRequest,
  SetupProgress,
  SetupStep,
} from './types';

/**
 * API calls of the wizard and the Settings (design §8.5), shared by both `actions.ts`. Every
 * failure becomes `{ code, fieldErrors, inUse }`: translated on the client, field paths as the
 * API sends them (`classes[2].name`, `terms[1].startDate`, `levels[0]`).
 */
export type Mutation<T> = { ok: true; data: T } | ActionFailure;

const IN_USE_FIELD = /^offeredLevels\[([0-9a-f-]{36})\]$/i;

export function problemFailure(response: Response, error: unknown): ActionFailure {
  const fieldErrors = fieldErrorsOf(error);
  const code = isProblemDetail(error)
    ? toErrorCode(error.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  const inUse = isProblemDetail(error)
    ? (error.errors ?? [])
        .map((e) => IN_USE_FIELD.exec(e.field)?.[1])
        .filter((id): id is string => !!id)
    : [];
  const fields = Object.fromEntries(
    Object.entries(fieldErrors).filter(([field]) => !IN_USE_FIELD.test(field)),
  );
  const hasFields = Object.keys(fields).length > 0;
  return {
    ok: false,
    // A 400 with field errors is shown on the inputs; the generic code would add nothing.
    ...(code === 'request.invalid' && hasFields ? {} : { code }),
    ...(hasFields ? { fieldErrors: fields } : {}),
    ...(inUse.length > 0 ? { inUse } : {}),
  };
}

/** Network failure towards the backend (redirects thrown by the API client are rethrown). */
export function unreachable(e: unknown, operation: string): ActionFailure {
  unstable_rethrow(e);
  console.error(`${operation} failed`, e instanceof Error ? e.message : e);
  return { ok: false, code: 'server.error' };
}

async function call<T>(
  operation: string,
  run: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<Mutation<T>> {
  try {
    const { data, error, response } = await run();
    if (!response.ok) return problemFailure(response, error);
    return { ok: true, data: data as T };
  } catch (e) {
    return unreachable(e, operation);
  }
}

// ------------------------------------------------------------------ organization

export function updateOrganizationProfile(
  session: Session,
  body: OrganizationProfileUpdateRequest,
) {
  return call('Update organization profile', () =>
    apiFor(session).PATCH('/api/v1/organization', { body }),
  );
}

// ------------------------------------------------------------------ establishments

export function createEstablishment(
  session: Session,
  input: EstablishmentInput,
): Promise<Mutation<Establishment>> {
  return call('Create establishment', () =>
    apiFor(session).POST('/api/v1/establishments', {
      body: { ...input, cycles: input.cycles },
    }),
  );
}

export function updateEstablishment(
  session: Session,
  establishmentId: string,
  body: EstablishmentUpdateRequest,
): Promise<Mutation<Establishment>> {
  return call('Update establishment', () =>
    apiFor(session).PATCH('/api/v1/establishments/{establishmentId}', {
      params: { path: { establishmentId } },
      body,
    }),
  );
}

export function deleteEstablishment(session: Session, establishmentId: string, version: number) {
  return call('Delete establishment', () =>
    apiFor(session).DELETE('/api/v1/establishments/{establishmentId}', {
      params: { path: { establishmentId }, query: { version } },
    }),
  );
}

// ------------------------------------------------------------------ academic years

/** `POST` a new year, or `PUT` (whole aggregate, with `version`) an existing one. */
export function saveAcademicYear(
  session: Session,
  establishmentId: string,
  existing: { id: string; version: number } | null,
  input: AcademicYearInput,
): Promise<Mutation<AcademicYear>> {
  if (!existing) {
    return call('Create academic year', () =>
      apiFor(session).POST('/api/v1/establishments/{establishmentId}/academic-years', {
        params: { path: { establishmentId } },
        body: input,
      }),
    );
  }
  return call('Replace academic year', () =>
    apiFor(session).PUT(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}',
      {
        params: { path: { establishmentId, academicYearId: existing.id } },
        body: { ...input, version: existing.version },
      },
    ),
  );
}

export function deleteAcademicYear(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  version: number,
) {
  return call('Delete academic year', () =>
    apiFor(session).DELETE(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}',
      { params: { path: { establishmentId, academicYearId }, query: { version } } },
    ),
  );
}

// ------------------------------------------------------------------ offered levels

export function updateOfferedLevel(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  offeredLevelId: string,
  body: OfferedLevelUpdateRequest,
): Promise<Mutation<OfferedLevel>> {
  return call('Update offered level', () =>
    apiFor(session).PATCH(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}',
      { params: { path: { establishmentId, academicYearId, offeredLevelId } }, body },
    ),
  );
}

/**
 * AC-5/AC-8: sets the selection. The bulk `PUT` creates missing pairs and deletes unselected ones;
 * existing pairs keep their `active` flag (reactivation is a `PATCH {active: true}`).
 */
export async function setOfferedLevels(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  selection: OfferedLevelSelectionInput,
): Promise<Mutation<OfferedLevel[]>> {
  const result = await call('Set offered levels', () =>
    apiFor(session).PUT(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels',
      { params: { path: { establishmentId, academicYearId } }, body: selection },
    ),
  );
  return result.ok ? { ok: true, data: result.data.content } : result;
}

export function deleteOfferedLevel(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  offeredLevelId: string,
  version: number,
) {
  return call('Delete offered level', () =>
    apiFor(session).DELETE(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/offered-levels/{offeredLevelId}',
      {
        params: {
          path: { establishmentId, academicYearId, offeredLevelId },
          query: { version },
        },
      },
    ),
  );
}

// ------------------------------------------------------------------ classes

export async function createSchoolClasses(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  batch: ClassBatchInput,
): Promise<Mutation<SchoolClass[]>> {
  const result = await call('Create classes', () =>
    apiFor(session).POST(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes',
      { params: { path: { establishmentId, academicYearId } }, body: batch },
    ),
  );
  return result.ok ? { ok: true, data: result.data.content } : result;
}

export function updateSchoolClass(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  schoolClassId: string,
  body: SchoolClassUpdateRequest,
): Promise<Mutation<SchoolClass>> {
  return call('Update class', () =>
    apiFor(session).PATCH(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes/{schoolClassId}',
      { params: { path: { establishmentId, academicYearId, schoolClassId } }, body },
    ),
  );
}

export function deleteSchoolClass(
  session: Session,
  establishmentId: string,
  academicYearId: string,
  schoolClassId: string,
  version: number,
) {
  return call('Delete class', () =>
    apiFor(session).DELETE(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes/{schoolClassId}',
      {
        params: {
          path: { establishmentId, academicYearId, schoolClassId },
          query: { version },
        },
      },
    ),
  );
}

// ------------------------------------------------------------------ services

export function createSchoolService(
  session: Session,
  establishmentId: string,
  input: ServiceInput,
): Promise<Mutation<SchoolService>> {
  return call('Create service', () =>
    apiFor(session).POST('/api/v1/establishments/{establishmentId}/school-services', {
      params: { path: { establishmentId } },
      body: { ...input, type: input.type as SchoolServiceType },
    }),
  );
}

export function updateSchoolService(
  session: Session,
  establishmentId: string,
  schoolServiceId: string,
  body: SchoolServiceUpdateRequest,
): Promise<Mutation<SchoolService>> {
  return call('Update service', () =>
    apiFor(session).PATCH(
      '/api/v1/establishments/{establishmentId}/school-services/{schoolServiceId}',
      { params: { path: { establishmentId, schoolServiceId } }, body },
    ),
  );
}

export function deleteSchoolService(
  session: Session,
  establishmentId: string,
  schoolServiceId: string,
  version: number,
) {
  return call('Delete service', () =>
    apiFor(session).DELETE(
      '/api/v1/establishments/{establishmentId}/school-services/{schoolServiceId}',
      { params: { path: { establishmentId, schoolServiceId }, query: { version } } },
    ),
  );
}

// ------------------------------------------------------------------ setup progress

export function completeSetupStep(
  session: Session,
  step: SetupStep,
  establishmentId?: string | null,
): Promise<Mutation<SetupProgress>> {
  return call('Complete setup step', () =>
    apiFor(session).POST('/api/v1/setup-progress/completed-steps', {
      body: establishmentId ? { step, establishmentId } : { step },
    }),
  );
}
