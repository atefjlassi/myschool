'use client';

import { cn } from '@/lib/utils';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { useLocale, useTranslations } from 'next-intl';
import { useRef } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link } from '@/i18n/navigation';
import { formatPlainDate } from '@/lib/dates';
import { establishmentName } from '../names';
import type { DuplicateStudent } from '../types';
import { MatriculeText, OtherEstablishmentBadge, PersonName } from './bits';

/**
 * "Doublon possible" (AC-10, design §3.3, Q5): each match; in scope with matricule, birth date and
 * "Ouvrir sa fiche", out of scope as name + establishment only. "Revenir au formulaire" has the
 * default focus (the safe choice); "Ce n'est pas le même enfant" resends with `confirmDuplicate`.
 */
export function DuplicateDialog({
  duplicates,
  pending,
  onBack,
  onConfirm,
}: {
  duplicates: DuplicateStudent[] | null;
  pending: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const backRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={duplicates !== null} onOpenChange={(open) => !open && onBack()}>
      <DialogContent
        closeLabel={t('common.close')}
        initialFocus={backRef}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-2xl', SHEET_CONTENT)}
        data-testid="duplicate-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('dup.title')}</DialogTitle>
          <DialogDescription>{t('dup.body')}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {(duplicates ?? []).map((d, i) => (
            <li
              key={d.id ?? `out-${i}`}
              data-testid="duplicate-match"
              className="flex flex-col gap-1 rounded-xl border border-gray-200 p-3 dark:border-gray-800"
            >
              <PersonName names={d} withOther className="font-medium" />
              <span className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                {d.inScope && <MatriculeText value={d.matricule} />}
                {d.inScope && d.birthDate && <span>· {formatPlainDate(d.birthDate, locale)}</span>}
                <span>· {establishmentName(d.establishment, locale)}</span>
                {!d.inScope && <OtherEstablishmentBadge />}
              </span>
              {d.inScope && d.id && (
                <Link
                  href={`/students/${d.id}`}
                  prefetch={false}
                  className={buttonVariants({ variant: 'link', className: 'self-start' })}
                  data-testid="duplicate-open"
                >
                  {t('dup.open')}
                </Link>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter className={SHEET_FOOTER}>
          <Button
            type="button"
            variant="outline"
            onClick={onConfirm}
            disabled={pending}
            data-testid="duplicate-confirm"
          >
            {t('dup.confirm')}
          </Button>
          <Button ref={backRef} type="button" onClick={onBack} data-testid="duplicate-back">
            {t('dup.back')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
