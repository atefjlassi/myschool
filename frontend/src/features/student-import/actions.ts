'use server';

import {
  call,
  guard,
  HANDLED,
  INVALID,
  isFailure,
  revalidate,
} from '@/features/students/action-kit';
import { uuid } from '@/features/students/schemas';
import type { ActionResult } from '@/features/students/types';
import { apiFor } from '@/lib/api/client';

/** Deletes what an import created, if nothing changed since (F-109 AC-12). */
export async function undoImport(input: {
  tenantId: string;
  establishmentId: string;
  importId: string;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const establishmentId = uuid.safeParse(input.establishmentId);
  const studentImportId = uuid.safeParse(input.importId);
  if (!establishmentId.success || !studentImportId.success) return INVALID;
  const result = await call('Undo student import', () =>
    apiFor(session, HANDLED).POST(
      '/api/v1/establishments/{establishmentId}/student-imports/{studentImportId}/undo',
      {
        params: {
          path: { establishmentId: establishmentId.data, studentImportId: studentImportId.data },
        },
      },
    ),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}
