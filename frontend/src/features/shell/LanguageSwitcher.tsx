'use client';

import { LanguagesIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { usePathname, useRouter } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { setPreferredLocale } from './actions';

/**
 * FR ⇄ AR toggle (AC-20): same page in the other locale, preference saved first. If the identity
 * provider is down (503 `identity.providerUnavailable`, nothing saved), the language stays as it is
 * and the translated message shows; no navigation (F-007 review).
 */
export function LanguageSwitcher() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const target = routing.locales.find((l) => l !== locale) ?? routing.defaultLocale;

  function switchLanguage() {
    setErrorCode(null);
    startTransition(async () => {
      const result = await setPreferredLocale(target).catch(() => null);
      if (result) {
        setErrorCode(result.code);
        return;
      }
      router.replace(pathname, { locale: target });
    });
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        className="h-11 px-2.5"
        onClick={switchLanguage}
        disabled={pending}
        aria-label={`${t('shell.language')}: ${t(`languages.${target}`)}`}
        data-leaves-page
        data-testid="language-switcher"
      >
        <LanguagesIcon className="hidden sm:block" />
        <span lang={target}>{t(`languages.${target}`)}</span>
      </Button>
      {errorCode && (
        <p role="alert" className="text-sm text-destructive" data-testid="language-switch-error">
          {t(`errors.codes.${errorCode}` as 'errors.codes.unknown')}
        </p>
      )}
    </div>
  );
}
