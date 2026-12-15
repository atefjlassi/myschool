// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loginPath, safeReturnTo } from './return-to';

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
