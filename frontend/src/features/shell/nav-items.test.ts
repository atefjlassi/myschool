// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS, navItemsFor } from './nav-items';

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
    expect(keys(['SECRETARY'])).toEqual(['home', 'students', 'classes', 'payments', 'attendance']);
    expect(keys(['ACCOUNTANT'])).toEqual(['home', 'payments']);
    expect(keys(['PARENT'])).toEqual(['home', 'payments', 'grades', 'attendance']);
  });

  it('F-101: Settings is a real item for the owner and directors only (AC-9/AC-10)', () => {
    expect(keys(['DIRECTOR'])).toContain('settings');
    expect(NAV_ITEMS.find((i) => i.key === 'settings')?.placeholder).toBeUndefined();
    for (const role of ['SECRETARY', 'ACCOUNTANT', 'TEACHER', 'PARENT', 'STUDENT'] as const) {
      expect(keys([role])).not.toContain('settings');
    }
  });

  it('unions the items of several roles without duplicates', () => {
    expect(keys(['TEACHER', 'ACCOUNTANT'])).toEqual([
      'home',
      'classes',
      'payments',
      'grades',
      'attendance',
    ]);
  });
});
