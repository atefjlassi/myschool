// @vitest-environment node
import { describe, expect, it } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import {
  academicYearSchema,
  apiPath,
  classBatchSchema,
  establishmentSchema,
  fieldErrorsOf,
  organizationProfileSchema,
  selectionErrors,
  serviceSchema,
} from './schemas';
import type { Catalog } from './types';

const CATALOG = catalog as Catalog;
const L = Object.fromEntries(CATALOG.cycles.flatMap((c) => c.levels).map((l) => [l.code, l]));

const year = (terms: Array<[string, string]>, over: Record<string, string> = {}) => ({
  label: '2026-2027',
  startDate: '2026-09-15',
  endDate: '2027-06-30',
  terms: terms.map(([startDate, endDate]) => ({ startDate, endDate })),
  ...over,
});
const OK: Array<[string, string]> = [
  ['2026-09-15', '2026-12-19'],
  ['2027-01-04', '2027-03-13'],
  ['2027-03-29', '2027-06-30'],
];

function errors(values: unknown) {
  const r = academicYearSchema.safeParse(values);
  return r.success ? {} : fieldErrorsOf(r.error);
}

describe('academic year (AC-4, design §6.2)', () => {
  it('accepts 3 terms with gaps, inside the year; outputs ordinals', () => {
    const r = academicYearSchema.safeParse(year(OK));
    expect(r.success).toBe(true);
    expect(r.data?.terms.map((t) => t.ordinal)).toEqual([1, 2, 3]);
  });

  it.each([
    ['label 2026-2028', year(OK, { label: '2026-2028' }), { label: 'academicYear.labelFormat' }],
    ['label free text', year(OK, { label: '26/27' }), { label: 'academicYear.labelFormat' }],
    [
      'end before start',
      year(OK, { endDate: '2026-09-01' }),
      { endDate: 'academicYear.endBeforeStart' },
    ],
    [
      'more than 400 days',
      year(OK, { endDate: '2027-12-31' }),
      { endDate: 'academicYear.tooLong' },
    ],
    ['2 terms', year(OK.slice(0, 2)), { terms: 'term.count' }],
    [
      '4 terms',
      year([...OK, ['2027-06-01', '2027-06-30']]),
      { terms: 'term.count', 'terms[3].startDate': 'term.overlap' },
    ],
    [
      'term ends before it starts',
      year([OK[0], ['2027-02-01', '2027-01-10'], OK[2]]),
      { 'terms[1].endDate': 'term.endBeforeStart' },
    ],
    [
      'term outside the year',
      year([['2026-09-01', '2026-12-19'], OK[1], OK[2]]),
      { 'terms[0].startDate': 'term.outsideYear' },
    ],
    [
      'touching terms overlap',
      year([OK[0], ['2026-12-19', '2027-03-13'], OK[2]]),
      { 'terms[1].startDate': 'term.overlap' },
    ],
    [
      'missing date',
      year([OK[0], ['', '2027-03-13'], OK[2]]),
      { 'terms[1].startDate': 'validation.required' },
    ],
  ])('%s', (_name, values, expected) => {
    expect(errors(values)).toMatchObject(expected);
  });

  it('API paths are flattened like the backend', () => {
    expect(apiPath(['terms', 1, 'startDate'])).toBe('terms[1].startDate');
    expect(apiPath(['classes', 0, 'name'])).toBe('classes[0].name');
    expect(apiPath(['label'])).toBe('label');
  });
});

describe('offered level selection (AC-6)', () => {
  const sections = (code: string) => L[code].sections.map((s) => s.id);

  it('a REQUIRED level needs a section; a NONE level takes none', () => {
    expect(
      selectionErrors(
        {
          levels: [
            { catalogLevelId: L.PRIMARY_1.id, catalogSectionIds: [] },
            { catalogLevelId: L.SECONDARY_3.id, catalogSectionIds: [] },
            {
              catalogLevelId: L.SECONDARY_4.id,
              catalogSectionIds: sections('SECONDARY_4').slice(0, 1),
            },
          ],
        },
        CATALOG,
      ),
    ).toEqual({ 'levels[1]': 'offeredLevel.sectionRequired' });
  });

  it('a section not offered at the level, or on a NONE level, is refused', () => {
    const math = L.SECONDARY_3.sections.find((s) => s.code === 'MATHEMATICS')!.id;
    expect(
      selectionErrors(
        {
          levels: [
            { catalogLevelId: L.SECONDARY_2.id, catalogSectionIds: [math] },
            { catalogLevelId: L.PRIMARY_1.id, catalogSectionIds: [math] },
            { catalogLevelId: '0193b1c2-7a00-7000-8000-000000000999', catalogSectionIds: [] },
          ],
        },
        CATALOG,
      ),
    ).toEqual({
      'levels[0]': 'offeredLevel.sectionNotAllowed',
      'levels[1]': 'offeredLevel.sectionNotAllowed',
      'levels[2]': 'catalog.unknownLevel',
    });
  });
});

