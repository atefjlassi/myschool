import { z } from 'zod';
import { isPlainDate, todayInTunis } from '@/lib/dates';
import { normalizePhone } from './phone';
import type { ArchiveReason, Gender, GuardianRelationship } from './types';
import { ARCHIVE_REASONS, GENDERS, MAX_GUARDIANS, RELATIONSHIPS } from './types';

/**
 * Zod mirrors of the F-102 rules (spec Design §4.1, §4.2, §6), used by the Server Actions before
 * calling the API. Messages are the API field codes and paths are flattened to the API's form
 * (`guardians[0].phone`, `student.lastNameFr`), so client- and server-side errors land on the same
 * inputs. UX only: the backend stays the judge.
 */
export const NAME_MAX = 100;
export const NOTES_MAX = 500;
export const ADDRESS_MAX = 300;
export const BIRTH_DATE_MAX_AGE_YEARS = 30;
export const MATRICULE_PATTERN = /^[A-Za-z0-9/-]{1,20}$/;
export const PREFIX_PATTERN = /^[A-Z0-9-]{0,6}$/;

const LATIN_NAME = /^[\p{Script=Latin}' -]+$/u;
const ARABIC_NAME = /^[\p{Script=Arabic}\u064B-\u065F\u0670\u0640 -]+$/u;
const LETTER = /\p{L}/u;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** `['guardians', 1, 'phone']` → `guardians[1].phone`. */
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

/** Trimmed, inner whitespace collapsed, typographic apostrophes folded; blank → `null`. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value
    .replace(/[\u2019\u2018\u02BC`\u00B4]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return t === '' ? null : t;
}

const text = z.string().optional().default('');

// ------------------------------------------------------------------ names (§4.2, AC-5)

const NAME_FIELDS = ['lastNameFr', 'firstNameFr', 'lastNameAr', 'firstNameAr'] as const;
type NameField = (typeof NAME_FIELDS)[number];
export type NamesOut = Record<NameField, string | null>;

function cleanNames(v: Partial<Record<NameField, string>>): NamesOut {
  return {
    lastNameFr: cleanText(v.lastNameFr),
    firstNameFr: cleanText(v.firstNameFr),
    lastNameAr: cleanText(v.lastNameAr),
    firstNameAr: cleanText(v.firstNameAr),
  };
}

/** Adds the AC-5 issues of a person's names under `prefix` (e.g. `['guardians', 0]`). */
function checkNames(n: NamesOut, ctx: z.RefinementCtx, prefix: PropertyKey[] = []) {
  const issue = (field: NameField, message: string) =>
    ctx.addIssue({ code: 'custom', message, path: [...prefix, field] });
  for (const field of NAME_FIELDS) {
    const value = n[field];
    if (value === null) continue;
    const latin = field.endsWith('Fr');
    if (value.length > NAME_MAX) issue(field, 'validation.tooLong');
    else if (latin && !(LATIN_NAME.test(value) && LETTER.test(value)))
      issue(field, 'person.latinOnly');
    else if (!latin && !(ARABIC_NAME.test(value) && LETTER.test(value)))
      issue(field, 'person.arabicOnly');
  }
  for (const s of ['Fr', 'Ar'] as const) {
    const last = n[`lastName${s}`];
    const first = n[`firstName${s}`];
    if (last && !first) issue(`firstName${s}`, 'person.firstNameMissing');
    if (!last && first) issue(`lastName${s}`, 'person.lastNameMissing');
  }
  if (!n.lastNameFr && !n.firstNameFr && !n.lastNameAr && !n.firstNameAr) {
    issue('lastNameFr', 'person.nameMissing');
  }
}

const namesShape = {
  lastNameFr: text,
  firstNameFr: text,
  lastNameAr: text,
  firstNameAr: text,
};

// ------------------------------------------------------------------ form values

export type GuardianValues = {
  phone: string;
  secondPhone: string;
  relationship: GuardianRelationship | '';
  lastNameFr: string;
  firstNameFr: string;
  lastNameAr: string;
  firstNameAr: string;
  email: string;
};

export type StudentValues = {
  lastNameFr: string;
  firstNameFr: string;
  lastNameAr: string;
  firstNameAr: string;
  birthDate: string;
  gender: Gender | '';
  notes: string;
  establishmentId: string;
  matriculeMode: 'auto' | 'manual';
  matricule: string;
  /** Offered level of the establishment's current year; empty = enrolled later (F-103 AC-5). */
  levelId: string;
  /** Empty = without a class. */
  classId: string;
};

export type RegistrationValues = {
  guardians: GuardianValues[];
  primaryIndex: number;
  addressText: string;
  student: StudentValues;
};

export const EMPTY_GUARDIAN: GuardianValues = {
  phone: '',
  secondPhone: '',
  relationship: '',
  lastNameFr: '',
  firstNameFr: '',
  lastNameAr: '',
  firstNameAr: '',
  email: '',
};

export function emptyStudent(establishmentId = ''): StudentValues {
  return {
    lastNameFr: '',
    firstNameFr: '',
    lastNameAr: '',
    firstNameAr: '',
    birthDate: '',
    gender: '',
    notes: '',
    establishmentId,
    matriculeMode: 'auto',
    matricule: '',
    levelId: '',
    classId: '',
  };
}

// ------------------------------------------------------------------ field rules
// Every field is parsed as a plain string and checked in one refinement pass, so all errors of a
// form show at once (zod skips refinements after a failing field).

type Check<T> = { value: T } | { code: string };
const ok = <T>(value: T): Check<T> => ({ value });

/** Optional phone: blank → `null`; otherwise E.164 or `phone.invalid` (AC-4). */
function checkPhone(v: string): Check<string | null> {
  if (v.trim() === '') return ok(null);
  const e164 = normalizePhone(v);
  return e164 ? ok(e164) : { code: 'phone.invalid' };
}

function checkEmail(v: string): Check<string | null> {
  const t = v.trim().toLowerCase();
  if (t === '') return ok(null);
  return t.length > 254 || !EMAIL.test(t) ? { code: 'email.invalid' } : ok(t);
}

/** Birth date: past and less than 30 years ago (AC-7). */
export function birthDateInRange(value: string, today = todayInTunis()): boolean {
  if (!isPlainDate(value)) return false;
  const min = `${Number(today.slice(0, 4)) - BIRTH_DATE_MAX_AGE_YEARS}${today.slice(4)}`;
  return value <= today && value >= min;
}

function checkBirthDate(v: string): Check<string | null> {
  const t = v.trim();
  if (t === '') return ok(null);
  return birthDateInRange(t) ? ok(t) : { code: 'student.birthDateOutOfRange' };
}

function checkNotes(v: string): Check<string | null> {
  const t = v.trim() === '' ? null : v.trim();
  return t && t.length > NOTES_MAX ? { code: 'student.notesTooLong' } : ok(t);
}

function checkAddress(v: string): Check<string | null> {
  const t = v.trim() === '' ? null : v.trim();
  return t && t.length > ADDRESS_MAX ? { code: 'family.addressTooLong' } : ok(t);
}

function checkMatricule(v: string): Check<string> {
  const t = v.trim();
  if (t === '') return { code: 'validation.required' };
  return MATRICULE_PATTERN.test(t) ? ok(t) : { code: 'student.matriculeFormat' };
}

const valueOf = <T>(c: Check<T>, fallback: T): T => ('value' in c ? c.value : fallback);

/** Adds the issue of `check` (if any) at `path`. */
function report(ctx: z.RefinementCtx, path: PropertyKey[], check: Check<unknown>) {
  if ('code' in check) ctx.addIssue({ code: 'custom', message: check.code, path });
}

const isRelationship = (v: string): v is GuardianRelationship =>
  (RELATIONSHIPS as readonly string[]).includes(v);
const isGender = (v: string): v is Gender => (GENDERS as readonly string[]).includes(v);

export const addressText = text
  .superRefine((v, ctx) => report(ctx, [], checkAddress(v)))
  .transform((v) => valueOf(checkAddress(v), null));

// ------------------------------------------------------------------ guardian (§6.8)

const guardianShape = {
  ...namesShape,
  phone: text,
  secondPhone: text,
  relationship: text,
  email: text,
};
type GuardianRaw = z.output<z.ZodObject<typeof guardianShape>>;

function checkGuardian(
  g: GuardianRaw,
  ctx: z.RefinementCtx,
  prefix: PropertyKey[],
  primary: boolean,
) {
  checkNames(cleanNames(g), ctx, prefix);
  const phone = checkPhone(g.phone);
  report(ctx, [...prefix, 'phone'], phone);
  if (primary && 'value' in phone && phone.value === null) {
    ctx.addIssue({
      code: 'custom',
      message: 'guardian.phoneRequiredForPrimary',
      path: [...prefix, 'phone'],
    });
  }
  if (!isRelationship(g.relationship)) {
    ctx.addIssue({
      code: 'custom',
      message: 'validation.required',
      path: [...prefix, 'relationship'],
    });
  }
  report(ctx, [...prefix, 'secondPhone'], checkPhone(g.secondPhone));
  report(ctx, [...prefix, 'email'], checkEmail(g.email));
}

function guardianOut(g: GuardianRaw) {
  return {
    ...cleanNames(g),
    relationship: g.relationship as GuardianRelationship,
    phone: valueOf(checkPhone(g.phone), null),
    secondPhone: valueOf(checkPhone(g.secondPhone), null),
    email: valueOf(checkEmail(g.email), null),
  };
}

/** Guardian dialog (add / edit). `primary`: the primary guardian's phone is required (AC-3). */
export function guardianSchema(primary = false) {
  return z
    .object(guardianShape)
    .superRefine((g, ctx) => checkGuardian(g, ctx, [], primary))
    .transform(guardianOut);
}
export type GuardianInput = z.output<ReturnType<typeof guardianSchema>>;

// ------------------------------------------------------------------ student (§6.3)

const studentShape = {
  ...namesShape,
  birthDate: text,
  gender: text,
  notes: text,
  establishmentId: text,
  matriculeMode: text,
  matricule: text,
  levelId: text,
  classId: text,
};
type StudentRaw = z.output<z.ZodObject<typeof studentShape>>;

function checkStudentFields(s: StudentRaw, ctx: z.RefinementCtx, prefix: PropertyKey[]) {
  checkNames(cleanNames(s), ctx, prefix);
  report(ctx, [...prefix, 'birthDate'], checkBirthDate(s.birthDate));
  if (s.gender !== '' && !isGender(s.gender)) {
    ctx.addIssue({ code: 'custom', message: 'validation.invalid', path: [...prefix, 'gender'] });
  }
  report(ctx, [...prefix, 'notes'], checkNotes(s.notes));
}

function studentFieldsOut(s: StudentRaw) {
  return {
    ...cleanNames(s),
    birthDate: valueOf(checkBirthDate(s.birthDate), null),
    gender: isGender(s.gender) ? s.gender : null,
    notes: valueOf(checkNotes(s.notes), null),
  };
}

/** Level and class typed in a form, `null` without a level. An unknown id is refused by the API. */
export function placementOf(s: { levelId: string; classId: string }) {
  if (!uuid.safeParse(s.levelId).success) return null;
  return {
    offeredLevelId: s.levelId,
    schoolClassId: uuid.safeParse(s.classId).success ? s.classId : null,
  };
}

const manual = (s: StudentRaw, canSetMatricule: boolean) =>
  canSetMatricule && s.matriculeMode === 'manual';

function checkStudent(
  s: StudentRaw,
  ctx: z.RefinementCtx,
  prefix: PropertyKey[],
  canSetMatricule: boolean,
) {
  checkStudentFields(s, ctx, prefix);
  if (!uuid.safeParse(s.establishmentId).success) {
    ctx.addIssue({
      code: 'custom',
      message: 'validation.required',
      path: [...prefix, 'establishmentId'],
    });
  }
  if (manual(s, canSetMatricule)) {
    report(ctx, [...prefix, 'matricule'], checkMatricule(s.matricule));
  }
}

function studentOut(s: StudentRaw, canSetMatricule: boolean) {
  return {
    ...studentFieldsOut(s),
    establishmentId: s.establishmentId,
    enrollment: placementOf(s),
    ...(manual(s, canSetMatricule) ? { matricule: s.matricule.trim() } : {}),
  };
}

/**
 * Student of a registration or a sibling add. `canSetMatricule`: OWNER/DIRECTOR may type one
 * (`matriculeMode = manual`); a SECRETARY's matricule is always automatic (AC-26).
 */
export function studentSchema(canSetMatricule: boolean) {
  return z
    .object(studentShape)
    .superRefine((s, ctx) => checkStudent(s, ctx, [], canSetMatricule))
    .transform((s) => studentOut(s, canSetMatricule));
}
export type StudentInput = z.output<ReturnType<typeof studentSchema>>;

/** Edit dialog: names, birth date, gender, notes, and the matricule for OWNER/DIRECTOR. */
export function studentUpdateSchema(canEditMatricule: boolean) {
  return z
    .object(studentShape)
    .superRefine((s, ctx) => {
      checkStudentFields(s, ctx, []);
      if (canEditMatricule) report(ctx, ['matricule'], checkMatricule(s.matricule));
    })
    .transform((s) => ({
      ...studentFieldsOut(s),
      ...(canEditMatricule ? { matricule: s.matricule.trim() } : {}),
    }));
}
export type StudentUpdateInput = z.output<ReturnType<typeof studentUpdateSchema>>;

// ------------------------------------------------------------------ registration (§6.2)

export function registrationSchema(canSetMatricule: boolean) {
  return z
    .object({
      guardians: z.array(z.object(guardianShape)).min(1).max(MAX_GUARDIANS),
      primaryIndex: z.number().int().min(0),
      addressText: text,
      student: z.object(studentShape),
    })
    .superRefine((r, ctx) => {
      if (r.primaryIndex >= r.guardians.length) {
        ctx.addIssue({
          code: 'custom',
          message: 'family.primaryGuardianRequired',
          path: ['guardians'],
        });
      }
      const seen = new Set<string>();
      r.guardians.forEach((g, i) => {
        checkGuardian(g, ctx, ['guardians', i], i === r.primaryIndex);
        const phone = valueOf(checkPhone(g.phone), null);
        if (phone && seen.has(phone)) {
          ctx.addIssue({
            code: 'custom',
            message: 'guardian.phoneInUse',
            path: ['guardians', i, 'phone'],
          });
        }
        if (phone) seen.add(phone);
      });
      report(ctx, ['addressText'], checkAddress(r.addressText));
      checkStudent(r.student, ctx, ['student'], canSetMatricule);
    })
    .transform((r) => ({
      guardians: r.guardians.map((g, i) => ({ ...guardianOut(g), primary: i === r.primaryIndex })),
      addressText: valueOf(checkAddress(r.addressText), null),
      student: studentOut(r.student, canSetMatricule),
    }));
}
export type RegistrationInput = z.output<ReturnType<typeof registrationSchema>>;

// ------------------------------------------------------------------ archive (§6.6), numbering (AC-27)

export const archiveSchema = z.object({
  archivedOn: text.transform((v, ctx) => {
    if (v.trim() === '') {
      ctx.addIssue({ code: 'custom', message: 'validation.required' });
      return z.NEVER;
    }
    if (!isPlainDate(v)) {
      ctx.addIssue({ code: 'custom', message: 'validation.invalid' });
      return z.NEVER;
    }
    if (v > todayInTunis()) {
      ctx.addIssue({ code: 'custom', message: 'student.archiveDateInFuture' });
      return z.NEVER;
    }
    return v;
  }),
  reason: z.enum(ARCHIVE_REASONS as [ArchiveReason, ...ArchiveReason[]], {
    error: 'validation.required',
  }),
});

export const numberingSchema = z.object({
  prefix: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .pipe(z.string().regex(PREFIX_PATTERN, { error: 'studentNumbering.prefixFormat' })),
  width: z.coerce.number().int().min(4, { error: 'validation.invalid' }).max(8, {
    error: 'validation.invalid',
  }),
});

/** `prefix + number` zero-padded to `width`; the width is a minimum (Gate 1b, AC-27). */
export function formatMatricule(prefix: string, width: number, n: number): string {
  return prefix + String(n).padStart(width, '0');
}
