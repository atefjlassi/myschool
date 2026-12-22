import type { FamilyListFilter, Gender, StudentStatusFilter } from './types';

/**
 * URL vocabulary of the student and family lists (F-102 AC-19a…AC-20a). The tab and filters live in
 * the URL so Back returns to the same result; `data.ts` turns them into API parameters.
 */
export const STUDENT_TABS = ['ACTIVE', 'INCOMPLETE', 'ARCHIVED', 'ALL'] as const;
/** `INCOMPLETE` is a tab of ours: active students with a document gap (`incomplete=true`). */
export type StudentTab = StudentStatusFilter | 'INCOMPLETE';

export const FAMILY_TABS = [
  'WITH_ACTIVE_STUDENTS',
  'INCOMPLETE',
  'WITHOUT_ACTIVE_STUDENT',
] as const satisfies readonly FamilyListFilter[];
export type FamilyTab = (typeof FAMILY_TABS)[number];

/** Age groups in whole years, both bounds inclusive (approved 2026-12-22). */
export const AGE_GROUPS = {
  under6: { ageMin: undefined, ageMax: 5 },
  '6-11': { ageMin: 6, ageMax: 11 },
  '12-14': { ageMin: 12, ageMax: 14 },
  '15-18': { ageMin: 15, ageMax: 18 },
  over18: { ageMin: 19, ageMax: undefined },
} as const satisfies Record<string, { ageMin?: number; ageMax?: number }>;
export type AgeGroup = keyof typeof AGE_GROUPS;
export const AGE_GROUP_KEYS = Object.keys(AGE_GROUPS) as AgeGroup[];

/** `class` of the URL besides a class id: enrolled without a class, not enrolled this year. */
export const CLASS_FILTERS = { without: 'WITHOUT_CLASS', none: 'NOT_ENROLLED' } as const;
export type ClassFilter = keyof typeof CLASS_FILTERS;
export const isClassFilter = (v: unknown): v is ClassFilter => v === 'without' || v === 'none';

export type StudentListParams = {
  q?: string;
  tab: StudentTab;
  establishment?: string;
  /** Level of the national catalog. */
  level?: string;
  /** A class id or a `ClassFilter`. */
  schoolClass?: string;
  age?: AgeGroup;
  gender?: Gender;
  page: number;
};

export type FamilyListParams = {
  q?: string;
  tab: FamilyTab;
  establishment?: string;
  page: number;
};

/** The URL params of a student list (defaults left out), for tab, pager and retry links. */
export function studentUrlParams(p: StudentListParams): Record<string, string | undefined> {
  return {
    q: p.q,
    status: p.tab === 'ACTIVE' ? undefined : p.tab,
    establishment: p.establishment,
    level: p.level,
    class: p.schoolClass,
    age: p.age,
    gender: p.gender,
  };
}

export function familyUrlParams(p: FamilyListParams): Record<string, string | undefined> {
  return {
    q: p.q,
    filter: p.tab === 'WITH_ACTIVE_STUDENTS' ? undefined : p.tab,
    establishment: p.establishment,
  };
}
