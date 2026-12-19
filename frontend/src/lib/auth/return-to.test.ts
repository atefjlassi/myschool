// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isPlatformPath, loginPath, safeReturnTo, withLocale } from './return-to';

describe('safeReturnTo (AC-15, no open redirect)', () => {
  it.each(['/fr', '/fr/students?page=2', '/ar/x#top', '/fr/a%20b'])('accepts %s', (value) => {
    expect(safeReturnTo(value)).toBe(value);
  });

  it.each([
    null,
    undefined,
    '',
    'fr/students',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'https://evil.example/fr',
    'javascript:alert(1)',
    '/%2F%2Fevil.example',
    '/%5Cevil.example',
    '/fr\n/x',
    '/auth/login',
    '/auth/callback?code=x',
    `/${'a'.repeat(3000)}`,
  ])('rejects %s', (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it('builds the login path with an encoded returnTo, or none', () => {
    expect(loginPath('/fr/a?b=1')).toBe('/auth/login?returnTo=%2Ffr%2Fa%3Fb%3D1');
    expect(loginPath('//evil')).toBe('/auth/login');
    expect(loginPath(null)).toBe('/auth/login');
  });
});

describe('withLocale (F-007 §4, AC-34)', () => {
  it.each([
    ['/fr/students?x=1#h', 'ar', '/ar/students?x=1#h'],
    ['/fr', 'ar', '/ar'],
    ['/fr?x=1', 'ar', '/ar?x=1'],
    ['/fr#top', 'ar', '/ar#top'],
    ['/ar/classes/12', 'fr', '/fr/classes/12'],
    ['/ar/students', 'ar', '/ar/students'],
    ['/fresh', 'ar', '/fresh'],
    ['/', 'ar', '/'],
    ['/students', 'ar', '/students'],
    ['/en/students', 'ar', '/en/students'],
    ['/fr/a%20b?q=%2F', 'ar', '/ar/a%20b?q=%2F'],
  ] as const)('%s → %s gives %s', (path, locale, expected) => {
    expect(withLocale(path, locale)).toBe(expected);
  });

  it('only swaps the leading segment and its result still passes safeReturnTo', () => {
    const out = withLocale('/fr/x/fr/y', 'ar');
    expect(out).toBe('/ar/x/fr/y');
    expect(safeReturnTo(out)).toBe(out);
  });
});

describe('isPlatformPath (AC-35)', () => {
  it.each(['/fr/platform', '/fr/platform/organizations', '/ar/platform?x=1', '/fr/platform#a'])(
    'matches %s',
    (path) => expect(isPlatformPath(path)).toBe(true),
  );
  it.each(['/fr/platformx', '/fr/students', '/platform', '/fr'])('does not match %s', (path) =>
    expect(isPlatformPath(path)).toBe(false),
  );
});
