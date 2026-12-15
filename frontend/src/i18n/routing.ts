import { defineRouting } from 'next-intl/routing';

/** FR/AR routing (ADR-0004/0007). Accept-Language is deliberately ignored (F-002 AC-20). */
export const routing = defineRouting({
  locales: ['fr', 'ar'],
  defaultLocale: 'fr',
  localePrefix: 'always',
  localeDetection: false,
  localeCookie: { name: 'NEXT_LOCALE', maxAge: 31_536_000 },
});

export type Locale = (typeof routing.locales)[number];

export const LOCALE_COOKIE = 'NEXT_LOCALE';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (routing.locales as readonly string[]).includes(value);
}

export function dirFor(locale: Locale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}
