'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useRouter } from '@/i18n/navigation';
import { receiptHref } from '../links';
import { openReceipt } from '../receipt-store';
import type { ReceiptLanguage } from '../types';
import { SUSPENDED_ID, SuspendedReason } from './bits';

type Ref = { establishmentId: string; paymentId: string; paper?: string };

/** The click asks for the PDF, then opens the page that shows it. Without an Arabic name, nothing is asked. */
export function useOpenReceipt(ref: Ref, arabicAvailable: boolean) {
  const router = useRouter();
  return (language: ReceiptLanguage) => {
    if (language === 'fr' || arabicAvailable) void openReceipt({ ...ref, language });
    router.push(receiptHref(ref, language));
  };
}

/** "Imprimer le reçu en français / en arabe" (AC-47): buttons, so that nothing prefetches them. */
export function ReceiptButtons({
  receiptRef,
  arabicAvailable,
  primary,
  focus = false,
  readOnly = false,
}: {
  receiptRef: Ref;
  arabicAvailable: boolean;
  /** The button of the language of the page is the main one. */
  primary: boolean;
  /** After saving, the focus is on "Imprimer". */
  focus?: boolean;
  /** Suspended organization: printing writes, so it is refused. */
  readOnly?: boolean;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const open = useOpenReceipt(receiptRef, arabicAvailable);
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // A disabled button takes no focus: it is given once the page is ready.
    if (focus && hydrated) main.current?.focus();
  }, [focus, hydrated]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2.5 max-sm:*:w-full">
        {(['fr', 'ar'] as const).map((language) => (
          <Button
            key={language}
            ref={language === locale ? main : undefined}
            variant={primary && language === locale ? 'default' : 'outline'}
            className="h-11"
            disabled={!hydrated || readOnly}
            aria-describedby={readOnly ? SUSPENDED_ID : undefined}
            onClick={() => open(language)}
            data-testid={`print-${language}`}
          >
            {t(`receipt.print.${language}`)}
          </Button>
        ))}
      </div>
      {readOnly && <SuspendedReason />}
    </div>
  );
}
