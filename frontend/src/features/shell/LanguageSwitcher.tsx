'use client';

import { ResultToast } from '@/components/ResultToast';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Flag } from '@/components/Flag';
import { Button } from '@/components/ui/button';
import { usePathname, useRouter } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import { setPreferredLocale } from './actions';

/** Shown next to the flag: a flag is a country, not a language. */
const SHORT: Record<Locale, string> = { fr: 'FR', ar: 'ع' };

/**
 * The two languages with their flags, the current one marked (AC-20, IMP-005). The other one opens the same
 * page in that language, preference saved first. If the identity provider is down (503
 * `identity.providerUnavailable`, nothing saved), the language stays as it is and the translated message
 * shows; no navigation (F-007 review).
 */
export function LanguageSwitcher() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [errorCode, setErrorCode] = useState<string | null>(null);

  function switchLanguage(target: Locale) {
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
      <div role="group" aria-label={t('shell.language')} className="flex gap-1">
        {routing.locales.map((l) => {
          const current = l === locale;
          return (
            <Button
              key={l}
              variant={current ? 'secondary' : 'ghost'}
              className={cn(
                'gap-1.5 px-2 max-md:min-w-11',
                // On a phone only the other language: the name of the school needs the room.
                current && 'ring-2 ring-primary ring-inset aria-disabled:opacity-100 max-sm:hidden',
              )}
              onClick={() => !current && switchLanguage(l)}
              disabled={pending}
              aria-disabled={current || undefined}
              aria-current={current ? 'true' : undefined}
              aria-label={t(`languages.${l}`)}
              title={t(`languages.${l}`)}
              data-leaves-page={current ? undefined : true}
              data-testid={current ? 'language-current' : 'language-switcher'}
            >
              <Flag locale={l} />
              <span lang={l}>{SHORT[l]}</span>
            </Button>
          );
        })}
      </div>
      {errorCode && (
        <ResultToast
          tone="destructive"
          text={t(`errors.codes.${errorCode}` as 'errors.codes.unknown')}
          testId="language-switch-error"
        />
      )}
    </div>
  );
}
