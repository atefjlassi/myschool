import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = (await import(`../../messages/${locale}.json`)).default;
  return {
    locale,
    // Platform console strings are French only (F-004 §10.1: internal tool, the console pins /fr).
    messages:
      locale === 'fr'
        ? { ...messages, platform: (await import('../../messages/platform/fr.json')).default }
        : messages,
    timeZone: 'Africa/Tunis',
  };
});
