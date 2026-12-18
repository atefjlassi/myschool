import { z } from 'zod';
import {
  optionalEmail,
  optionalText,
  normalizePhone,
  phone,
  requiredText,
  taxId,
} from '@/features/platform/schemas';
import { isPlainDate } from '@/lib/dates';
import { CLASS_NAME_PATTERN, MAX_CLASS_NAME_LENGTH, normalizeClassName } from './class-names';
import type { Catalog } from './types';
import { CYCLES, SERVICE_TYPES } from './types';

/**
 * Zod mirrors of the F-101 rules (design §6), shared by the forms and the Server Actions. Messages
 * are API field codes; paths are flattened to the API's `terms[1].startDate` form so client- and
 * server-side errors land on the same inputs. The backend stays the authority.
 */
const REQUIRED = { error: 'validation.required' } as const;
const FORMAT = { error: 'validation.format' } as const;
const TOO_LONG = { error: 'validation.tooLong' } as const;

/** `['terms', 1, 'startDate']` → `terms[1].startDate`. */
export function apiPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((out, key) => {
    if (typeof key === 'number') return `${out}[${key}]`;
    return out ? `${out}.${String(key)}` : String(key);
  }, '');
}

/** First code per field of a zod error, keyed by API path. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = apiPath(issue.path);
    if (field in out) continue;
    out[field] = /^[a-zA-Z]+\.[a-zA-Z]+$/.test(issue.message)
      ? issue.message
      : 'validation.invalid';
  }
  return out;
}

export const uuid = z.guid();
export const version = z.number().int().min(0);

// ------------------------------------------------------------------ organization (step 1, §6.1)

export const ORGANIZATION_PROFILE_FIELDS = [
  'legalNameAr',
  'taxId',
  'phone',
  'email',
  'addressFr',
  'addressAr',
] as const;

export type OrganizationProfileField = (typeof ORGANIZATION_PROFILE_FIELDS)[number];
export type OrganizationProfileValues = Record<OrganizationProfileField, string>;

export const organizationProfileSchema = z.object({
  legalNameAr: optionalText(200),
  taxId,
  phone,
  email: optionalEmail,
  addressFr: optionalText(300),
  addressAr: optionalText(300),
});

// ------------------------------------------------------------------ establishments (§6.6)

export const ESTABLISHMENT_FIELDS = [
  'nameFr',
  'nameAr',
  'addressFr',
  'addressAr',
  'phone',
  'directorNameFr',
  'directorNameAr',
  'authorizationNumber',
] as const;

export type EstablishmentField = (typeof ESTABLISHMENT_FIELDS)[number];
export type EstablishmentValues = Record<EstablishmentField, string> & { cycles: string[] };

const optionalPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const normalized = normalizePhone(v);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'validation.format' });
      return z.NEVER;
    }
    return normalized;
  });

export const establishmentSchema = z.object({
  nameFr: requiredText(200),
  nameAr: optionalText(200),
  cycles: z
    .array(z.enum(CYCLES as [string, ...string[]], FORMAT))
    .min(1, REQUIRED)
    .max(4, FORMAT)
    .transform((cycles) => CYCLES.filter((c) => cycles.includes(c))),
  addressFr: optionalText(300),
  addressAr: optionalText(300),
  phone: optionalPhone,
  directorNameFr: optionalText(200),
  directorNameAr: optionalText(200),
  authorizationNumber: optionalText(50),
});

export type EstablishmentInput = z.output<typeof establishmentSchema>;

// ------------------------------------------------------------------ academic year (AC-4, §6.2)

/** Terms per year: platform setting (Gate 2 Q6), 3 trimesters. */
export const TERMS_PER_YEAR = 3;
const MAX_YEAR_DAYS = 400;

export type TermValues = { startDate: string; endDate: string };
export type AcademicYearValues = {
  label: string;
  startDate: string;
  endDate: string;
  terms: TermValues[];
};

