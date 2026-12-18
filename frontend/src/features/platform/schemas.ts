import { z } from 'zod';
import { addDays, isPlainDate, tunisDayStart } from '@/lib/dates';
import {
  AUDIT_ACTIONS,
  type AuditFilters,
  type AuditQuery,
  ORGANIZATION_SORTS,
  ORGANIZATION_STATUSES,
  type OrganizationListQuery,
} from './types';

/**
 * Zod schemas of the platform console forms (shared by Server Actions and tests). Error messages
 * are the API field codes (`validation.*`) so client- and server-side errors translate the same.
 */
const REQUIRED = { error: 'validation.required' } as const;
const TOO_LONG = { error: 'validation.tooLong' } as const;
const FORMAT = { error: 'validation.format' } as const;

/**
 * Tunisian phone input → E.164: `71 000 000`, `+216 71-000-000`, `0021671000000`,
 * `21671000000` → `+21671000000`. Other international numbers must start with `+` or `00`.
 * Returns `null` when the result is not E.164.
 */
export function normalizePhone(raw: string): string | null {
  let s = raw.replace(/[\s.\-()/]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (/^\d{8}$/.test(s)) s = `+216${s}`;
  else if (/^216\d{8}$/.test(s)) s = `+${s}`;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

export const requiredText = (max: number) => z.string().trim().min(1, REQUIRED).max(max, TOO_LONG);

/** Optional text: blank → `null` (clears the value on update). */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, TOO_LONG)
    .transform((v) => (v === '' ? null : v));

export const phone = z
  .string()
  .trim()
  .min(1, REQUIRED)
  .transform((v, ctx) => {
    const normalized = normalizePhone(v);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'validation.format' });
      return z.NEVER;
    }
    return normalized;
  });

export const optionalEmail = z
  .string()
  .trim()
  .max(320, TOO_LONG)
  .transform((v) => v.toLowerCase())
  .pipe(z.union([z.literal(''), z.email(FORMAT)]))
  .transform((v) => (v === '' ? null : v));

export const taxId = z
  .string()
  .trim()
  .max(20, TOO_LONG)
  .transform((v) => v.toUpperCase())
  .pipe(z.union([z.literal(''), z.string().regex(/^[0-9A-Z/ .-]{1,20}$/, FORMAT)]))
  .transform((v) => (v === '' ? null : v));

const planMaxStudents = z
  .string()
  .trim()
  .min(1, REQUIRED)
  .pipe(z.string().regex(/^\d{1,6}$/, FORMAT))
  .transform(Number)
  .pipe(z.number().int().min(1, FORMAT).max(100_000, FORMAT));

const planExpiresOn = z
  .string()
  .trim()
  .min(1, REQUIRED)
  .refine((v) => isPlainDate(v), FORMAT);

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;

/** Fields of the organization form, in display order. */
export const ORGANIZATION_FIELDS = [
  'legalNameFr',
  'legalNameAr',
  'taxId',
  'phone',
  'email',
  'addressFr',
  'addressAr',
  'planMaxStudents',
  'planExpiresOn',
] as const;

export type OrganizationField = (typeof ORGANIZATION_FIELDS)[number] | 'slug';

/** Organization form values as strings (form state, `defaultValue`s). */
export type OrganizationFormValues = Partial<Record<OrganizationField, string>>;

export const organizationCreateSchema = z.object({
  legalNameFr: requiredText(200),
  legalNameAr: optionalText(200),
  taxId,
  phone,
  email: optionalEmail,
  addressFr: optionalText(300),
  addressAr: optionalText(300),
  planMaxStudents,
  planExpiresOn,
});

export type OrganizationCreateInput = z.output<typeof organizationCreateSchema>;

export const organizationEditSchema = organizationCreateSchema.extend({
  /** Present only while the organization is `TRIAL` (blank = unchanged). */
  slug: z
    .string()
    .trim()
    .max(63, TOO_LONG)
    .pipe(z.union([z.literal(''), z.string().regex(SLUG_PATTERN, FORMAT)]))
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export type OrganizationEditInput = z.output<typeof organizationEditSchema>;

export const versionSchema = z.coerce.number().int().min(0);

export const invitationCreateSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, REQUIRED)
    .max(320, TOO_LONG)
    .transform((v) => v.toLowerCase())
    .pipe(z.email(FORMAT)),
  language: z.enum(['fr', 'ar'], REQUIRED),
});

