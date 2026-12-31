import type { components } from '@/lib/api/schema';

export type MembershipRole = components['schemas']['MembershipRole'];

/** Platform console entry (F-004): French-only internal tool, hence a fixed `/fr` path. */
export const PLATFORM_CONSOLE_PATH = '/fr/platform/organizations';

export type NavKey =
  'home' | 'students' | 'payments' | 'classes' | 'myClasses' | 'services' | 'feePlan' | 'settings';
/** Sections with their own colour and icon: the menu, and Familles inside Élèves (IMP-007). */
export type SectionKey = NavKey | 'families';
export type NavChildKey =
  'settingsOrganization' | 'settingsEstablishments' | 'settingsStaff' | 'settingsMatricules';

/** Page of a submenu. */
export type NavChild = {
  key: NavChildKey;
  href: string;
  testId: string;
  roles: readonly MembershipRole[];
};

export type NavItem = {
  key: NavKey;
  /** Path without the locale prefix. */
  href: string;
  /** Other pages of the section, outside `href`. */
  also?: readonly string[];
  /** Roles that see the item; `'all'` = every signed-in user. */
  roles: readonly MembershipRole[] | 'all';
  /** Submenu; `navItemsFor` leaves it out when the user would see fewer than two pages. */
  children?: readonly NavChild[];
};

/**
 * Sidebar navigation (AC-21, docs/design/ui-redesign). Hiding an item is cosmetic: each page and
 * the backend check roles. Only built features are listed; an item arrives with its feature.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'home', href: '/', roles: 'all' },
  // F-102: Familles is opened from Élèves (IMP-007); ACCOUNTANT reads both.
  {
    key: 'students',
    href: '/students',
    also: ['/families'],
    roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'],
  },
  // F-105: the four roles receive money.
  { key: 'payments', href: '/payments', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  // F-103: every reader of students sees the classes.
  { key: 'classes', href: '/classes', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  // F-111: the classes of the user, not of the school.
  { key: 'myClasses', href: '/my-classes', roles: ['TEACHER'] },
  // F-104: the subscribers of the canteen, the transport…
  { key: 'services', href: '/services', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  // F-104: read by the four roles, changed by OWNER and DIRECTOR.
  { key: 'feePlan', href: '/fee-plan', roles: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'] },
  // F-101 (design §8.1): Settings for the owner and directors (AC-9/AC-10).
  {
    key: 'settings',
    href: '/settings',
    roles: ['OWNER', 'DIRECTOR'],
    children: [
      {
        key: 'settingsOrganization',
        href: '/settings/organization',
        testId: 'nav-settings-organization',
        roles: ['OWNER'],
      },
      {
        key: 'settingsEstablishments',
        href: '/settings/establishments',
        testId: 'nav-settings-establishments',
        roles: ['OWNER', 'DIRECTOR'],
      },
      // F-107: the second page of a director, who gets the submenu with it.
      {
        key: 'settingsStaff',
        href: '/settings/staff',
        testId: 'nav-settings-staff',
        roles: ['OWNER', 'DIRECTOR'],
      },
      {
        key: 'settingsMatricules',
        href: '/settings/matricules',
        testId: 'nav-settings-matricules',
        roles: ['OWNER'],
      },
    ],
  },
];

const OFFICE_ROLES: readonly MembershipRole[] = ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'];

/** A teacher without an office role: "Mes classes" is their home page (F-111 AC-11). */
export const onlyTeaches = (roles: readonly MembershipRole[]) =>
  roles.includes('TEACHER') && !roles.some((role) => OFFICE_ROLES.includes(role));

export function navItemsFor(roles: readonly MembershipRole[]): NavItem[] {
  if (onlyTeaches(roles)) {
    return [{ key: 'myClasses', href: '/', also: ['/my-classes'], roles: ['TEACHER'] }];
  }
  const allowed = (entry: { roles: readonly MembershipRole[] | 'all' }) =>
    entry.roles === 'all' || entry.roles.some((role) => roles.includes(role));
  return NAV_ITEMS.filter(allowed).map(({ children, ...item }) => {
    const visible = children?.filter(allowed) ?? [];
    return visible.length >= 2 ? { ...item, children: visible } : item;
  });
}

/** The item of the current page, with the pages it opens elsewhere (`also`). */
export const isItemActive = (item: Pick<NavItem, 'href' | 'also'>, pathname: string) =>
  [item.href, ...(item.also ?? [])].some((href) => isNavItemActive(href, pathname));

/**
 * Current-page match of a nav item (`pathname` without the locale): home only on `/`, a section
 * root also on its sub-pages (`/students/…` → Élèves, `/settings/…` → Paramètres).
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/' || pathname === '';
  return pathname === href || pathname.startsWith(`${href}/`);
}
