import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type StudentImportPreview = Schemas['StudentImportPreview'];
export type StudentImportRequest = Schemas['StudentImportRequest'];
export type StudentImport = Schemas['StudentImport'];
export type StudentImportPage = Schemas['StudentImportPage'];
export type KnownFamily = Schemas['FamilyLookupFamily'];

/** Same limits as the server (F-109 AC-1). */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Failure of a `/bff/student-imports*` call. */
export type ImportFailure = { code: string; fieldErrors?: Record<string, string> };
