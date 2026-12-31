'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  call,
  guard,
  HANDLED,
  INVALID,
  isFailure,
  revalidate,
} from '@/features/students/action-kit';
import { uuid } from '@/features/students/schemas';
import { apiFor } from '@/lib/api/client';
import { MAX_ROWS, type SaveResult } from './types';

const money = z.string().regex(/^\d{1,9}\.\d{3}$/);
const input = z.object({
  tenantId: z.string(),
  establishmentId: uuid,
  source: z.enum(['MANUAL', 'EXCEL']),
  rows: z
    .array(
      z.object({
        studentId: uuid,
        version: z.number().int().nullable(),
        kind: z.enum(['OWED', 'PAID_AHEAD']).nullable(),
        amount: money.nullable(),
      }),
    )
    .min(1)
    .max(MAX_ROWS),
});

/** Every row or none (F-110 AC-2, AC-27). The API checks again; `rows[i]` says which one is refused. */
export async function saveOpeningBalances(values: z.input<typeof input>): Promise<SaveResult> {
  const session = await guard(values?.tenantId);
  if (isFailure(session)) return session;
  const parsed = input.safeParse(values);
  if (!parsed.success) return INVALID;
  const { establishmentId, source, rows } = parsed.data;
  const result = await call('Save opening balances', () =>
    apiFor(session, HANDLED).PUT('/api/v1/establishments/{establishmentId}/opening-balances', {
      params: { path: { establishmentId } },
      body: { source, rows },
    }),
  );
  if (!result.ok) return result;
  // They are on the pages of the students, of the families and of the payments.
  revalidate();
  revalidatePath('/[locale]/fee-plan', 'layout');
  return { ok: true, saved: result.data };
}