function days(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function validLabel(label: string): boolean {
  const m = /^(\d{4})-(\d{4})$/.exec(label);
  return !!m && Number(m[2]) === Number(m[1]) + 1;
}

const plainDate = z
  .string()
  .trim()
  .min(1, REQUIRED)
  .refine((v) => isPlainDate(v), FORMAT);

export const academicYearSchema = z
  .object({
    label: z.string().trim(),
    startDate: plainDate,
    endDate: plainDate,
    terms: z.array(z.object({ startDate: plainDate, endDate: plainDate })),
  })
  .superRefine((year, ctx) => {
    const add = (path: PropertyKey[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    if (!validLabel(year.label)) add(['label'], 'academicYear.labelFormat');
    let yearValid = true;
    if (year.endDate <= year.startDate) {
      add(['endDate'], 'academicYear.endBeforeStart');
      yearValid = false;
    } else if (days(year.startDate, year.endDate) > MAX_YEAR_DAYS) {
      add(['endDate'], 'academicYear.tooLong');
    }
    if (year.terms.length !== TERMS_PER_YEAR) add(['terms'], 'term.count');
    year.terms.forEach((term, i) => {
      if (term.endDate <= term.startDate) add(['terms', i, 'endDate'], 'term.endBeforeStart');
      if (yearValid && term.startDate < year.startDate)
        add(['terms', i, 'startDate'], 'term.outsideYear');
      if (yearValid && term.endDate > year.endDate)
        add(['terms', i, 'endDate'], 'term.outsideYear');
      // Ordered by ordinal, gaps allowed; starting the day the previous term ends overlaps.
      if (i > 0 && term.startDate <= year.terms[i - 1].endDate)
        add(['terms', i, 'startDate'], 'term.overlap');
    });
  })
  .transform((year) => ({
    label: year.label,
    startDate: year.startDate,
    endDate: year.endDate,
    terms: year.terms.map((t, i) => ({
      ordinal: i + 1,
      startDate: t.startDate,
      endDate: t.endDate,
    })),
  }));

export type AcademicYearInput = z.output<typeof academicYearSchema>;

// ------------------------------------------------------------------ offered levels (AC-5/6, §6.3)

export const offeredLevelSelectionSchema = z.object({
  levels: z
    .array(
      z.object({
        catalogLevelId: uuid,
        catalogSectionIds: z.array(uuid).max(20),
      }),
    )
    .max(100),
});

export type OfferedLevelSelectionInput = z.output<typeof offeredLevelSelectionSchema>;

/**
 * AC-6 on the client: a `REQUIRED` level needs a section, a `NONE` level takes none, a section
 * must be offered at that level. Errors are keyed `levels[i]` like the API's.
 */
export function selectionErrors(
  selection: OfferedLevelSelectionInput,
  catalog: Catalog,
): Record<string, string> {
  const levels = new Map(catalog.cycles.flatMap((c) => c.levels).map((l) => [l.id, l]));
  const out: Record<string, string> = {};
  selection.levels.forEach((item, i) => {
    const level = levels.get(item.catalogLevelId);
    if (!level) out[`levels[${i}]`] = 'catalog.unknownLevel';
    else if (level.sectionMode === 'REQUIRED' && item.catalogSectionIds.length === 0)
      out[`levels[${i}]`] = 'offeredLevel.sectionRequired';
    else if (
      item.catalogSectionIds.some((id) => !level.sections.some((s) => s.id === id)) ||
      (level.sectionMode === 'NONE' && item.catalogSectionIds.length > 0)
    )
      out[`levels[${i}]`] = 'offeredLevel.sectionNotAllowed';
  });
  return out;
}

export const offeredLevelUpdateSchema = z.object({
  version,
  labelFr: requiredText(160).optional(),
  labelAr: requiredText(160).optional(),
  shortCode: requiredText(10).optional(),
  active: z.boolean().optional(),
});

// ------------------------------------------------------------------ classes (AC-7, §6.4)

const className = z
  .string()
  .transform(normalizeClassName)
  .pipe(
    z
      .string()
      .min(1, REQUIRED)
      .max(MAX_CLASS_NAME_LENGTH, TOO_LONG)
      .regex(CLASS_NAME_PATTERN, FORMAT),
  );

/** Capacity typed as text: blank → null, otherwise 1..200. */
const capacity = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const n = Number(v);
    if (!/^\d{1,3}$/.test(v) || n < 1 || n > 200) {
      ctx.addIssue({ code: 'custom', message: 'validation.format' });
      return z.NEVER;
    }
    return n;
  });

export type ClassRowValues = { offeredLevelId: string; name: string; capacity: string };

export const classBatchSchema = z
  .object({
    classes: z
      .array(z.object({ offeredLevelId: uuid, name: className, capacity }))
      .min(1, REQUIRED)
      .max(200, FORMAT),
  })
  .superRefine(({ classes }, ctx) => {
    // UX only: the backend checks duplicates again, against existing classes too.
    const seen = new Map<string, number>();
    classes.forEach((c, i) => {
      const key = c.name.toLowerCase();
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else
        ctx.addIssue({
          code: 'custom',
          path: ['classes', i, 'name'],
          message: 'class.duplicateName',
        });
    });
  });

export type ClassBatchInput = z.output<typeof classBatchSchema>;

export const classUpdateSchema = z.object({
  version,
  name: className.optional(),
  capacity: capacity.optional(),
  active: z.boolean().optional(),
});

// ------------------------------------------------------------------ services (§6.5)

export type ServiceValues = { type: string; nameFr: string; nameAr: string };

export const serviceSchema = z.object({
  type: z.enum(SERVICE_TYPES as [string, ...string[]], REQUIRED),
  nameFr: requiredText(100),
  nameAr: optionalText(100),
});

export type ServiceInput = z.output<typeof serviceSchema>;

export const serviceUpdateSchema = z.object({
  version,
  nameFr: requiredText(100).optional(),
  nameAr: optionalText(100).optional(),
  active: z.boolean().optional(),
});
