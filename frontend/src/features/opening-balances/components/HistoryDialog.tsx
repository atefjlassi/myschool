'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBff } from '@/features/enrollment/use-bff';
import { useStaffName } from '@/features/payments/components/bits';
import { amountText, ltr } from '@/features/payments/format';
import { displayName } from '@/features/students/names';
import { formatDateTime } from '@/lib/dates';
import type { OpeningBalanceChangePage, OpeningBalanceKind } from '../types';

/** Who entered or changed the balances of a class (F-110 AC-13), most recent first. */
export function HistoryDialog({
  establishmentId,
  classId,
  title,
  onClose,
}: {
  establishmentId: string;
  classId: string;
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const staffName = useStaffName();
  const answer = useBff<OpeningBalanceChangePage>('/bff/opening-balance-changes', {
    establishmentId,
    classId,
  });
  const text = (kind?: OpeningBalanceKind | null, amount?: string | null) =>
    kind && amount
      ? t('history.value', { kind: t(`kind.${kind}`), amount: amountText(amount) })
      : t('history.nothing');
  const changes = answer.data?.content ?? [];
  const total = answer.data?.page.totalElements ?? 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('history.close')}
        className="flex max-h-[85dvh] flex-col sm:max-w-xl"
        data-testid="opening-history-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {t('history.title')} · <bdi>{title}</bdi>
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {answer.status === 'loading' ? (
            <p role="status" className="py-6 text-muted-foreground">
              {t('history.loading')}
            </p>
          ) : !answer.data ? (
            <Notice tone="destructive" role="alert">
              {t('history.failed')}
            </Notice>
          ) : changes.length === 0 ? (
            <p className="py-6 text-muted-foreground" data-testid="opening-history-empty">
              {t('history.empty')}
            </p>
          ) : (
            <ul className="divide-y">
              {changes.map((c, i) => (
                <li key={i} className="flex flex-col gap-0.5 py-2.5" data-testid="opening-change">
                  <strong className="font-medium">
                    <bdi>{displayName(c.student, locale).text}</bdi>
                  </strong>
                  <span>
                    {c.kindBefore
                      ? t('history.changed', {
                          before: text(c.kindBefore, c.amountBefore),
                          after: text(c.kindAfter, c.amountAfter),
                        })
                      : text(c.kindAfter, c.amountAfter)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {[
                      staffName(c.by),
                      ltr(formatDateTime(c.at, 'fr')),
                      c.source === 'EXCEL' && t('history.excel'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {changes.length > 0 && total > changes.length && (
            <p className="py-2 text-sm text-muted-foreground">
              {t('history.recent', { n: changes.length })}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('history.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
