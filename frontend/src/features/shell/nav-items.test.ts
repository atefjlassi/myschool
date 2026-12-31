// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isItemActive, isNavItemActive, navItemsFor, onlyTeaches } from './nav-items';

const keys = (roles: Parameters<typeof navItemsFor>[0]) => navItemsFor(roles).map((i) => i.key);
const settings = (roles: Parameters<typeof navItemsFor>[0]) =>
  navItemsFor(roles).find((i) => i.key === 'settings');

describe('navItemsFor (AC-21 role-filtered navigation)', () => {
  it('shows the dashboard to everyone, even without roles (platform admin without tenant)', () => {
    expect(keys([])).toEqual(['home']);
  });

  it('lists only what is built: no placeholder for marks or absences', () => {
    expect(keys(['OWNER'])).toEqual([
      'home',
      'students',
      'payments',
      'classes',
      'services',
      'feePlan',
      'settings',
    ]);
    expect(keys(['DIRECTOR'])).toEqual([
      'home',
      'students',
      'payments',
      'classes',
      'services',
      'feePlan',
      'settings',
    ]);
    expect(keys(['SECRETARY'])).toEqual([
      'home',
      'students',
      'payments',
      'classes',
      'services',
      'feePlan',
    ]);
    expect(keys(['ACCOUNTANT'])).toEqual([
      'home',
      'students',
      'payments',
      'classes',
      'services',
      'feePlan',
    ]);
    for (const role of ['PARENT', 'STUDENT'] as const) {
      expect(keys([role])).toEqual(['home']);
    }
  });

  it('a teacher has "Mes classes" as home page and nothing else (F-111 AC-11)', () => {
    const [mine, ...others] = navItemsFor(['TEACHER']);
    expect(others).toEqual([]);
    expect(mine).toMatchObject({ key: 'myClasses', href: '/' });
    expect(isItemActive(mine, '/')).toBe(true);
    expect(isItemActive(mine, '/my-classes/abc')).toBe(true);
    expect(onlyTeaches(['TEACHER', 'PARENT'])).toBe(true);
    expect(onlyTeaches(['TEACHER', 'SECRETARY'])).toBe(false);
    expect(onlyTeaches([])).toBe(false);
  });

  it('unions the items of several roles without duplicates', () => {
    expect(keys(['TEACHER', 'ACCOUNTANT', 'SECRETARY'])).toEqual([
      'home',
      'students',
      'payments',
      'classes',
      'myClasses',
      'services',
      'feePlan',
    ]);
  });

  it('Settings: the owner gets the four pages as a submenu', () => {
    expect(settings(['OWNER'])?.children?.map((c) => c.href)).toEqual([
      '/settings/organization',
      '/settings/establishments',
      '/settings/staff',
      '/settings/matricules',
    ]);
  });

  it('Settings: a director gets the schools and the staff (F-101 AC-10, F-107)', () => {
    expect(settings(['DIRECTOR'])?.children?.map((c) => c.href)).toEqual([
      '/settings/establishments',
      '/settings/staff',
    ]);
  });

  it('Settings: nobody else sees it (F-107 AC-5)', () => {
    for (const role of ['SECRETARY', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'STUDENT'] as const) {
      expect(settings([role]), role).toBeUndefined();
    }
  });
});

describe('isNavItemActive (sidebar current page)', () => {
  it('home only on the root; sections on their sub-pages, not on look-alike prefixes', () => {
    expect(isNavItemActive('/', '/')).toBe(true);
    expect(isNavItemActive('/', '/students')).toBe(false);
    expect(isNavItemActive('/students', '/students')).toBe(true);
    expect(isNavItemActive('/students', '/students/abc')).toBe(true);
    expect(isNavItemActive('/students', '/studentsx')).toBe(false);
    expect(isNavItemActive('/settings', '/settings/matricules')).toBe(true);
    expect(isNavItemActive('/families', '/students/abc')).toBe(false);
  });

  it('Élèves is the current section on the pages of the families (IMP-007)', () => {
    const students = navItemsFor(['OWNER']).find((i) => i.key === 'students')!;
    expect(isItemActive(students, '/families')).toBe(true);
    expect(isItemActive(students, '/families/abc')).toBe(true);
    expect(isItemActive(students, '/payments')).toBe(false);
  });
});
