import { isNavItemActive, type SectionKey } from './nav-items';

export const SECTION_HUES: Record<SectionKey, number> = {
  home: 165,
  students: 240,
  families: 10,
  payments: 88,
  classes: 145,
  myClasses: 92,
  services: 50,
  feePlan: 300,
  settings: 210,
};

/** `/student-fees` and `/fee-reviews` are not in the menu: they take the colour of the section they belong to. */
const SECTION_PATHS: ReadonlyArray<[path: string, section: SectionKey]> = [
  ['/students', 'students'],
  ['/student-fees', 'students'],
  ['/families', 'families'],
  ['/payments', 'payments'],
  ['/classes', 'classes'],
  ['/my-classes', 'myClasses'],
  ['/services', 'services'],
  ['/fee-plan', 'feePlan'],
  ['/fee-reviews', 'feePlan'],
  ['/settings', 'settings'],
];

export function sectionOf(pathname: string): SectionKey {
  return SECTION_PATHS.find(([path]) => isNavItemActive(path, pathname))?.[1] ?? 'home';
}
