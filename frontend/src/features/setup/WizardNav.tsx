'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/**
 * Wizard footer (design §8.4/§8.6): "Précédent" link and "Suivant"; in Settings mode a single
 * "Enregistrer". Chevrons flip in RTL.
 */
export function WizardNav({
  mode,
  previousHref,
  pending,
  onNext,
  nextLabel,
}: {
  mode: 'wizard' | 'settings';
  previousHref?: string | null;
  pending: boolean;
  /** Called by the button; omit to make it a submit button of the enclosing form. */
  onNext?: () => void;
  nextLabel?: string;
}) {
  const t = useTranslations('setup');
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
      {mode === 'wizard' && previousHref ? (
        <Link
          href={previousHref}
          className={buttonVariants({ variant: 'outline' })}
          data-testid="wizard-previous"
        >
          <ChevronLeftIcon className="rtl:rotate-180" />
          {t('nav.previous')}
        </Link>
      ) : (
        <span />
      )}
      <Button
        type={onNext ? 'button' : 'submit'}
        onClick={onNext}
        disabled={pending}
        data-testid={mode === 'wizard' ? 'wizard-next' : 'settings-save'}
      >
        {pending
          ? t('common.saving')
          : (nextLabel ?? (mode === 'wizard' ? t('nav.next') : t('common.save')))}
        {mode === 'wizard' && !pending && <ChevronRightIcon className="rtl:rotate-180" />}
      </Button>
    </div>
  );
}