export const statusChangeSchema = z.object({
  organizationId: z.guid(),
  status: z.enum(['TRIAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']),
  version: z.number().int().min(0),
});

export const invitationRefSchema = z.object({
  organizationId: z.guid(),
  invitationId: z.guid(),
});

/** First message per field of a zod error, as an API field code. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? '');
    if (!field || field in out) continue;
    out[field] = issue.message.startsWith('validation.') ? issue.message : 'validation.invalid';
  }
  return out;
}

/** Reads the given fields of a form as strings (missing → empty string). */
export function formStrings<K extends string>(
  formData: FormData,
  fields: readonly K[],
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const field of fields) {
    const value = formData.get(field);
    out[field] = typeof value === 'string' ? value : '';
  }
  return out;
}

/**
 * Merge-PATCH body (F-004 §5.1): only the fields whose value differs from what the form was
 * rendered with. Absent = unchanged on the backend; `null` clears.
 */
export function changedFields(
  next: OrganizationEditInput,
  initial: Partial<OrganizationEditInput> | null,
): Partial<OrganizationEditInput> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    if (value === undefined) continue;
    if (!initial || (initial as Record<string, unknown>)[key] !== value) patch[key] = value;
  }
  return patch as Partial<OrganizationEditInput>;
}

// ------------------------------------------------------------------ search params (GET filters)

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function all(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

function pageOf(value: string | string[] | undefined): number {
  const n = Number(first(value));
  return Number.isInteger(n) && n >= 0 && n < 100_000 ? n : 0;
}

export const ORGANIZATION_PAGE_SIZE = 20;
export const AUDIT_PAGE_SIZE = 50;

/** Organization list filters from the URL (invalid values are dropped, never sent). */
export function parseOrganizationQuery(params: RawParams): OrganizationListQuery {
  const status = [
    ...new Set(all(params.status).filter((s) => (ORGANIZATION_STATUSES as string[]).includes(s))),
  ] as OrganizationListQuery['status'];
  const q = first(params.q)?.trim().slice(0, 100) || null;
  const sortParam = first(params.sort);
  const sort = (ORGANIZATION_SORTS as readonly string[]).includes(sortParam ?? '')
    ? (sortParam as OrganizationListQuery['sort'])
    : 'createdAt,desc';
  return { status, q, page: pageOf(params.page), size: ORGANIZATION_PAGE_SIZE, sort };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Audit filters from the URL. */
export function parseAuditFilters(params: RawParams): AuditFilters {
  const organizationId = first(params.organizationId);
  const action = first(params.action);
  const fromDate = first(params.from);
  const toDate = first(params.to);
  return {
    organizationId: organizationId && UUID.test(organizationId) ? organizationId : null,
    action: (AUDIT_ACTIONS as readonly string[]).includes(action ?? '')
      ? (action as AuditFilters['action'])
      : null,
    fromDate: isPlainDate(fromDate) ? fromDate : null,
    toDate: isPlainDate(toDate) ? toDate : null,
    page: pageOf(params.page),
  };
}

/**
 * Form dates are inclusive Tunis calendar days; the API takes `from` inclusive and `to`
 * exclusive instants, so `to` becomes the start of the next day.
 */
export function auditQueryOf(filters: AuditFilters): AuditQuery {
  return {
    organizationId: filters.organizationId,
    action: filters.action,
    from: filters.fromDate ? tunisDayStart(filters.fromDate) : null,
    to: filters.toDate ? tunisDayStart(addDays(filters.toDate, 1)) : null,
    page: filters.page,
    size: AUDIT_PAGE_SIZE,
  };
}

/** URL of a list page with the same filters and another page number. */
export function withPage(
  basePath: string,
  params: Record<string, string | string[] | null | undefined>,
  page: number,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'page' || value === null || value === undefined || value === '') continue;
    for (const v of Array.isArray(value) ? value : [value]) search.append(key, v);
  }
  if (page > 0) search.set('page', String(page));
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
