'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { WarningCallout } from '@/components/WarningCallout';
import { todayInTunis } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { dayText, listJoin, receiptNumber, timeText } from '../format';
import type { PossibleDuplicate } from '../types';
import { useFamilyText, useStaffName } from './bits';

/** "Ce paiement existe peut-être déjà" (AC-14): nothing is saved until the user says so. */
export function DuplicateDialog({
  found,
  pending: running,
  onBack,
  onConfirm,
}: {
  found: PossibleDuplicate;
  pending: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const familyText = useFamilyText();
  const staffName = useStaffName();
  /** The careful choice has the focus: Enter does not save by reflex. */
  const back = useRef<HTMLButtonElement>(null);
  /** The save that led here is still ending when the dialog opens: only this one disables it. */
  const [confirmed, setConfirmed] = useState(false);
  const pending = confirmed && running;
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onBack()}>
      <DialogContent
        closeLabel={t('close')}
        className={cn('sm:max-w-xl', SHEET_CONTENT)}
        initialFocus={back}
        data-testid="possible-duplicate"
      >
        <DialogHeader>
          <DialogTitle>{t('duplicate.title')}</DialogTitle>
        </DialogHeader>
        <WarningCallout>
          <span>
            {t(`duplicate.${found.reason}`)}{' '}
            <strong className="font-semibold">
              {listJoin(
                [
                  familyText(found.family),
                  receiptNumber(found.receipt),
                  formatMoney(found.total, locale),
                ],
                locale,
              )}
            </strong>
            {listJoin(
              [
                '',
                `${dayText(todayInTunis(new Date(found.recordedAt)))} ${timeText(found.recordedAt)}`,
                staffName(found.recordedBy),
              ],
              locale,
            )}
          </span>
        </WarningCallout>
        <p>{t('duplicate.nothing')}</p>
        <DialogFooter className={SHEET_FOOTER}>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              setConfirmed(true);
              onConfirm();
            }}
            data-testid="duplicate-confirm"
          >
            {pending ? t('saving') : t('duplicate.confirm')}
          </Button>
          <Button ref={back} disabled={pending} onClick={onBack} data-testid="duplicate-back">
            {t('duplicate.back')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
