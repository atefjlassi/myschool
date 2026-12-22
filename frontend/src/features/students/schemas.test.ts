// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  archiveSchema,
  birthDateInRange,
  EMPTY_GUARDIAN,
  emptyStudent,
  fieldErrorsOf,
  formatMatricule,
  guardianSchema,
  numberingSchema,
  registrationSchema,
  studentUpdateSchema,
  type RegistrationValues,
} from './schemas';

const E1 = '0193b1c2-7a00-7000-8000-000000000501';

function registration(overrides: Partial<RegistrationValues> = {}): RegistrationValues {
  return {
    guardians: [
      {
        ...EMPTY_GUARDIAN,
        phone: '98 123 456',
        relationship: 'FATHER',
        lastNameFr: '  ben   salah ',
        firstNameFr: 'Mohamed',
      },
    ],
    primaryIndex: 0,
    addressText: '',
    student: { ...emptyStudent(E1), lastNameAr: 'بن صالح', firstNameAr: 'ياسين' },
    ...overrides,
  };
}

const errorsOf = (schema: { safeParse: (v: unknown) => unknown }, value: unknown) => {
  const result = schema.safeParse(value) as { success: boolean; error?: never };
  return result.success ? {} : fieldErrorsOf(result.error!);
};

describe('registration schema (spec Design §6.2, AC-1…AC-7)', () => {
  it('builds the API body: E.164 phone, cleaned names, primary flag, nulls for blanks', () => {
    const parsed = registrationSchema(false).parse(registration());
    expect(parsed.guardians).toEqual([
      {
        lastNameFr: 'ben salah',
        firstNameFr: 'Mohamed',
        lastNameAr: null,
        firstNameAr: null,
        relationship: 'FATHER',
        phone: '+21698123456',
        secondPhone: null,
        email: null,
        primary: true,
      },
    ]);
    expect(parsed.addressText).toBeNull();
    expect(parsed.student).toMatchObject({
      lastNameFr: null,
      lastNameAr: 'بن صالح',
      birthDate: null,
      gender: null,
      establishmentId: E1,
    });
    expect(parsed.student).not.toHaveProperty('matricule');
  });

  it('AC-3: the primary guardian needs a phone; a second guardian may have none', () => {
    const values = registration({
      guardians: [
        { ...EMPTY_GUARDIAN, relationship: 'MOTHER', lastNameFr: 'Trabelsi', firstNameFr: 'Amel' },
        { ...EMPTY_GUARDIAN, relationship: 'FATHER', lastNameFr: 'Ben', firstNameFr: 'Ali' },
      ],
    });
    expect(errorsOf(registrationSchema(false), values)).toEqual({
      'guardians[0].phone': 'guardian.phoneRequiredForPrimary',
    });
    expect(errorsOf(registrationSchema(false), { ...values, primaryIndex: 1 })).toEqual({
      'guardians[1].phone': 'guardian.phoneRequiredForPrimary',
    });
  });

  it('AC-4/AC-5: invalid phone, script mismatch, incomplete pair, no name at all', () => {
    const values = registration({
      guardians: [
        {
          ...EMPTY_GUARDIAN,
          phone: '9812345',
          relationship: '',
          lastNameFr: 'بن صالح',
          firstNameFr: 'Mohamed',
          lastNameAr: 'Ben',
          email: 'not-an-email',
        },
      ],
      student: { ...emptyStudent(E1), lastNameFr: 'Ben Salah' },
    });
    expect(errorsOf(registrationSchema(false), values)).toEqual({
      'guardians[0].phone': 'phone.invalid',
      'guardians[0].relationship': 'validation.required',
      'guardians[0].email': 'email.invalid',
      'guardians[0].lastNameFr': 'person.latinOnly',
      'guardians[0].lastNameAr': 'person.arabicOnly',
      'guardians[0].firstNameAr': 'person.firstNameMissing',
      'student.firstNameFr': 'person.firstNameMissing',
    });
    const empty = registration({ student: emptyStudent(E1) });
    expect(errorsOf(registrationSchema(false), empty)).toEqual({
      'student.lastNameFr': 'person.nameMissing',
    });
  });

  it('accepts accents, apostrophes and hyphens in Latin names', () => {
    const values = registration({
      student: { ...emptyStudent(E1), lastNameFr: 'Ben-Ammar d’Hérault', firstNameFr: 'Élodie' },
    });
    expect(registrationSchema(false).safeParse(values).success).toBe(true);
  });

  it('the same phone twice → guardian.phoneInUse on the second one', () => {
    const g = registration().guardians[0];
    const values = registration({ guardians: [g, { ...g, phone: '+216 98 123 456' }] });
    expect(errorsOf(registrationSchema(false), values)).toEqual({
      'guardians[1].phone': 'guardian.phoneInUse',
    });
  });

  it('AC-7: birth date in the past and less than 30 years ago', () => {
    expect(birthDateInRange('2016-03-14', '2026-12-20')).toBe(true);
    expect(birthDateInRange('2026-12-20', '2026-12-20')).toBe(true);
    expect(birthDateInRange('2026-12-21', '2026-12-20')).toBe(false);
    expect(birthDateInRange('1996-12-19', '2026-12-20')).toBe(false);
    expect(birthDateInRange('1996-12-20', '2026-12-20')).toBe(true);
    const values = registration({
      student: { ...registration().student, birthDate: '2999-01-01' },
    });
    expect(errorsOf(registrationSchema(false), values)).toEqual({
      'student.birthDate': 'student.birthDateOutOfRange',
    });
  });

  it('notes ≤ 500 and address ≤ 300', () => {
    const values = registration({
      addressText: 'x'.repeat(301),
      student: { ...registration().student, notes: 'n'.repeat(501) },
    });
    expect(errorsOf(registrationSchema(false), values)).toEqual({
      addressText: 'family.addressTooLong',
      'student.notes': 'student.notesTooLong',
    });
  });

  it('AC-26: manual matricule for OWNER/DIRECTOR only, format checked', () => {
    const manual = registration({
      student: { ...registration().student, matriculeMode: 'manual', matricule: 'OL 01' },
    });
    expect(errorsOf(registrationSchema(true), manual)).toEqual({
      'student.matricule': 'student.matriculeFormat',
    });
    const ok = { ...manual, student: { ...manual.student, matricule: 'OL-2026/1' } };
    expect(registrationSchema(true).parse(ok).student.matricule).toBe('OL-2026/1');
    // A SECRETARY's form never sends a matricule, whatever was typed.
    expect(registrationSchema(false).parse(ok).student).not.toHaveProperty('matricule');
  });
});

