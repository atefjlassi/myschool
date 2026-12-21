// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isNavItemActive, NAV_ITEMS, navItemsFor } from './nav-items';

const keys = (roles: Parameters<typeof navItemsFor>[0]) => navItemsFor(roles).map((i) => i.key);

describe('navItemsFor (AC-21 role-filtered navigation)', () => {
  it('shows home to everyone, even without roles (platform admin without tenant)', () => {
    expect(keys([])).toEqual(['home']);
  });

  it('gives the owner every module', () => {
    expect(keys(['OWNER'])).toEqual(NAV_ITEMS.map((i) => i.key));
  });

  it('filters per role', () => {
    expect(keys(['TEACHER'])).toEqual(['home', 'classes', 'grades', 'attendance']);
    expect(keys(['SECRETARY'])).toEqual([
      'home',
      'students',
      'families',
      'classes',
      'payments',
      'attendance',
    ]);
    expect(keys(['ACCOUNTANT'])).toEqual(['home', 'students', 'families', 'payments']);
    expect(keys(['PARENT'])).toEqual(['home', 'payments', 'grades', 'attendance']);
  });

  it('F-101: Settings is a real item for the owner and directors only (AC-9/AC-10)', () => {
    expect(keys(['DIRECTOR'])).toContain('settings');
    expect(NAV_ITEMS.find((i) => i.key === 'settings')?.placeholder).toBeUndefined();
    for (const role of ['SECRETARY', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'STUDENT'] as const) {
      expect(keys([role])).not.toContain('settings');
    }
  });

  it('F-102: Élèves and Familles (just below) are real items for staff readers, not teachers', () => {
    for (const role of ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] as const) {
      expect(keys([role]).slice(1, 3)).toEqual(['students', 'families']);
    }
    expect(NAV_ITEMS.find((i) => i.key === 'students')?.placeholder).toBeUndefined();
    for (const role of ['TEACHER', 'PARENT', 'STUDENT'] as const) {
      expect(keys([role])).not.toContain('students');
      expect(keys([role])).not.toContain('families');
    }
  });

  it('unions the items of several roles without duplicates', () => {
    expect(keys(['TEACHER', 'ACCOUNTANT'])).toEqual([
      'home',
      'students',
      'families',
      'classes',
      'payments',
      'grades',
      'attendance',
    ]);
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
});
