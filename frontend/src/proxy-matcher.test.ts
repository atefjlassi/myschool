// @vitest-environment node
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { config } from './proxy';

// Kept apart from proxy.test.ts: Next's testing helpers need their own module graph.
describe('proxy.ts matcher', () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it.each(['/', '/fr', '/ar/students', '/fr/students/a.b', '/fr/x.json', '/fr/error', '/students'])(
    'runs on app path %s (even with a dot)',
    (url) => {
      expect(matches(url)).toBe(true);
    },
  );

  it.each([
    '/_next/static/chunks/app.js',
    '/_next/image?url=x',
    '/auth/login',
    '/auth/callback?code=x',
    '/bff/family-lookups',
    '/bff/families?q=ben',
    '/favicon.ico',
    '/logo.png',
    '/fonts/inter.woff2',
    '/robots.txt',
    '/sitemap.xml',
    '/site.webmanifest',
  ])('skips static, auth or BFF path %s', (url) => {
    expect(matches(url)).toBe(false);
  });
});
