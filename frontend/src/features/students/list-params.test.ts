// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/session';
import { familyListParams, listFamilies, listStudents, studentListParams } from './data';
import { AGE_GROUP_KEYS, AGE_GROUPS } from './list-params';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/client', () => ({ apiFor: () => ({ GET: get }) }));
vi.mock('@/lib/auth/get-session', () => ({ requireSession: vi.fn() }));
vi.mock('@/features/me/data', () => ({ getMe: vi.fn() }));

const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const session = {} as Session;
const query = () => get.mock.calls.at(-1)![1].params.query;

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ data: {}, response: { status: 200 } });
});

describe('list URL → API', () => {
  it('invalid values fall back to the defaults', () => {
    expect(
      studentListParams({
        q: 'a',
        status: 'X',
        establishment: '1',
        age: '7',
        gender: 'toString',
        page: '-1',
      }),
    ).toEqual({ tab: 'ACTIVE', page: 0 });
    expect(familyListParams({ filter: 'ALL', establishment: 'x' })).toEqual({
      tab: 'WITH_ACTIVE_STUDENTS',
      page: 0,
    });
  });

  it('"À compléter" = active and incomplete; an age group gives its bounds', async () => {
    const params = studentListParams({
      status: 'INCOMPLETE',
      establishment: E1,
      age: '12-14',
      gender: 'FEMALE',
      page: '2',
    });
    await listStudents(session, params, 'ar');
    expect(query()).toMatchObject({
      status: 'ACTIVE',
      incomplete: true,
      establishment: E1,
      ageMin: 12,
      ageMax: 14,
      gender: 'FEMALE',
      page: 2,
      sort: 'lastNameAr,asc',
    });
    await listStudents(session, studentListParams({ status: 'ALL', age: 'under6' }), 'fr');
    expect(query()).toMatchObject({ status: 'ALL', ageMax: 5 });
    expect(query().incomplete).toBeUndefined();
    expect(query().ageMin).toBeUndefined();
  });

  it('the family tab is sent; without one (move dialog, lookups) every family is searched', async () => {
    await listFamilies(session, familyListParams({ filter: 'WITHOUT_ACTIVE_STUDENT' }), 'fr');
    expect(query().filter).toBe('WITHOUT_ACTIVE_STUDENT');
    await listFamilies(session, { page: 0 }, 'fr');
    expect(query().filter).toBeUndefined();
  });

  it('age groups cover every age once', () => {
    for (let age = 0; age <= 30; age++) {
      const groups = AGE_GROUP_KEYS.filter((key) => {
        const { ageMin = 0, ageMax = 99 } = AGE_GROUPS[key];
        return age >= ageMin && age <= ageMax;
      });
      expect(groups, String(age)).toHaveLength(1);
    }
  });
});