describe('establishment, organization, classes, services (§6.1, §6.4–§6.6)', () => {
  const establishment = {
    nameFr: ' École A ',
    nameAr: '',
    cycles: ['PREPARATORY', 'PRIMARY'],
    addressFr: '',
    addressAr: '',
    phone: '71 000 000',
    directorNameFr: '',
    directorNameAr: '',
    authorizationNumber: '',
  };

  it('establishment: nameFr and ≥ 1 cycle required; phone normalised; blanks → null', () => {
    const r = establishmentSchema.safeParse(establishment);
    expect(r.data).toMatchObject({
      nameFr: 'École A',
      nameAr: null,
      cycles: ['PRIMARY', 'PREPARATORY'],
      phone: '+21671000000',
    });
    const bad = establishmentSchema.safeParse({ ...establishment, nameFr: ' ', cycles: [] });
    expect(fieldErrorsOf(bad.error!)).toEqual({
      nameFr: 'validation.required',
      cycles: 'validation.required',
    });
    const blankPhone = establishmentSchema.safeParse({ ...establishment, phone: '' });
    expect(blankPhone.data?.phone).toBeNull();
  });

  it('organization profile: phone required in E.164, email lowercased', () => {
    const r = organizationProfileSchema.safeParse({
      legalNameAr: '',
      taxId: '',
      phone: '+216 71-000-000',
      email: 'Contact@X.TN',
      addressFr: '',
      addressAr: '',
    });
    expect(r.data).toMatchObject({
      phone: '+21671000000',
      email: 'contact@x.tn',
      legalNameAr: null,
    });
    const bad = organizationProfileSchema.safeParse({ phone: '12' });
    expect(fieldErrorsOf(bad.error!)).toMatchObject({ phone: 'validation.format' });
  });

  it('class batch: names normalised, format, capacity, duplicates in the batch', () => {
    const level = '0193b1c2-7a00-7000-8000-000000000704';
    const r = classBatchSchema.safeParse({
      classes: [
        { offeredLevelId: level, name: ' 1B  1 ', capacity: '' },
        { offeredLevelId: level, name: '1B#', capacity: '0' },
      ],
    });
    expect(fieldErrorsOf(r.error!)).toEqual({
      'classes[1].name': 'validation.format',
      'classes[1].capacity': 'validation.format',
    });
    // Duplicates are checked once every item is valid (the backend checks them again).
    const dup = classBatchSchema.safeParse({
      classes: [
        { offeredLevelId: level, name: ' 1B  1 ', capacity: '' },
        { offeredLevelId: level, name: '1b 1', capacity: '30' },
      ],
    });
    expect(fieldErrorsOf(dup.error!)).toEqual({ 'classes[1].name': 'class.duplicateName' });
    const ok = classBatchSchema.safeParse({
      classes: [{ offeredLevelId: level, name: ' 1B  1 ', capacity: '' }],
    });
    expect(ok.data?.classes[0]).toEqual({ offeredLevelId: level, name: '1B 1', capacity: null });
  });

  it('service: type and nameFr required, nameAr optional', () => {
    expect(
      serviceSchema.safeParse({ type: 'CANTEEN', nameFr: 'Cantine', nameAr: '' }).data,
    ).toEqual({
      type: 'CANTEEN',
      nameFr: 'Cantine',
      nameAr: null,
    });
    const bad = serviceSchema.safeParse({ type: 'X', nameFr: '', nameAr: '' });
    expect(fieldErrorsOf(bad.error!)).toEqual({
      type: 'validation.required',
      nameFr: 'validation.required',
    });
  });
});