describe('other F-102 schemas', () => {
  it('guardian dialog: the primary keeps a phone', () => {
    const g = {
      ...EMPTY_GUARDIAN,
      relationship: 'MOTHER',
      lastNameAr: 'العياري',
      firstNameAr: 'إيناس',
    };
    expect(errorsOf(guardianSchema(true), g)).toEqual({
      phone: 'guardian.phoneRequiredForPrimary',
    });
    expect(guardianSchema(false).parse(g).phone).toBeNull();
  });

  it('edit: clearing the only script → person.nameMissing; matricule only when editable', () => {
    const blank = {
      lastNameFr: '',
      firstNameFr: '',
      lastNameAr: '',
      firstNameAr: '',
      matricule: '',
    };
    expect(errorsOf(studentUpdateSchema(false), blank)).toEqual({
      lastNameFr: 'person.nameMissing',
    });
    expect(errorsOf(studentUpdateSchema(true), blank)).toMatchObject({
      matricule: 'validation.required',
    });
  });

  it('archive (Q6): date required, not in the future, reason required', () => {
    expect(errorsOf(archiveSchema, { archivedOn: '', reason: '' })).toEqual({
      archivedOn: 'validation.required',
      reason: 'validation.required',
    });
    expect(errorsOf(archiveSchema, { archivedOn: '2999-01-01', reason: 'LEFT' })).toEqual({
      archivedOn: 'student.archiveDateInFuture',
    });
    expect(archiveSchema.parse({ archivedOn: '2001-01-01', reason: 'OTHER' })).toEqual({
      archivedOn: '2001-01-01',
      reason: 'OTHER',
    });
  });

  it('numbering (AC-27): prefix upper-cased, [A-Z0-9-]{0,6}; width 4–8 is a minimum', () => {
    expect(numberingSchema.parse({ prefix: 'ol-', width: '6' })).toEqual({
      prefix: 'OL-',
      width: 6,
    });
    expect(errorsOf(numberingSchema, { prefix: 'OL/26', width: 5 })).toEqual({
      prefix: 'studentNumbering.prefixFormat',
    });
    expect(errorsOf(numberingSchema, { prefix: '', width: 9 })).toEqual({
      width: 'validation.invalid',
    });
    expect(formatMatricule('', 5, 13)).toBe('00013');
    expect(formatMatricule('OL-', 4, 12345)).toBe('OL-12345');
  });
});
