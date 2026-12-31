import { z } from 'zod';
import { ALL_SCHOOLS } from './place';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const role = z.enum(['DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'], {
  error: 'validation.required',
});

/** A school, or all of them (`null` for the API). */
const place = z
  .string({ error: 'validation.required' })
  .refine((value) => value === ALL_SCHOOLS || UUID.test(value), 'validation.required')
  .transform((value) => (value === ALL_SCHOOLS ? null : value));

/** F-111 AC-2: a teacher is always in one school. */
const hasSchool = ({ role, place }: { role: string; place: string | null }) =>
  role !== 'TEACHER' || place !== null;
const NO_SCHOOL = { path: ['place'], message: 'validation.required' };

const invitationFields = z.object({
  email: z
    .string({ error: 'validation.required' })
    .trim()
    .min(1, 'validation.required')
    .max(320, 'validation.tooLong')
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'validation.format'),
  role,
  place,
  language: z.enum(['fr', 'ar'], { error: 'validation.required' }),
});

export const invitationSchema = invitationFields.refine(hasSchool, NO_SCHOOL);

export const accessSchema = z.object({ role, place }).refine(hasSchool, NO_SCHOOL);

export const idSchema = z.string().regex(UUID);
export const versionSchema = z.number().int().min(0);

export type InvitationInput = { email: string; role: string; place: string; language: string };
export type AccessInput = { role: string; place: string };

/** First code per field. */
export function fieldCodes(error: z.ZodError): Record<string, string> {
  const codes: Record<string, string> = {};
  for (const issue of error.issues) codes[String(issue.path[0])] ??= issue.message;
  return codes;
}
