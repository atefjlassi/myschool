import type { components } from '@/lib/api/schema';

export type MembershipRole = components['schemas']['MembershipRole'];

/** Platform console entry (F-004): French-only internal tool, hence a fixed `/fr` path. */
export const PLATFORM_CONSOLE_PATH = '/fr/platform/organizations';

export type NavKey =
  'home' | 'students' | 'families' | 'classes' | 'payments' | 'grades' | 'attendance' | 'settings';

export type NavItem = {
  key: NavKey;
  /** Path without the locale prefix. */
  href: string;
  /** Roles that see the item; `'all'` = every signed-in user. */
  roles: readonly MembershipRole[] | 'all';
  /** Placeholder for a feature that is not built yet (rendered disabled). */
  placeholder?: boolean;
};

/**
 * Sidebar navigation (AC-21). Hiding an item is cosmetic: each page and the backend check roles.
 * Placeholders announce the R1 modules; their routes arrive with their features.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'home', href: '/', roles: 'all' },
  // F-102 (design §2, Q1): Élèves, then Familles right below it; ACCOUNTANT reads both.
  { key: 'students', href: '/students', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  { key: 'families', href: '/families', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  {
    key: 'classes',
    href: '/classes',
    roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'TEACHER'],
    placeholder: true,
  },
  {
    key: 'payments',
    href: '/payments',
    roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'PARENT'],
    placeholder: true,
  },
  {
    key: 'grades',
    href: '/grades',
    roles: ['OWNER', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT'],
    placeholder: true,
  },
  {
    key: 'attendance',
    href: '/attendance',
    roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'TEACHER', 'PARENT'],
    placeholder: true,
  },
  // F-101 (design §8.1): Settings for the owner and directors (AC-9/AC-10).
  { key: 'settings', href: '/settings', roles: ['OWNER', 'DIRECTOR'] },
];

export function navItemsFor(roles: readonly MembershipRole[]): NavItem[] {
  return NAV_ITEMS.filter(
    (item) => item.roles === 'all' || item.roles.some((role) => roles.includes(role)),
  );
}

/**
 * Current-page match of a nav item (`pathname` without the locale): home only on `/`, a section
 * root also on its sub-pages (`/students/…` → Élèves, `/settings/…` → Paramètres).
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/' || pathname === '';
  return pathname === href || pathname.startsWith(`${href}/`);
}
