// @vitest-environment node
import { expect, it } from 'vitest';
import { NAV_ITEMS } from './nav-items';
import { sectionOf } from './section-hues';

it('every page of the menu has the colour of its entry', () => {
  for (const { key, href } of NAV_ITEMS) expect(sectionOf(href), href).toBe(key);
});

it.each([
  ['/students/s1', 'students'],
  ['/student-fees/e1/y1/s1', 'students'],
  ['/fee-reviews', 'feePlan'],
  ['/settings/establishments/e1/levels', 'settings'],
  ['/unknown', 'home'],
])('%s → %s', (path, section) => {
  expect(sectionOf(path)).toBe(section);
});
