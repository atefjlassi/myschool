'use client';

import { LanguagesIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { usePathname, useRouter } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { setPreferredLocale } from './actions';

/** FR ⇄ AR toggle (AC-20): same page in the other locale, preference saved best effort. */
export function LanguageSwitcher() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const target = routing.locales.find((l) => l !== locale) ?? routing.defaultLocale;

  function switchLanguage() {
    void setPreferredLocale(target).catch(() => undefined);
    startTransition(() => router.replace(pathname, { locale: target }));
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={switchLanguage}
      disabled={pending}
      aria-label={`${t('shell.language')}: ${t(`languages.${target}`)}`}
      data-testid="language-switcher"
    >
      <LanguagesIcon />
      <span lang={target}>{t(`languages.${target}`)}</span>
    </Button>
  );
}
