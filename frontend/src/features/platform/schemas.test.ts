// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  auditQueryOf,
  changedFields,
  invitationCreateSchema,
  normalizePhone,
  organizationCreateSchema,
  organizationEditSchema,
  parseAuditFilters,
  parseOrganizationQuery,
  withPage,
  zodFieldErrors,
} from './schemas';

const VALID = {
  legalNameFr: '  École Ennour ',
  legalNameAr: '',
  taxId: '',
  phone: '71 000 000',
  email: '',
  addressFr: '',
  addressAr: '',
  planMaxStudents: '300',
  planExpiresOn: '2027-09-30',
};

describe('platform schemas (AC-1)', () => {
  it.each([
    ['71 000 000', '+21671000000'],
    ['71.000.000', '+21671000000'],
    ['+216 71-000-000', '+21671000000'],
    ['0021671000000', '+21671000000'],
    ['21698123456', '+21698123456'],
    ['+33 6 12 34 56 78', '+33612345678'],
  ])('normalizes phone %s → %s (E.164)', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['7100000', 'abc', '+0123456789', '123456789012345678'])('rejects phone %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('parses a valid create form: trims, blanks → null, numbers, E.164', () => {
    expect(organizationCreateSchema.parse(VALID)).toEqual({
      legalNameFr: 'École Ennour',
      legalNameAr: null,
      taxId: null,
      phone: '+21671000000',
      email: null,
      addressFr: null,
      addressAr: null,
      planMaxStudents: 300,
      planExpiresOn: '2027-09-30',
    });
  });

  it('maps errors to API field codes', () => {
    const result = organizationCreateSchema.safeParse({
      ...VALID,
      legalNameFr: ' ',
      phone: '12',
      email: 'not-an-email',
      taxId: 'x'.repeat(21),
      planMaxStudents: '0',
      planExpiresOn: '2027-02-30',
    });
    expect(result.success).toBe(false);
    expect(zodFieldErrors(result.error!)).toEqual({
      legalNameFr: 'validation.required',
      phone: 'validation.format',
      email: 'validation.format',
      taxId: 'validation.tooLong',
      planMaxStudents: 'validation.format',
      planExpiresOn: 'validation.format',
    });
  });

  it('plan max students must be 1..100000', () => {
    expect(
      organizationCreateSchema.safeParse({ ...VALID, planMaxStudents: '100001' }).success,
    ).toBe(false);
    expect(organizationCreateSchema.safeParse({ ...VALID, planMaxStudents: '-1' }).success).toBe(
      false,
    );
    expect(organizationCreateSchema.safeParse({ ...VALID, planMaxStudents: '1' }).success).toBe(
      true,
    );
  });

  it('tax id is uppercased; email lowercased', () => {
    const parsed = organizationCreateSchema.parse({
      ...VALID,
      taxId: '1234567a/a/m/000',
      email: 'Contact@Ennour.TN',
    });
    expect(parsed.taxId).toBe('1234567A/A/M/000');
    expect(parsed.email).toBe('contact@ennour.tn');
  });

  it('slug pattern (edit, TRIAL only); blank slug = unchanged', () => {
    expect(organizationEditSchema.parse({ ...VALID, slug: 'ecole-ennour' }).slug).toBe(
      'ecole-ennour',
    );
    expect(organizationEditSchema.parse({ ...VALID, slug: '' }).slug).toBeUndefined();
    for (const bad of ['Ecole', '-ecole', 'ecole-', 'e', 'école']) {
      const r = organizationEditSchema.safeParse({ ...VALID, slug: bad });
      expect(r.success, bad).toBe(false);
      expect(zodFieldErrors(r.error!).slug).toBe('validation.format');
    }
  });

  it('merge PATCH: only changed fields; null clears; unknown baseline → everything', () => {
    const initial = organizationEditSchema.parse({ ...VALID, legalNameAr: 'مدرسة النور' });
    const next = organizationEditSchema.parse({ ...VALID, planMaxStudents: '400' });
    expect(changedFields(next, initial)).toEqual({ legalNameAr: null, planMaxStudents: 400 });
    expect(changedFields(initial, initial)).toEqual({});
    expect(Object.keys(changedFields(next, null))).toContain('legalNameFr');
  });

  it('invitation: email lowercased, language fr|ar', () => {
    expect(invitationCreateSchema.parse({ email: ' Owner@X.TN ', language: 'ar' })).toEqual({
      email: 'owner@x.tn',
      language: 'ar',
    });
    const bad = invitationCreateSchema.safeParse({ email: '', language: 'en' });
    expect(zodFieldErrors(bad.error!)).toEqual({
      email: 'validation.required',
      language: 'validation.required',
    });
  });
});

describe('list filters from the URL (AC-10, AC-21)', () => {
  it('organization list: keeps valid statuses, q, sort; drops the rest', () => {
    expect(
      parseOrganizationQuery({
        status: ['TRIAL', 'NOPE', 'TRIAL', 'SUSPENDED'],
        q: '  oliv ',
        sort: 'legalNameFr,asc',
        page: '2',
      }),
    ).toEqual({
      status: ['TRIAL', 'SUSPENDED'],
      q: 'oliv',
      sort: 'legalNameFr,asc',
      page: 2,
      size: 20,
    });
    expect(parseOrganizationQuery({ sort: 'slug,asc', page: '-1', q: '' })).toMatchObject({
      sort: 'createdAt,desc',
      page: 0,
      q: null,
    });
  });

  it('audit filters → API query: from inclusive, to = start of the next Tunis day', () => {
    const filters = parseAuditFilters({
      organizationId: '0193b1c2-7a00-7000-8000-00000000000a',
      action: 'organization.statusChanged',
      from: '2026-12-01',
      to: '2026-12-15',
      page: '1',
    });
    expect(auditQueryOf(filters)).toEqual({
      organizationId: '0193b1c2-7a00-7000-8000-00000000000a',
      action: 'organization.statusChanged',
      from: '2026-12-01T00:00:00+01:00',
      to: '2026-12-16T00:00:00+01:00',
      page: 1,
      size: 50,
    });
    expect(parseAuditFilters({ organizationId: 'x', action: 'drop table', from: '1/1' })).toEqual({
      organizationId: null,
      action: null,
      fromDate: null,
      toDate: null,
      page: 0,
    });
  });

  it('withPage keeps filters, drops empty values, omits page 0', () => {
    expect(withPage('/p', { status: ['TRIAL', 'ACTIVE'], q: 'a b', x: null }, 1)).toBe(
      '/p?status=TRIAL&status=ACTIVE&q=a+b&page=1',
    );
    expect(withPage('/p', { q: '', page: '3' }, 0)).toBe('/p');
  });
});
